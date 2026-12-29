// Point d'entrée : scène, effets graphiques, boucle de jeu, écrans, réglages, PWA
import * as THREE from '../vendor/three.module.js';
import { CFG, QUALITY, FX_LIST, IS_TOUCH, Settings } from './config.js';
import { Input } from './input.js';
import { Terrain } from './terrain.js';
import { Track } from './track.js';
import { Ship, buildShipMesh, autopilot } from './ship.js';
import { Cam } from './camera.js';
import { Race, fmt } from './race.js';
import { HUD } from './hud.js';
import { buildTextureSets, applyMaterialFx, withRepeat } from './fx/textures.js';
import { buildHDRSky, installHeightFog, atmosphereAt, SUN_DIR, SUN2_DIR } from './fx/sky.js';
import { setSSSEnabled } from './fx/sss.js';
import { Effects } from './fx/particles.js';
import { buildDecor, updateContactShadow } from './fx/decor.js';
import { Post } from './fx/post.js';

const V3 = THREE.Vector3;
const $ = id => document.getElementById(id);
const S = Settings.load();
const Q = () => QUALITY[S.quality] || QUALITY.equilibre;
const startQuality = Q();

let renderer, scene, camera, sun, sun2, hemi, ship, sky, decor, fx, post, mirrors = null, tex, sunDisc;
let mode = 'menu';            // menu | play | pause | finish
let settingsFrom = 'menu', finishShown = false, testAuto = false, raceId = 0;
let pr = Math.min(devicePixelRatio, startQuality.prMax);
const fxEvents = [];
const atmo = { color: new THREE.Color(), density: 0.0011, exposure: 1, zone: 0 };
const PLAIN_BG = new THREE.Color(0x3fb7b0).convertSRGBToLinear();
export const timings = {};

document.body.classList.toggle('touch', IS_TOUCH);

/* ---------------- Scène ---------------- */
function initScene() {
  installHeightFog();   // remplace les fragments de brouillard avant toute compilation de shader
  renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
  renderer.setPixelRatio(pr); renderer.setSize(innerWidth, innerHeight);
  renderer.outputEncoding = THREE.sRGBEncoding;
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;      // ombres filtrées (bords doux)
  renderer.domElement.id = 'view';
  document.body.prepend(renderer.domElement);

  scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0x58b9b0, 0.0011);
  camera = new THREE.PerspectiveCamera(68, innerWidth / innerHeight, 0.3, 4000);
  hemi = new THREE.HemisphereLight(0x9ff5ee, 0x6b3a2a, 0.75); scene.add(hemi);
  // étoile principale (ombres) puis étoile secondaire froide
  sun = new THREE.DirectionalLight(0xffe0b5, 1.7);
  const sc = sun.shadow.camera; sc.left = -45; sc.right = 45; sc.top = 45; sc.bottom = -45; sc.near = 1; sc.far = 400;
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.03;
  sun2 = new THREE.DirectionalLight(0xb8e4ff, 0.45);
  scene.add(sun, sun.target, sun2, sun2.target);

  // Disque de l'étoile, utilisé quand le ciel HDR est désactivé (source des rayons volumétriques)
  const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d');
  const g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, 'rgba(255,255,245,1)'); g.addColorStop(0.12, 'rgba(255,240,210,1)'); g.addColorStop(0.3, 'rgba(255,214,160,0.35)'); g.addColorStop(1, 'rgba(255,200,150,0)');
  x.fillStyle = g; x.fillRect(0, 0, 128, 128);
  sunDisc = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, fog: false, toneMapped: false }));
  sunDisc.material.map.encoding = THREE.sRGBEncoding; sunDisc.scale.setScalar(900); sunDisc.renderOrder = -1; scene.add(sunDisc);

  let t = performance.now();
  sky = buildHDRSky(renderer, startQuality.texSize >= 1024 ? 1024 : 512);
  timings.sky = Math.round(performance.now() - t);
}

/* ---------------- Application des effets ---------------- */
function applyFx() {
  const f = S.fx, q = Q();
  applyMaterialFx(f);
  // Ciel HDR + éclairage d'environnement
  scene.background = f.hdri ? sky.texture : PLAIN_BG;
  scene.environment = f.hdri ? sky.envMap : null;
  hemi.intensity = f.hdri ? 0.3 : 0.75;
  sunDisc.visible = !f.hdri;
  // Ombres douces
  renderer.shadowMap.enabled = f.shadows; sun.castShadow = f.shadows;
  if (f.shadows && sun.shadow.mapSize.x !== q.shadowMap) {
    sun.shadow.mapSize.set(q.shadowMap, q.shadowMap);
    if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; }
  }
  // Réflexions planaires : océan et bande vitrifiée en miroir, ou métal poli qui ne reflète que le ciel
  if (!mirrors || mirrors.on !== f.reflect) {
    if (mirrors) for (const m of mirrors.list) { scene.remove(m); if (m.isReflector) m.dispose(); }
    if (f.reflect) {
      const size = renderer.getDrawingBufferSize(new THREE.Vector2()), w = Math.round(size.x * q.reflectRes), h = Math.round(size.y * q.reflectRes);
      const o = decor.makeOcean(w, h), st = decor.makeStrip(w, h);
      mirrors = { on: true, ocean: o, strip: st, list: [o, st, decor.oceanFallback] };
    } else mirrors = { on: false, ocean: null, strip: decor.stripFallback, list: [decor.oceanFallback, decor.stripFallback] };
    for (const m of mirrors.list) scene.add(m);
  }
  setSSSEnabled(f.sss);
  fx.setEnabled(f.particles);
  for (const b of decor.beams) b.visible = f.volumetric;
  post.setSSAO(f.ssao);
  scene.traverse(o => { if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => m.needsUpdate = true); });
}

function resize() {
  const w = innerWidth, h = innerHeight;
  camera.aspect = w / h; camera.updateProjectionMatrix();
  renderer.setPixelRatio(pr); renderer.setSize(w, h);
  if (post) post.setSize(w, h, pr);
  if (mirrors && mirrors.on) {
    const s = renderer.getDrawingBufferSize(new THREE.Vector2()), r = Q().reflectRes;
    for (const m of [mirrors.ocean, mirrors.strip]) m.getRenderTarget().setSize(Math.round(s.x * r), Math.round(s.y * r));
  }
}

/* ---------------- Écrans ---------------- */
const SCREENS = ['menu', 'pause', 'finish', 'settings'];
function show(id) {
  SCREENS.forEach(s => $(s).classList.toggle('hidden', s !== id));
  document.body.dataset.mode = mode;
  const inGame = mode === 'play' || mode === 'pause' || mode === 'finish';
  $('hud').classList.toggle('hidden', !inGame);
  $('touch').classList.toggle('hidden', !(IS_TOUCH && mode === 'play'));
}
function startRace() {
  raceId++; ship.reset(); Race.reset('countdown'); Cam.first = true; finishShown = false;
  Input.releaseTouch(); Input.recalibrateTilt();
  mode = 'play'; show(null);
}
function goMenu() {
  raceId++; mode = 'menu'; ship.reset(); Race.reset('demo'); Cam.first = true;
  $('menu-best').textContent = Race.best ? 'Meilleur tour : ' + fmt(Race.best) : '';
  show('menu');
}
function pauseGame() { if (mode !== 'play') return; mode = 'pause'; Input.releaseTouch(); show('pause'); }
function resume() { if (mode !== 'pause') return; mode = 'play'; show(null); }
function showFinish() {
  finishShown = true; mode = 'finish';
  $('finish-time').textContent = fmt(Race.t);
  $('finish-laps').innerHTML = Race.laps.map((l, k) => `<li><span>Tour ${k + 1}</span><b>${fmt(l)}</b></li>`).join('') +
    `<li class="best"><span>Meilleur tour</span><b>${fmt(Race.best)}</b></li>`;
  show('finish');
}
function openSettings(from) { settingsFrom = from; syncSettingsForm(); show('settings'); }
function closeSettings() { show(settingsFrom); }

/* ---------------- Réglages ---------------- */
function buildFxList() {
  $('fx-list').innerHTML = FX_LIST.map(([k, label]) =>
    `<label class="field check"><span>${label}</span><input id="fx-${k}" type="checkbox"></label>`).join('');
}
function syncSettingsForm() {
  const custom = !Settings.matchesProfile();
  $('opt-custom').hidden = !custom;
  $('set-quality').value = custom ? 'custom' : S.quality;
  FX_LIST.forEach(([k]) => { $('fx-' + k).checked = !!S.fx[k]; });
  $('set-auto').checked = S.autoAccel; $('set-steer').value = S.steerMode;
  $('set-invert').checked = S.tiltInvert; $('set-sens').value = S.sens; $('set-vibrate').checked = S.vibrate;
  $('set-fps').checked = S.showFps; $('set-dynres').checked = S.dynRes;
  $('row-invert').classList.toggle('hidden', S.steerMode !== 'tilt');
  const q = QUALITY[S.quality];
  $('quality-note').classList.toggle('hidden', q.aa === startQuality.aa && q.terrainSeg === startQuality.terrainSeg && q.texSize === startQuality.texSize);
}
function applySettings() {
  $('fps').classList.toggle('hidden', !S.showFps);
  $('btn-gas').classList.toggle('hidden', S.autoAccel);
  $('steer-hint').textContent = S.steerMode === 'tilt' ? 'Inclinez l’appareil pour diriger' : 'Glissez pour diriger';
  pr = Math.min(devicePixelRatio, Q().prMax); resize();
  applyFx();
}
function bindSettings() {
  buildFxList();
  $('set-quality').addEventListener('change', () => {
    const v = $('set-quality').value; if (v === 'custom') return;
    S.quality = v; S.fx = { ...QUALITY[v].fx }; Settings.save(); syncSettingsForm(); applySettings();
  });
  FX_LIST.forEach(([k]) => $('fx-' + k).addEventListener('change', e => {
    S.fx[k] = e.target.checked; Settings.save(); syncSettingsForm(); applySettings();
  }));
  const upd = async () => {
    S.autoAccel = $('set-auto').checked; S.tiltInvert = $('set-invert').checked;
    S.sens = +$('set-sens').value; S.vibrate = $('set-vibrate').checked; S.showFps = $('set-fps').checked; S.dynRes = $('set-dynres').checked;
    const wanted = $('set-steer').value;
    if (wanted === 'tilt' && S.steerMode !== 'tilt') {
      const ok = await Input.enableTilt();
      S.steerMode = ok ? 'tilt' : 'drag';
      $('tilt-note').classList.toggle('hidden', ok);
    } else S.steerMode = wanted;
    Settings.save(); syncSettingsForm(); applySettings();
  };
  document.querySelectorAll('#settings .ctl').forEach(el => el.addEventListener('change', upd));
  if (S.steerMode === 'tilt') Input.enableTilt().then(ok => { if (!ok) { S.steerMode = 'drag'; Settings.save(); } });
}

/* ---------------- Plein écran, installation, PWA ---------------- */
function bindAppShell() {
  const fsBtn = $('btn-fullscreen');
  if (!document.fullscreenEnabled) fsBtn.classList.add('hidden');
  fsBtn.addEventListener('click', async () => {
    try {
      if (document.fullscreenElement) { await document.exitFullscreen(); return; }
      await document.documentElement.requestFullscreen({ navigationUI: 'hide' });
      if (screen.orientation && screen.orientation.lock) await screen.orientation.lock('landscape').catch(() => {});
    } catch (e) {}
  });
  let deferred = null;
  addEventListener('beforeinstallprompt', e => { e.preventDefault(); deferred = e; $('btn-install').classList.remove('hidden'); });
  $('btn-install').addEventListener('click', async () => { if (!deferred) return; deferred.prompt(); await deferred.userChoice; deferred = null; $('btn-install').classList.add('hidden'); });
  const standalone = matchMedia('(display-mode: standalone)').matches || matchMedia('(display-mode: fullscreen)').matches || navigator.standalone;
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  $('ios-hint').classList.toggle('hidden', !(ios && !standalone));
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('./sw.js').catch(() => {});
}

function bindUI() {
  $('btn-play').addEventListener('click', startRace);
  $('btn-settings').addEventListener('click', () => openSettings('menu'));
  $('btn-pause').addEventListener('click', pauseGame);
  $('btn-resume').addEventListener('click', resume);
  $('btn-restart').addEventListener('click', startRace);
  $('btn-pause-settings').addEventListener('click', () => openSettings('pause'));
  $('btn-quit').addEventListener('click', goMenu);
  $('btn-again').addEventListener('click', startRace);
  $('btn-finish-menu').addEventListener('click', goMenu);
  $('btn-close-settings').addEventListener('click', closeSettings);
  addEventListener('keydown', e => {
    const k = e.key.toLowerCase();
    if (k === 'escape') { if (mode === 'play') pauseGame(); else if (mode === 'pause') resume(); else if (!$('settings').classList.contains('hidden')) closeSettings(); }
    if (k === 'r' && (mode === 'play' || mode === 'pause' || mode === 'finish')) startRace();
    if (k === 'enter' && mode === 'menu' && $('settings').classList.contains('hidden')) startRace();
  });
  document.addEventListener('visibilitychange', () => { if (document.hidden) pauseGame(); });
  document.addEventListener('touchmove', e => { if (!e.target.closest('.scroll')) e.preventDefault(); }, { passive: false });
  document.addEventListener('gesturestart', e => e.preventDefault());
  document.addEventListener('contextmenu', e => e.preventDefault());
  addEventListener('resize', resize);
  addEventListener('orientationchange', () => setTimeout(resize, 200));
}

/* ---------------- Simulation et boucle ---------------- */
const IDLE = { throttle: 0, brake: 0, steer: 0, boost: false };
let lastVib = 0;
function simStep(dt) {
  let inp;
  if (mode === 'menu' || testAuto) inp = autopilot(ship);
  else if (Race.state === 'race') inp = Input.read();
  else if (Race.state === 'finished') inp = { throttle: 0, brake: 0.3, steer: 0, boost: false };
  else inp = IDLE;
  ship.step(inp, dt); Race.update(ship, dt);
  // événements visuels : collisions et points de contrôle
  if (ship.hit > 3 && fxEvents.length < 20) {
    const R = Track.R[ship.idx], s = ship.hitSide;
    fxEvents.push({ type: 'hit', impact: ship.hit, x: ship.pos.x + R.x * s * 1.6, y: ship.pos.y + R.y * s * 1.6, z: ship.pos.z + R.z * s * 1.6,
      nx: R.x * s, ny: R.y * s, nz: R.z * s, vx: ship.vel.x, vy: ship.vel.y, vz: ship.vel.z });
  }
  while (Race.events.length) fxEvents.push(Race.events.shift());
  if (mode === 'play' && ship.hit > 8 && S.vibrate && navigator.vibrate) {
    const now = performance.now(); if (now - lastVib > 250) { navigator.vibrate(Math.min(60, Math.round(ship.hit * 2))); lastVib = now; }
  }
  if (mode === 'play' && Race.state === 'finished' && !finishShown) {
    finishShown = true; const id = raceId;
    setTimeout(() => { if (id === raceId && mode === 'play') showFinish(); }, 1200);
  }
}

const focus = new V3();
let acc = 0, last = 0, frames = 0, fpsT = 0, fps = 0, clock = 0, frozen = false;
function frame(dt) {
  const running = mode === 'menu' || mode === 'play' || mode === 'finish';
  if (running) { acc += dt; while (acc >= CFG.dt) { simStep(CFG.dt); acc -= CFG.dt; } clock += dt; }
  ship.updateMesh(clock); Cam.update(ship, dt);
  // ombres : le volume d'ombre suit le vaisseau, dans la direction de l'étoile
  sun.position.copy(ship.pos).addScaledVector(SUN_DIR, 200); sun.target.position.copy(ship.pos);
  sun2.position.copy(ship.pos).addScaledVector(SUN2_DIR, 200); sun2.target.position.copy(ship.pos);
  updateContactShadow(decor.contact, ship);
  // l'océan miroir n'est calculé que dans la portion du tour où il est réellement visible
  if (mirrors.on) { const f = ship.idx / Track.N, near = f > 0.05 && f < 0.23; mirrors.ocean.visible = near; decor.oceanFallback.visible = !near; }
  else decor.oceanFallback.visible = true;
  if (sunDisc.visible) { sunDisc.position.copy(camera.position).addScaledVector(SUN_DIR, 3500); sunDisc.lookAt(camera.position); }
  // ambiance de la région traversée : brouillard et exposition
  atmosphereAt(ship.idx / Track.N, atmo);
  scene.fog.color.lerp(atmo.color, Math.min(1, dt * 1.5)); scene.fog.density += (atmo.density - scene.fog.density) * Math.min(1, dt * 1.5);
  renderer.toneMappingExposure += (atmo.exposure - renderer.toneMappingExposure) * Math.min(1, dt * 1.5);
  if (!S.fx.hdri) scene.background = PLAIN_BG;
  // particules
  fx.setScale(renderer, camera);
  fx.update(running ? dt : 0, ship, fxEvents, Track, camera, atmo.zone); fxEvents.length = 0;
  // éclairage volumétrique et flou de mouvement
  decor.beamMat.uniforms.uTime.value = clock;
  const sn = Math.max(0, ship.speed) / CFG.maxSpeed;
  const blur = S.fx.motionBlur && running ? THREE.MathUtils.clamp((sn - 0.35) * 0.6, 0, 0.3) + (ship.boosting ? 0.15 : 0) : 0;
  focus.copy(ship.pos).addScaledVector(ship.head, 150);
  post.update(SUN_DIR, S.fx.volumetric ? 1 : 0, blur, focus);
  if (mode !== 'menu') HUD.update(ship, fps);
  post.render(dt);
}
function loop(now) {
  requestAnimationFrame(loop);
  if (frozen) { last = now; return; }
  const dt = Math.min(0.1, (now - last) / 1000); last = now;
  frames++; fpsT += dt;
  if (fpsT >= 1) {
    fps = Math.round(frames / fpsT); frames = 0; fpsT = 0;
    // Résolution dynamique : baisse si < 45 FPS, remonte si > 57 FPS
    if (S.dynRes) {
      const max = Math.min(devicePixelRatio, Q().prMax);
      if (fps < 45 && pr > 0.6) { pr = Math.max(0.6, pr - 0.1); resize(); }
      else if (fps > 57 && pr < max) { pr = Math.min(max, pr + 0.05); resize(); }
    }
  }
  frame(dt);
}

/* ---------------- Démarrage ---------------- */
function start() {
  Input.init(); initScene();
  let t = performance.now();
  tex = buildTextureSets(startQuality.texSize); timings.textures = Math.round(performance.now() - t);
  t = performance.now();
  Terrain.build(scene, startQuality.terrainSeg, tex.rock);
  Track.build(scene, tex.road);
  ship = new Ship(buildShipMesh(withRepeat(tex.metal, 1))); scene.add(ship.mesh);
  decor = buildDecor(scene, tex, startQuality);
  fx = new Effects(scene, startQuality.particles);
  timings.scene = Math.round(performance.now() - t);
  post = new Post(renderer, scene, camera, startQuality.aa);
  Cam.init(camera); HUD.init();
  bindUI(); bindSettings(); bindAppShell(); applySettings();
  $('track-len').textContent = (Track.length / 1000).toFixed(2).replace('.', ',') + ' km';
  goMenu();
  $('loading').classList.add('hidden');
  requestAnimationFrame(t => { last = t; loop(t); });

  // Interface de test (console du navigateur)
  window.__game = {
    CFG, Track, Race, Input, Settings, timings, decor, Terrain, Cam,
    get ship() { return ship; }, get mode() { return mode; }, get pixelRatio() { return pr; },
    get particles() { return fx.add.n + fx.norm.n; }, get renderer() { return renderer; }, get post() { return post; },
    startRace, goMenu, pauseGame, resume, applySettings,
    setAutopilot(v) { testAuto = v; },
    simulate(sec) { const n = Math.round(sec / CFG.dt); for (let k = 0; k < n; k++) simStep(CFG.dt); },
    // rend n images avec un pas fixe et renvoie le temps moyen par image (ms)
    setFrozen(v) { frozen = v; },
    bench(n = 10, dt = 1 / 60) {
      const gl = renderer.getContext(), px = new Uint8Array(4), sync = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
      sync(); const t0 = performance.now(); for (let k = 0; k < n; k++) { frame(dt); sync(); } return (performance.now() - t0) / n;
    }
  };
}

// Laisse le navigateur afficher l'écran de chargement avant les calculs lourds
requestAnimationFrame(() => setTimeout(() => {
  try { start(); }
  catch (e) { $('loading').innerHTML = '<p>Impossible de démarrer le rendu 3D sur cet appareil (WebGL requis).</p><small>' + e.message + '</small>'; throw e; }
}, 30));

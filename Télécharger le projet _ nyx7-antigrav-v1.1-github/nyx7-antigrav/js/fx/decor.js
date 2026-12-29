// Décors des régions : roches du canyon et formations flottantes, forêt de cristaux, végétation
// bioluminescente, faisceaux lumineux volumétriques, océan métallique réfléchissant, ombre de contact.
import * as THREE from '../../vendor/three.module.js';
import { Reflector } from '../../vendor/jsm/objects/Reflector.js';
import { CFG } from '../config.js';
import { Track } from '../track.js';
import { Terrain } from '../terrain.js';
import { fbm, hash } from '../noise.js';
import { registerMaterial, withRepeat } from './textures.js';
import { applySSS } from './sss.js';
import { SUN_DIR } from './sky.js';

const V3 = THREE.Vector3;
let seed = 1; const rand = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
const rr = (a, b) => a + rand() * (b - a);

// Distance horizontale au circuit et hauteur de piste la plus basse à proximité
function trackClearance(x, z) {
  let best = 1e9, y = 0;
  for (let i = 0; i < Track.N; i += 8) { const p = Track.pos[i], d = Math.hypot(p.x - x, p.z - z); if (d < best) { best = d; y = p.y; } }
  return { d: best, y };
}
// Point à côté du circuit, dans une portion [f0, f1] du tour
function besideTrack(f0, f1, dMin, dMax) {
  const i = Math.floor(rr(f0, f1) * Track.N) % Track.N, s = rand() < 0.5 ? -1 : 1, d = rr(dMin, dMax);
  const p = Track.pos[i].clone().addScaledVector(Track.R[i], s * d); p.y = Terrain.height(p.x, p.z);
  return { p, i };
}

function rockGeometry() {
  const g = new THREE.IcosahedronGeometry(1, 4), pa = g.attributes.position, v = new V3();
  for (let k = 0; k < pa.count; k++) {
    v.fromBufferAttribute(pa, k);
    const n = fbm(v.x * 1.8 + 5, v.y * 1.8 + v.z * 1.3, 4);
    v.multiplyScalar(0.75 + n * 0.55); pa.setXYZ(k, v.x, v.y, v.z);
  }
  g.computeVertexNormals(); return g;
}

export function buildDecor(scene, tex, q) {
  seed = 7;
  const out = { beams: [], beamMats: [] };
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), S = new V3(), P = new V3(), E = new THREE.Euler();

  /* ----- Canyon : falaises de roche le long de la piste ----- */
  const rockSet = withRepeat(tex.rock, 2, 3);
  const rockMat = registerMaterial(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, metalness: 0.0, map: rockSet.map }), rockSet, 0x6b4434);
  const rockGeo = rockGeometry();
  const walls = [];
  for (let k = 0; k < 70; k++) {
    const { p, i } = besideTrack(0.22, 0.44, CFG.trackWidth / 2 + 14, 70);
    const top = Track.pos[i].y + rr(10, 55), h = top - p.y, r = rr(9, 20);
    if (h < 10) continue;
    const c = trackClearance(p.x, p.z); if (c.d < CFG.trackWidth / 2 + 5 + r * 1.35) continue;
    walls.push([p.x, p.y + h * 0.45, p.z, r, h * 0.6, r, rand() * 6.28]);
  }
  /* ----- Formations rocheuses flottantes (plateformes suspendues) ----- */
  const floats = [];
  for (let k = 0; k < 34; k++) {
    const { p, i } = besideTrack(0.62, 0.92, 40, 260);
    const y = Track.pos[i].y + rr(25, 140), r = rr(8, 26), c = trackClearance(p.x, p.z);
    if (c.d < CFG.trackWidth / 2 + 6 + r * 1.35 && y - r * 1.1 < c.y + 18) continue;
    floats.push([p.x, y, p.z, r, r * rr(0.45, 0.8), r * rr(0.8, 1.2), rand() * 6.28]);
  }
  const allRocks = walls.concat(floats);
  const rocks = new THREE.InstancedMesh(rockGeo, rockMat, allRocks.length);
  allRocks.forEach((r, k) => { E.set(0, r[6], 0); M.compose(P.set(r[0], r[1], r[2]), Q.setFromEuler(E), S.set(r[3], r[4], r[5])); rocks.setMatrixAt(k, M); });
  rocks.castShadow = rocks.receiveShadow = true; scene.add(rocks);
  out.floatCount = floats.length; out.wallCount = walls.length;

  /* ----- Forêt de cristaux luminescents (diffusion sous la surface) ----- */
  const crySet = withRepeat(tex.crystal, 1, 3);
  const cryMat = registerMaterial(applySSS(new THREE.MeshStandardMaterial({
    color: 0xa58cff, emissive: 0x4a1fb0, emissiveIntensity: 0.55, roughness: 0.12, metalness: 0.0, map: crySet.map
  }), { color: 0xb36bff, thickness: 1.0, power: 3, scale: 1.1, distortion: 0.3, ambient: 0.12 }), crySet, 0x7b5cff);
  const cryGeo = new THREE.CylinderGeometry(0, 1, 1, 6, 1); cryGeo.translate(0, 0.5, 0);
  const cryGeo2 = new THREE.CylinderGeometry(1, 0.6, 1, 6, 1); cryGeo2.translate(0, -0.5, 0);
  const crys = [];
  for (let k = 0; k < 320; k++) {
    const { p, i } = besideTrack(0.43, 0.68, CFG.trackWidth / 2 + 10, 170);
    const c = trackClearance(p.x, p.z), h = rr(15, 75), r = h * rr(0.06, 0.1);
    // les grands cristaux montent jusqu'au niveau de la piste sans jamais la traverser
    if (c.d < CFG.trackWidth / 2 + 8 + r * 2 + h * 0.25 || (c.d < 35 && p.y + h > c.y - 4)) continue;
    crys.push([p.x, p.y - 1, p.z, r, h, rr(-0.22, 0.22), rand() * 6.28, rr(-0.22, 0.22)]);
  }
  const cTop = new THREE.InstancedMesh(cryGeo, cryMat, crys.length), cBase = new THREE.InstancedMesh(cryGeo2, cryMat, crys.length);
  crys.forEach((c, k) => {
    // origine au sommet du tronc : tronc = 60 % de la hauteur (vers le bas), pointe = 30 % (vers le haut)
    E.set(c[5], c[6], c[7]); Q.setFromEuler(E);
    const o = new V3(0, c[4] * 0.6, 0).applyQuaternion(Q).add(P.set(c[0], c[1], c[2]));
    M.compose(o, Q, S.set(c[3], c[4] * 0.3, c[3])); cTop.setMatrixAt(k, M);
    M.compose(o, Q, S.set(c[3], c[4] * 0.6, c[3])); cBase.setMatrixAt(k, M);
  });
  cTop.castShadow = cBase.castShadow = true; scene.add(cTop, cBase);
  out.crystalCount = crys.length;

  /* ----- Végétation bioluminescente : tiges et bulbes translucides ----- */
  const stemMat = applySSS(new THREE.MeshStandardMaterial({ color: 0x2f6f5c, roughness: 0.6 }), { color: 0x5affc8, thickness: 0.6, power: 2, scale: 1.0, ambient: 0.1 });
  const bulbMat = applySSS(new THREE.MeshStandardMaterial({ color: 0x9ffff0, emissive: 0x19e6d2, emissiveIntensity: 0.9, roughness: 0.3 }), { color: 0x7affea, thickness: 1.2, power: 2, scale: 1.4, ambient: 0.25 });
  const stemGeo = new THREE.CylinderGeometry(0.12, 0.35, 1, 6); stemGeo.translate(0, 0.5, 0);
  const bulbGeo = new THREE.SphereGeometry(1, 10, 8);
  const plants = [];
  for (let k = 0; k < 420; k++) {
    const { p } = besideTrack(0, 1, CFG.trackWidth / 2 + 8, 220);
    if (p.y < -11) continue; // pas dans l'océan
    const ph = rr(4, 14), c = trackClearance(p.x, p.z);
    if (c.d < CFG.trackWidth / 2 + 4 || (c.d < 25 && p.y + ph + 3 > c.y - 3)) continue;
    plants.push([p.x, p.y, p.z, ph, rr(-0.25, 0.25), rr(-0.25, 0.25)]);
  }
  const stems = new THREE.InstancedMesh(stemGeo, stemMat, plants.length), bulbs = new THREE.InstancedMesh(bulbGeo, bulbMat, plants.length);
  plants.forEach((pl, k) => {
    E.set(pl[4], 0, pl[5]); Q.setFromEuler(E);
    M.compose(P.set(pl[0], pl[1], pl[2]), Q, S.set(1, pl[3], 1)); stems.setMatrixAt(k, M);
    const top = new V3(0, pl[3], 0).applyQuaternion(Q).add(P.set(pl[0], pl[1], pl[2])), b = 0.8 + pl[3] * 0.08;
    M.compose(top, Q, S.set(b, b * 1.3, b)); bulbs.setMatrixAt(k, M);
  });
  stems.castShadow = true; scene.add(stems, bulbs);
  out.plantCount = plants.length;

  /* ----- Faisceaux lumineux traversant le canyon et la forêt de cristaux ----- */
  const beamGeo = new THREE.CylinderGeometry(1, 1.6, 1, 24, 1, true); beamGeo.translate(0, -0.5, 0);
  const beamMat = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uStrength: { value: 1 }, uColor: { value: new THREE.Color(1.0, 0.78, 0.5) } },
    vertexShader: `varying vec3 vN; varying vec3 vV; varying float vH; varying vec3 vW;
      void main(){ vec4 w = modelMatrix * vec4(position,1.0); vW = w.xyz; vN = normalize(mat3(modelMatrix) * normal);
        vV = normalize(cameraPosition - w.xyz); vH = -position.y; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: `uniform float uTime, uStrength; uniform vec3 uColor; varying vec3 vN; varying vec3 vV; varying float vH; varying vec3 vW;
      void main(){ float edge = pow(abs(dot(normalize(vN), normalize(vV))), 2.5);
        float along = smoothstep(0.0, 0.15, vH) * smoothstep(1.0, 0.55, vH);
        float flick = 0.75 + 0.25 * sin(vW.x * 0.05 + vW.z * 0.04 + uTime * 0.7);
        float a = edge * along * flick * 0.16 * uStrength;
        gl_FragColor = vec4(uColor * a, a); }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide
  });
  const up = new V3(0, 1, 0);
  for (const [f, side, dist, rad] of [[0.25, 1, 40, 12], [0.29, -1, 55, 9], [0.33, 1, 30, 14], [0.38, -1, 45, 10], [0.48, 1, 60, 16], [0.53, -1, 50, 11], [0.58, 1, 35, 13], [0.62, -1, 70, 15]]) {
    const i = Math.floor(f * Track.N), base = Track.pos[i].clone().addScaledVector(Track.R[i], side * dist);
    base.y = Math.max(Terrain.height(base.x, base.z), -12);
    const len = 320, top = base.clone().addScaledVector(SUN_DIR, len);
    const m = new THREE.Mesh(beamGeo, beamMat);
    m.position.copy(top); m.quaternion.setFromUnitVectors(up, SUN_DIR); m.scale.set(rad, len, rad);
    m.renderOrder = 2; scene.add(m); out.beams.push(m);
  }
  out.beamMat = beamMat;

  /* ----- Réflexions planaires : océan métallique et bande vitrifiée de la ligne droite ----- */
  // Shader de réflexion : texture du miroir + effet de Fresnel (plus réfléchissant en incidence rasante)
  // + brouillard. Pas de tone mapping ici : la scène réfléchie l'a déjà reçu.
  const ReflShader = {
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {
      color: { value: null }, tDiffuse: { value: null }, textureMatrix: { value: null },
      uDeep: { value: new THREE.Color(0x0b2a30) }, uMin: { value: 0.25 }, uOpacity: { value: 1 }
    }]),
    vertexShader: `uniform mat4 textureMatrix; varying vec4 vUvR; varying vec3 vW;
      #include <fog_pars_vertex>
      void main() { vec3 transformed = position; vUvR = textureMatrix * vec4(position, 1.0);
        vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; vec4 mvPosition = viewMatrix * w; gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: `uniform vec3 color, uDeep; uniform sampler2D tDiffuse; uniform float uMin, uOpacity; varying vec4 vUvR; varying vec3 vW;
      #include <common>
      #include <fog_pars_fragment>
      void main() { vec3 refl = texture2DProj(tDiffuse, vUvR).rgb; vec3 V = normalize(cameraPosition - vW);
        float f = uMin + (1.0 - uMin) * pow(1.0 - clamp(V.y, 0.0, 1.0), 5.0);
        gl_FragColor = vec4(mix(uDeep, refl * color, f), uOpacity * mix(0.45, 1.0, f));
        #include <fog_fragment>
      }`
  };
  const makeMirror = (geo, w, h, col, deep, min, opacity) => {
    const r = new Reflector(geo, { textureWidth: w, textureHeight: h, color: col, clipBias: 0.003, shader: ReflShader });
    r.material.fog = true; r.material.uniforms.uDeep.value.set(deep); r.material.uniforms.uMin.value = min;
    r.material.uniforms.uOpacity.value = opacity;
    if (opacity < 1) { r.material.transparent = true; r.material.depthWrite = false; }
    r.rotation.x = -Math.PI / 2; r.isReflector = true; return r;
  };
  out.oceanLevel = -12;
  const oceanGeo = new THREE.PlaneGeometry(3400, 3400);
  out.makeOcean = (w, h) => { const r = makeMirror(oceanGeo, w, h, 0xa9cfd4, 0x0d3a40, 0.3, 1); r.position.set(450, out.oceanLevel, -50); return r; };
  out.oceanFallback = new THREE.Mesh(oceanGeo, new THREE.MeshStandardMaterial({ color: 0x6d9298, metalness: 1.0, roughness: 0.12 }));
  out.oceanFallback.rotation.x = -Math.PI / 2; out.oceanFallback.position.set(450, out.oceanLevel, -50); out.oceanFallback.receiveShadow = true;
  // bande vitrifiée posée sur la partie plane de la ligne droite (z de +85 à -235)
  const stripGeo = new THREE.PlaneGeometry(CFG.trackWidth - 2, 320);
  const stripPos = new V3(0, 40.03, -75);
  out.makeStrip = (w, h) => { const r = makeMirror(stripGeo, w, h, 0xd8f4f2, 0x10343a, 0.18, 0.6); r.position.copy(stripPos); r.renderOrder = 1; return r; };
  out.stripFallback = new THREE.Mesh(stripGeo, new THREE.MeshStandardMaterial({ color: 0x2a5a60, metalness: 1.0, roughness: 0.06, transparent: true, opacity: 0.7, depthWrite: false }));
  out.stripFallback.rotation.x = -Math.PI / 2; out.stripFallback.position.copy(stripPos); out.stripFallback.renderOrder = 1;

  /* ----- Ombre de contact sous le vaisseau (occlusion au ras de la piste) ----- */
  const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d');
  const g = x.createRadialGradient(64, 64, 4, 64, 64, 62); g.addColorStop(0, 'rgba(0,0,0,0.75)'); g.addColorStop(1, 'rgba(0,0,0,0)');
  x.fillStyle = g; x.fillRect(0, 0, 128, 128);
  out.contact = new THREE.Mesh(new THREE.PlaneGeometry(5.5, 8), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, fog: false }));
  out.contact.renderOrder = 1; scene.add(out.contact);
  return out;
}

export function updateContactShadow(contact, ship) {
  const i = ship.idx, P = Track.pos[i], U = Track.U[i];
  const h = ship.pos.clone().sub(P).dot(U);
  contact.position.copy(ship.pos).addScaledVector(U, -h + 0.06);
  const xx = new V3().crossVectors(ship.head, U).normalize(), yy = new V3().crossVectors(U, xx);
  contact.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(xx, yy, U));
  contact.material.opacity = THREE.MathUtils.clamp(1.6 - h * 0.45, 0, 1);
}

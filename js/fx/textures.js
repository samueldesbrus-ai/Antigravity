// Textures procédurales raccordables : couleur (albedo), carte de normales, carte de rugosité.
// Chaque jeu de textures est calculé à partir d'une même carte de hauteur pour rester cohérent.
import * as THREE from '../../vendor/three.module.js';
import { pfbm, pcell } from '../noise.js';

const clamp01 = v => v < 0 ? 0 : v > 1 ? 1 : v;
const smooth = (a, b, x) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };

function makeTex(data, size, srgb) {
  const t = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true; t.anisotropy = 8;
  if (srgb) t.encoding = THREE.sRGBEncoding;
  t.needsUpdate = true; return t;
}

// sample(u, v) -> { h: hauteur 0..1, r,g,b: couleur sRGB 0..1, rough: 0..1 }
function generate(size, sample, normalStrength) {
  const n = size * size, H = new Float32Array(n);
  const A = new Uint8Array(n * 4), Rg = new Uint8Array(n * 4), N = new Uint8Array(n * 4);
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
    const k = j * size + i, s = sample((i + 0.5) / size, (j + 0.5) / size);
    H[k] = s.h;
    A[k * 4] = clamp01(s.r) * 255; A[k * 4 + 1] = clamp01(s.g) * 255; A[k * 4 + 2] = clamp01(s.b) * 255; A[k * 4 + 3] = 255;
    const r = clamp01(s.rough) * 255; Rg[k * 4] = r; Rg[k * 4 + 1] = r; Rg[k * 4 + 2] = r; Rg[k * 4 + 3] = 255; // three lit le canal G
  }
  // normales par différences centrées (avec raccord aux bords)
  const st = normalStrength * size / 256;
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
    const l = H[j * size + (i - 1 + size) % size], r = H[j * size + (i + 1) % size];
    const d = H[((j - 1 + size) % size) * size + i], u = H[((j + 1) % size) * size + i];
    let nx = (l - r) * st, ny = (d - u) * st, nz = 1; const len = Math.hypot(nx, ny, nz);
    const k = (j * size + i) * 4;
    N[k] = (nx / len * 0.5 + 0.5) * 255; N[k + 1] = (ny / len * 0.5 + 0.5) * 255; N[k + 2] = (nz / len * 0.5 + 0.5) * 255; N[k + 3] = 255;
  }
  return { map: makeTex(A, size, true), normalMap: makeTex(N, size, false), roughnessMap: makeTex(Rg, size, false) };
}

/* ---------- Revêtement du circuit : grain, joints de dalles, zones humides, marquages ---------- */
function roadSample(u, v, plain) {
  const grain = plain ? 0.5 : pfbm(u, v, 8, 5, 1);
  const seam = Math.min(Math.abs(((v * 4) % 1) - 0.5), 0.5);       // joints transversaux tous les 1/4
  const groove = plain ? 0 : smooth(0.03, 0.0, 0.5 - seam) * -0.35;
  const wet = plain ? 0 : smooth(0.56, 0.64, pfbm(u, v, 3, 3, 9));
  let r = 0.2, g = 0.21, b = 0.235; const m = 0.7 + grain * 0.6 - wet * 0.15;
  r *= m; g *= m; b *= m; let rough = 0.68 - grain * 0.2;
  rough = rough * (1 - wet) + 0.14 * wet;
  if (u < 0.03 || u > 0.97) { r = 1.0; g = 0.62; b = 0.11; rough = 0.45; }               // bordures orange
  else if (Math.abs(u - 0.5) < 0.016 && (v * 2) % 1 < 0.45) { r = 0.1; g = 0.9; b = 0.82; rough = 0.4; } // axe central
  return { h: grain * 0.5 + groove, r, g, b, rough };
}

/* ---------- Roche extraterrestre : fissures cellulaires, strates, relief fractal ---------- */
function rockSample(u, v) {
  const f = pfbm(u, v, 4, 5, 3), ridged = 1 - Math.abs(2 * f - 1), fine = pfbm(u, v, 16, 4, 7);
  const [d1, d2] = pcell(u, v, 8, 2); const crack = smooth(0.0, 0.07, d2 - d1);
  const strata = 0.5 + 0.5 * Math.sin((v + f * 0.35) * Math.PI * 2 * 6);
  let r = 0.55 + strata * 0.22, g = 0.33 + strata * 0.12, b = 0.24 + strata * 0.06;
  const shade = (0.65 + fine * 0.5) * (0.45 + 0.55 * crack);       // cavités assombries
  return { h: ridged * 0.55 + fine * 0.3 - (1 - crack) * 0.5, r: r * shade, g: g * shade, b: b * shade, rough: 0.82 + fine * 0.12 + (1 - crack) * 0.06 };
}

/* ---------- Métal des vaisseaux : panneaux, rivets, usure (poli / usé) ---------- */
function metalSample(u, v) {
  const P = 4, pu = u * P, pv = v * P, fu = pu % 1, fv = pv % 1;
  const edge = Math.min(fu, 1 - fu, fv, 1 - fv);
  const groove = smooth(0.025, 0.0, edge) * -0.7;
  const ru = Math.min(fu, 1 - fu), rv = Math.min(fv, 1 - fv);
  const rivet = (ru < 0.09 && rv < 0.09) ? smooth(0.035, 0.0, Math.hypot(ru - 0.055, rv - 0.055)) * 0.6 : 0;
  const wear = pfbm(u, v, 6, 4, 11), tint = 0.9 + 0.1 * Math.sin(Math.floor(pu) * 12.9 + Math.floor(pv) * 7.3);
  const c = (0.78 + wear * 0.12) * tint * (groove < -0.3 ? 0.55 : 1);
  return { h: groove + rivet + wear * 0.08, r: c, g: c, b: c * 1.02, rough: 0.14 + smooth(0.45, 0.7, wear) * 0.45 + (groove < -0.3 ? 0.3 : 0) };
}

/* ---------- Cristal : facettes cellulaires, veines lumineuses ---------- */
function crystalSample(u, v) {
  const [d1, d2] = pcell(u, v, 5, 4); const vein = smooth(0.05, 0.0, d2 - d1);
  const f = pfbm(u, v, 6, 3, 21);
  return { h: d1 * 0.8 + f * 0.1, r: 0.55 + vein * 0.45, g: 0.55 + vein * 0.4, b: 0.9 + vein * 0.1, rough: 0.06 + f * 0.12 };
}

export function buildTextureSets(size) {
  const t0 = performance.now();
  const sets = {
    road: generate(size, (u, v) => roadSample(u, v, false), 3),
    rock: generate(size, rockSample, 9),
    metal: generate(Math.min(size, 512), metalSample, 10),
    crystal: generate(Math.min(size, 512), crystalSample, 5)
  };
  // Version « sans texture procédurale » du revêtement : marquages seuls, sans bruit
  sets.road.plainMap = generate(128, (u, v) => roadSample(u, v, true), 0).map;
  sets.ms = Math.round(performance.now() - t0);
  return sets;
}

// Copie d'un jeu de textures avec une répétition différente (les images restent partagées)
export function withRepeat(set, rx, ry = rx) {
  const out = {};
  for (const k of ['map', 'normalMap', 'roughnessMap', 'plainMap']) if (set[k]) { out[k] = set[k].clone(); out[k].repeat.set(rx, ry); out[k].needsUpdate = true; }
  return out;
}

// Registre des matériaux texturés : permet d'activer / désactiver chaque type de carte à chaud.
// La rugosité du matériau sert de valeur de repli quand la carte de rugosité est désactivée.
const registry = [];
export function registerMaterial(mat, set, plainColor = null) {
  registry.push({ mat, set, roughFallback: mat.roughness, baseColor: mat.color.clone(), plainColor: plainColor !== null ? new THREE.Color(plainColor) : null });
  return mat;
}
export function applyMaterialFx(fx) {
  for (const { mat, set, roughFallback, baseColor, plainColor } of registry) {
    const map = fx.texProc ? set.map : (set.plainMap || null);
    mat.color.copy(!map && plainColor ? plainColor : baseColor);
    const nm = fx.normal ? set.normalMap : null, rm = fx.rough ? set.roughnessMap : null;
    mat.roughness = rm ? 1.0 : roughFallback;
    if (mat.map !== map || mat.normalMap !== nm || mat.roughnessMap !== rm) {
      mat.map = map; mat.normalMap = nm; mat.roughnessMap = rm; mat.needsUpdate = true;
    }
  }
}

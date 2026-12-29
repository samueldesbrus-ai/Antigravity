// Ciel HDR procédural (aucun fichier HDRI n'est fourni) + éclairage d'environnement (PMREM)
// + brouillard en hauteur avec diffusion vers le soleil + variations d'ambiance par région.
import * as THREE from '../../vendor/three.module.js';
import { vnoise } from '../noise.js';

export const SUN_DIR = new THREE.Vector3(-0.62, 0.30, -0.72).normalize();   // étoile principale (chaude)
export const SUN2_DIR = new THREE.Vector3(0.74, 0.17, -0.65).normalize();   // étoile secondaire (froide)

export function buildHDRSky(renderer, width) {
  const W = width, H = width / 2, data = new Uint16Array(W * H * 4), toHalf = THREE.DataUtils.toHalfFloat;
  const zen = [0.008, 0.05, 0.075], hor = [0.09, 0.44, 0.41], ground = [0.16, 0.10, 0.085], warm = [1.0, 0.72, 0.45], cold = [0.65, 0.85, 1.0];
  const c1 = Math.cos(1.3 * Math.PI / 180), c2 = Math.cos(0.8 * Math.PI / 180);
  for (let j = 0; j < H; j++) {
    const el = ((j + 0.5) / H - 0.5) * Math.PI, ce = Math.cos(el), se = Math.sin(el);
    for (let i = 0; i < W; i++) {
      const phi = ((i + 0.5) / W - 0.5) * Math.PI * 2;
      const dx = ce * Math.cos(phi), dy = se, dz = ce * Math.sin(phi);
      let r, g, b;
      if (el >= 0) {
        const t = Math.pow(el / (Math.PI / 2), 0.42);
        r = hor[0] + (zen[0] - hor[0]) * t; g = hor[1] + (zen[1] - hor[1]) * t; b = hor[2] + (zen[2] - hor[2]) * t;
        // voiles nébuleux colorés dans le haut du ciel
        const neb = Math.max(0, vnoise(phi * 2.2 + 4, el * 5) * vnoise(phi * 5.1, el * 9 + 2) - 0.25) * 0.5 * Math.min(1, el * 3);
        r += neb * 0.25; g += neb * 0.05; b += neb * 0.3;
      } else {
        const t = Math.min(1, -el / 0.18);
        r = hor[0] * 0.8 + (ground[0] - hor[0] * 0.8) * t; g = hor[1] * 0.8 + (ground[1] - hor[1] * 0.8) * t; b = hor[2] * 0.8 + (ground[2] - hor[2] * 0.8) * t;
      }
      // étoile principale : disque très lumineux (valeurs HDR > 1) + halo
      const a1 = dx * SUN_DIR.x + dy * SUN_DIR.y + dz * SUN_DIR.z;
      if (a1 > 0) { const h = Math.pow(a1, 28) * 0.55 + Math.pow(a1, 220) * 3; r += warm[0] * h; g += warm[1] * h; b += warm[2] * h; }
      if (a1 > c1) { r += 60; g += 52; b += 40; }
      const a2 = dx * SUN2_DIR.x + dy * SUN2_DIR.y + dz * SUN2_DIR.z;
      if (a2 > 0) { const h = Math.pow(a2, 40) * 0.5 + Math.pow(a2, 300) * 3; r += cold[0] * h; g += cold[1] * h; b += cold[2] * h; }
      if (a2 > c2) { r += 25; g += 32; b += 40; }
      const k = (j * W + i) * 4;
      data[k] = toHalf(r); data[k + 1] = toHalf(g); data[k + 2] = toHalf(b); data[k + 3] = toHalf(1);
    }
  }
  const tex = new THREE.DataTexture(data, W, H, THREE.RGBAFormat, THREE.HalfFloatType);
  tex.mapping = THREE.EquirectangularReflectionMapping;
  tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearFilter; tex.needsUpdate = true;
  const pm = new THREE.PMREMGenerator(renderer);
  const env = pm.fromEquirectangular(tex).texture; pm.dispose();
  return { texture: tex, envMap: env };
}

// Brouillard en hauteur (plus dense dans les creux) avec diffusion chaude dans la direction du soleil.
// Remplace les fragments de shader standards de three.js : doit être appelé avant la première compilation.
export function installHeightFog() {
  const S = THREE.ShaderChunk, sd = SUN_DIR;
  S.fog_pars_vertex = `#ifdef USE_FOG
  varying float vFogDepth; varying vec3 vFogWorld;
#endif`;
  S.fog_vertex = `#ifdef USE_FOG
  vFogDepth = - mvPosition.z;
  vec4 fogWP = vec4( transformed, 1.0 );
  #ifdef USE_INSTANCING
    fogWP = instanceMatrix * fogWP;
  #endif
  vFogWorld = ( modelMatrix * fogWP ).xyz;
#endif`;
  S.fog_pars_fragment = `#ifdef USE_FOG
  uniform vec3 fogColor; varying float vFogDepth; varying vec3 vFogWorld;
  #ifdef FOG_EXP2
    uniform float fogDensity;
  #else
    uniform float fogNear; uniform float fogFar;
  #endif
#endif`;
  S.fog_fragment = `#ifdef USE_FOG
  vec3 fogRay = vFogWorld - cameraPosition;
  float fogDist = length( fogRay );
  const float hFall = 0.014;
  float dy = fogRay.y;
  float hInt = abs( dy ) > 0.01 ? ( 1.0 - exp( - hFall * dy ) ) / ( hFall * dy ) : 1.0;
  #ifdef FOG_EXP2
    float fogAmt = 1.0 - exp( - fogDensity * exp( - hFall * ( cameraPosition.y - 40.0 ) ) * fogDist * hInt );
  #else
    float fogAmt = smoothstep( fogNear, fogFar, vFogDepth );
  #endif
  float sunAmt = pow( max( dot( fogRay / max( fogDist, 0.001 ), vec3( ${sd.x.toFixed(4)}, ${sd.y.toFixed(4)}, ${sd.z.toFixed(4)} ) ), 0.0 ), 10.0 );
  vec3 fogCol = mix( fogColor, vec3( 1.0, 0.72, 0.45 ), sunAmt * 0.4 );
  gl_FragColor.rgb = mix( gl_FragColor.rgb, fogCol, clamp( fogAmt, 0.0, 1.0 ) );
#endif`;
}

// Ambiances par région (fraction du tour) : couleur du brouillard (sRGB), densité, exposition
const ZONES = [
  { t: 0.00, fog: 0x58b9b0, dens: 0.0009, exp: 1.25 },   // plaine désertique
  { t: 0.22, fog: 0x7aa596, dens: 0.0013, exp: 1.18 },   // canyon (tempêtes de poussière)
  { t: 0.45, fog: 0x6a8fc0, dens: 0.0011, exp: 1.12 },   // forêt de cristaux
  { t: 0.66, fog: 0x63c4bb, dens: 0.0007, exp: 1.32 },   // plateformes suspendues
  { t: 1.00, fog: 0x58b9b0, dens: 0.0009, exp: 1.25 }
];
const ca = new THREE.Color(), cb = new THREE.Color();
export function atmosphereAt(frac, out) {
  let k = 0; while (k < ZONES.length - 2 && frac > ZONES[k + 1].t) k++;
  const a = ZONES[k], b = ZONES[k + 1], t = THREE.MathUtils.smoothstep(frac, a.t + (b.t - a.t) * 0.6, b.t);
  out.color.copy(ca.setHex(a.fog)).lerp(cb.setHex(b.fog), t).convertSRGBToLinear();
  out.density = a.dens + (b.dens - a.dens) * t; out.exposure = a.exp + (b.exp - a.exp) * t;
  out.zone = t < 0.5 ? k : k + 1;
  return out;
}

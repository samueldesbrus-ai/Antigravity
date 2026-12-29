// Diffusion sous la surface (approximation) : la lumière de l'étoile principale traverse
// les matières translucides (cristaux, végétation) et ressort du côté opposé, teintée.
// Ajouté au shader standard de three.js : ombres, brouillard et environnement restent actifs.
import * as THREE from '../../vendor/three.module.js';

export const SSS = { enabled: 1, mats: [] };

export function applySSS(mat, { color = 0x9a6cff, thickness = 1, power = 3, scale = 1.2, distortion = 0.25, ambient = 0.12 } = {}) {
  const u = {
    sssColor: { value: new THREE.Color(color) }, sssThickness: { value: thickness }, sssPower: { value: power },
    sssScale: { value: scale }, sssDistortion: { value: distortion }, sssAmbient: { value: ambient }, sssEnabled: { value: SSS.enabled }
  };
  mat.userData.sss = u;
  mat.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, u);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
uniform vec3 sssColor; uniform float sssThickness, sssPower, sssScale, sssDistortion, sssAmbient, sssEnabled;`)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
#if NUM_DIR_LIGHTS > 0
  {
    vec3 sssL = directionalLights[ 0 ].direction;
    vec3 sssH = normalize( sssL + geometry.normal * sssDistortion );
    float sssT = pow( saturate( dot( geometry.viewDir, - sssH ) ), sssPower ) * sssScale;
    reflectedLight.directDiffuse += sssEnabled * ( sssT + sssAmbient ) * sssThickness * sssColor * directionalLights[ 0 ].color * diffuseColor.rgb;
  }
#endif`);
  };
  mat.customProgramCacheKey = () => 'sss';
  SSS.mats.push(mat);
  return mat;
}

export function setSSSEnabled(on) { SSS.enabled = on ? 1 : 0; for (const m of SSS.mats) m.userData.sss.sssEnabled.value = SSS.enabled; }

// Post-traitement : rendu dans une texture HDR (demi-flottant, anticrénelage MSAA si WebGL 2),
// occlusion ambiante SSAO (optionnelle), puis passe finale qui combine rayons de lumière
// volumétriques, flou de mouvement lié à la vitesse et conversion sRGB.
import * as THREE from '../../vendor/three.module.js';
import { EffectComposer } from '../../vendor/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from '../../vendor/jsm/postprocessing/RenderPass.js';
import { ShaderPass } from '../../vendor/jsm/postprocessing/ShaderPass.js';
import { SSAOPass } from '../../vendor/jsm/postprocessing/SSAOPass.js';

const CompositeShader = {
  uniforms: {
    tDiffuse: { value: null },
    uSun: { value: new THREE.Vector2(0.5, 0.5) }, uSunVis: { value: 0 }, uGod: { value: 0 },
    uBlur: { value: 0 }, uBlurCenter: { value: new THREE.Vector2(0.5, 0.5) }, uAspect: { value: 1 }
  },
  vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
  fragmentShader: `
    uniform sampler2D tDiffuse; uniform vec2 uSun, uBlurCenter; uniform float uSunVis, uGod, uBlur, uAspect;
    varying vec2 vUv;
    vec3 toSRGB(vec3 c){ c = max(c, 0.0); return mix(c * 12.92, 1.055 * pow(c, vec3(1.0/2.4)) - 0.055, step(0.0031308, c)); }
    void main(){
      vec3 col = texture2D(tDiffuse, vUv).rgb;
      // Flou de mouvement radial : nul au centre (trajectoire lisible), croissant vers les bords
      if (uBlur > 0.001) {
        vec2 dir = vUv - uBlurCenter; float d = length(dir * vec2(uAspect, 1.0));
        float amt = uBlur * smoothstep(0.22, 0.75, d);
        if (amt > 0.001) {
          vec3 acc = col;
          for (int i = 1; i < 9; i++) acc += texture2D(tDiffuse, vUv - dir * amt * float(i) / 8.0 * 0.14).rgb;
          col = acc / 9.0;
        }
      }
      // Rayons de lumière : accumulation des zones très lumineuses en direction de l'étoile
      if (uGod * uSunVis > 0.001) {
        vec2 st = (vUv - uSun) / 32.0 * 0.85; vec2 uv = vUv; float decay = 1.0; vec3 rays = vec3(0.0);
        for (int i = 0; i < 32; i++) {
          uv -= st; vec3 s = texture2D(tDiffuse, clamp(uv, 0.001, 0.999)).rgb;
          // seules les zones très lumineuses proches de l'étoile émettent des rayons
          float near = 1.0 - smoothstep(0.0, 0.35, length((uv - uSun) * vec2(uAspect, 1.0)));
          float l = max(dot(s, vec3(0.299, 0.587, 0.114)) - 0.88, 0.0) * near;
          rays += l * decay; decay *= 0.95;
        }
        col += rays * vec3(1.0, 0.8, 0.55) * uGod * uSunVis * 0.35;
      }
      gl_FragColor = vec4(toSRGB(col), 1.0);
    }`
};

export class Post {
  constructor(renderer, scene, camera, aa) {
    this.r = renderer; this.scene = scene; this.camera = camera;
    const size = renderer.getDrawingBufferSize(new THREE.Vector2());
    const rt = new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType });
    if (aa && renderer.capabilities.isWebGL2) rt.samples = 4;
    this.composer = new EffectComposer(renderer, rt);
    this.renderPass = new RenderPass(scene, camera);
    this.final = new ShaderPass(CompositeShader);
    this.composer.addPass(this.renderPass); this.composer.addPass(this.final);
    this.u = this.final.uniforms; this.ssao = null; this.ssaoOn = false;
    this._v = new THREE.Vector3();
  }
  setSSAO(on) {
    if (on === this.ssaoOn) return;
    const size = this.r.getDrawingBufferSize(new THREE.Vector2());
    if (on && !this.ssao) {
      this.ssao = new SSAOPass(this.scene, this.camera, size.x, size.y);
      // distances exprimées en fraction de la profondeur caméra (near..far = 0,3..4000 m)
      this.ssao.kernelRadius = 1.6; this.ssao.minDistance = 0.000004; this.ssao.maxDistance = 0.0012;
      this.ssao.beautyRenderTarget.texture.type = THREE.HalfFloatType;
      // la chaussée est rendue en double face : la passe de normales doit l'être aussi,
      // sinon la SSAO « voit » le terrain sous la piste
      this.ssao.normalMaterial.side = THREE.DoubleSide;
      // le ciel (profondeur maximale) ne doit recevoir aucune occlusion
      const m = this.ssao.ssaoMaterial;
      m.fragmentShader = m.fragmentShader.replace('float viewZ = getViewZ( depth );', 'if ( depth >= 0.9999 ) { gl_FragColor = vec4( 1.0 ); return; }\n\t\t\tfloat viewZ = getViewZ( depth );');
      m.needsUpdate = true;
    }
    if (on && !this.ssao._patched) {
      // les objets transparents (particules, faisceaux, ombre de contact) ne doivent pas produire d'occlusion
      const orig = this.ssao.renderOverride.bind(this.ssao);
      this.ssao.renderOverride = (...a) => {
        const hidden = []; this.scene.traverse(o => { if (o.visible && o.material && o.material.transparent) { o.visible = false; hidden.push(o); } });
        orig(...a); hidden.forEach(o => o.visible = true);
      };
      this.ssao._patched = true;
    }
    this.composer.passes = on ? [this.ssao, this.final] : [this.renderPass, this.final];
    this.ssaoOn = on;
  }
  setSize(w, h, pr) { this.composer.setPixelRatio(pr); this.composer.setSize(w, h); this.u.uAspect.value = w / h; }
  // sunDir : direction de l'étoile ; focus : point visé (centre du flou)
  update(sunDir, god, blur, focus) {
    const c = this.camera, v = this._v;
    v.copy(c.position).addScaledVector(sunDir, 1000).project(c);
    const ahead = c.getWorldDirection(new THREE.Vector3()).dot(sunDir) > 0;
    const edge = Math.max(Math.abs(v.x), Math.abs(v.y));
    this.u.uSun.value.set(v.x * 0.5 + 0.5, v.y * 0.5 + 0.5);
    this.u.uSunVis.value = ahead ? THREE.MathUtils.clamp((1.8 - edge) / 0.8, 0, 1) : 0;
    this.u.uGod.value = god;
    v.copy(focus).project(c); this.u.uBlurCenter.value.set(THREE.MathUtils.clamp(v.x * 0.5 + 0.5, 0.2, 0.8), THREE.MathUtils.clamp(v.y * 0.5 + 0.5, 0.2, 0.8));
    this.u.uBlur.value = blur;
  }
  render(dt) { this.composer.render(dt); }
}

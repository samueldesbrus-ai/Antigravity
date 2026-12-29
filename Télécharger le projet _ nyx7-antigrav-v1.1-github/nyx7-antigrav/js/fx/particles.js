// Système de particules : un seul appel de rendu par système, mémoire préallouée.
// Deux systèmes : additif (propulsion, étincelles, points de contrôle) et normal (poussière, débris, tempête).
import * as THREE from '../../vendor/three.module.js';

const VS = `
attribute float aSize; attribute vec4 aColor;
uniform float uScale;
varying vec4 vColor;
void main() {
  vColor = aColor;
  vec4 mv = modelViewMatrix * vec4( position, 1.0 );
  gl_PointSize = clamp( aSize * uScale / max( -mv.z, 0.1 ), 0.0, 256.0 );
  gl_Position = projectionMatrix * mv;
}`;
const FS = `
varying vec4 vColor;
void main() {
  float d = length( gl_PointCoord - 0.5 );
  float a = smoothstep( 0.5, 0.0, d );
  if ( a <= 0.001 ) discard;
  gl_FragColor = vec4( vColor.rgb, vColor.a * a );
}`;

export class ParticleSystem {
  constructor(capacity, additive) {
    this.cap = capacity; this.n = 0;
    this.p = new Float32Array(capacity * 3); this.v = new Float32Array(capacity * 3);
    this.life = new Float32Array(capacity); this.max = new Float32Array(capacity);
    this.size0 = new Float32Array(capacity); this.grow = new Float32Array(capacity);
    this.col = new Float32Array(capacity * 4); this.grav = new Float32Array(capacity * 3); this.drag = new Float32Array(capacity);
    const g = new THREE.BufferGeometry();
    this.aPos = new THREE.BufferAttribute(new Float32Array(capacity * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.aSize = new THREE.BufferAttribute(new Float32Array(capacity), 1).setUsage(THREE.DynamicDrawUsage);
    this.aColor = new THREE.BufferAttribute(new Float32Array(capacity * 4), 4).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', this.aPos); g.setAttribute('aSize', this.aSize); g.setAttribute('aColor', this.aColor);
    g.setDrawRange(0, 0);
    this.mat = new THREE.ShaderMaterial({
      uniforms: { uScale: { value: 500 } }, vertexShader: VS, fragmentShader: FS,
      transparent: true, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending
    });
    this.points = new THREE.Points(g, this.mat); this.points.frustumCulled = false;
  }
  // o : { p:[x,y,z], v:[x,y,z], life, size, grow, color:[r,g,b,a], g:[x,y,z], drag }
  emit(px, py, pz, vx, vy, vz, life, size, r, g, b, a, grow = 0, gx = 0, gy = 0, gz = 0, drag = 0) {
    if (this.n >= this.cap) return;
    const i = this.n++, i3 = i * 3, i4 = i * 4;
    this.p[i3] = px; this.p[i3 + 1] = py; this.p[i3 + 2] = pz; this.v[i3] = vx; this.v[i3 + 1] = vy; this.v[i3 + 2] = vz;
    this.life[i] = 0; this.max[i] = life; this.size0[i] = size; this.grow[i] = grow;
    this.col[i4] = r; this.col[i4 + 1] = g; this.col[i4 + 2] = b; this.col[i4 + 3] = a;
    this.grav[i3] = gx; this.grav[i3 + 1] = gy; this.grav[i3 + 2] = gz; this.drag[i] = drag;
  }
  update(dt) {
    let i = 0;
    while (i < this.n) {
      this.life[i] += dt;
      if (this.life[i] >= this.max[i]) { this.kill(i); continue; }
      const i3 = i * 3, k = Math.exp(-this.drag[i] * dt);
      this.v[i3] = (this.v[i3] + this.grav[i3] * dt) * k; this.v[i3 + 1] = (this.v[i3 + 1] + this.grav[i3 + 1] * dt) * k; this.v[i3 + 2] = (this.v[i3 + 2] + this.grav[i3 + 2] * dt) * k;
      this.p[i3] += this.v[i3] * dt; this.p[i3 + 1] += this.v[i3 + 1] * dt; this.p[i3 + 2] += this.v[i3 + 2] * dt;
      i++;
    }
    const P = this.aPos.array, S = this.aSize.array, C = this.aColor.array;
    for (let j = 0; j < this.n; j++) {
      const t = this.life[j] / this.max[j], j3 = j * 3, j4 = j * 4;
      P[j3] = this.p[j3]; P[j3 + 1] = this.p[j3 + 1]; P[j3 + 2] = this.p[j3 + 2];
      S[j] = this.size0[j] * (1 + this.grow[j] * t);
      const fade = t < 0.1 ? t / 0.1 : 1 - (t - 0.1) / 0.9;
      C[j4] = this.col[j4]; C[j4 + 1] = this.col[j4 + 1]; C[j4 + 2] = this.col[j4 + 2]; C[j4 + 3] = this.col[j4 + 3] * fade;
    }
    this.aPos.needsUpdate = this.aSize.needsUpdate = this.aColor.needsUpdate = true;
    this.points.geometry.setDrawRange(0, this.n);
  }
  kill(i) { // remplace la particule morte par la dernière (tableau compact)
    const l = --this.n; if (i === l) return;
    const i3 = i * 3, l3 = l * 3, i4 = i * 4, l4 = l * 4;
    for (let k = 0; k < 3; k++) { this.p[i3 + k] = this.p[l3 + k]; this.v[i3 + k] = this.v[l3 + k]; this.grav[i3 + k] = this.grav[l3 + k]; }
    for (let k = 0; k < 4; k++) this.col[i4 + k] = this.col[l4 + k];
    this.life[i] = this.life[l]; this.max[i] = this.max[l]; this.size0[i] = this.size0[l]; this.grow[i] = this.grow[l]; this.drag[i] = this.drag[l];
  }
  clear() { this.n = 0; this.points.geometry.setDrawRange(0, 0); }
}

/* ---------- Émetteurs liés au vaisseau et à la course ---------- */
const V3 = THREE.Vector3, tmp = new V3(), tmp2 = new V3(), rnd = (a, b) => a + Math.random() * (b - a);

export class Effects {
  constructor(scene, capacity) {
    this.add = new ParticleSystem(capacity, true);
    this.norm = new ParticleSystem(Math.round(capacity * 0.8), false);
    scene.add(this.norm.points, this.add.points);
    this.acc = { thrust: 0, dust: 0, storm: 0 }; this.wasBoost = false; this.enabled = true;
  }
  setEnabled(on) { this.enabled = on; this.add.points.visible = this.norm.points.visible = on; if (!on) { this.add.clear(); this.norm.clear(); } }
  setScale(renderer, camera) {
    const h = renderer.getDrawingBufferSize(new THREE.Vector2()).y;
    const s = h / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2));
    this.add.mat.uniforms.uScale.value = this.norm.mat.uniforms.uScale.value = s;
  }
  // ship : état physique ; events : collisions et points de contrôle ; zone : région courante
  update(dt, ship, events, Track, camera, zone) {
    if (!this.enabled) return;
    const sp = Math.max(0, ship.speed), m = ship.mesh, boost = ship.boosting;
    // Propulsion : deux réacteurs, débit et couleur liés à la vitesse et au boost
    this.acc.thrust += dt * (40 + sp * 1.4) * (boost ? 2 : 1);
    while (this.acc.thrust >= 1) {
      this.acc.thrust -= 1;
      for (const s of [-1.55, 1.55]) {
        // position répartie le long du déplacement de l'image : traînée continue, sans paquets
        tmp.set(s, 0, 3.1).applyMatrix4(m.matrixWorld).addScaledVector(ship.vel, -dt * Math.random());
        const back = rnd(6, 14);
        const c = boost ? [1.0, 0.55, 0.12] : [0.35, 0.95, 1.0];
        this.add.emit(tmp.x, tmp.y, tmp.z,
          ship.vel.x * 0.55 - ship.head.x * back + rnd(-1, 1), ship.vel.y * 0.55 - ship.head.y * back + rnd(-1, 1), ship.vel.z * 0.55 - ship.head.z * back + rnd(-1, 1),
          rnd(0.15, 0.32), boost ? 0.45 : 0.3, c[0], c[1], c[2], 0.85, -0.5);
      }
    }
    // Explosion d'énergie au déclenchement du boost
    if (boost && !this.wasBoost) {
      tmp.set(0, 0, 2.8).applyMatrix4(m.matrixWorld);
      for (let k = 0; k < 24; k++) {
        const a = k / 24 * Math.PI * 2; tmp2.copy(ship.up).multiplyScalar(Math.sin(a)).addScaledVector(new V3().crossVectors(ship.head, ship.up), Math.cos(a)).multiplyScalar(16);
        this.add.emit(tmp.x, tmp.y, tmp.z, tmp2.x + ship.vel.x * 0.85, tmp2.y + ship.vel.y * 0.85, tmp2.z + ship.vel.z * 0.85, 0.32, 0.35, 1, 0.6, 0.15, 0.6, 0.5);
      }
    }
    this.wasBoost = boost;
    // Poussière soulevée au ras de la piste, proportionnelle à la vitesse
    if (sp > 20) {
      this.acc.dust += dt * sp * 0.6;
      const side = new V3().crossVectors(ship.head, ship.up);
      while (this.acc.dust >= 1) {
        this.acc.dust -= 1; const sd = rnd(-1, 1);
        tmp.copy(ship.pos).addScaledVector(ship.up, -0.9).addScaledVector(ship.head, 1.5).addScaledVector(side, sd * 1.8).addScaledVector(ship.vel, -dt * Math.random());
        this.norm.emit(tmp.x, tmp.y, tmp.z,
          ship.vel.x * 0.35 + side.x * sd * 5 + ship.up.x * rnd(1, 4), ship.vel.y * 0.35 + side.y * sd * 5 + ship.up.y * rnd(1, 4), ship.vel.z * 0.35 + side.z * sd * 5 + ship.up.z * rnd(1, 4),
          rnd(0.6, 1.2), rnd(1.6, 2.6), 0.72, 0.56, 0.42, 0.22, 2.5, 0, 0, 0, 1.5);
      }
    }
    // Collisions : étincelles et débris
    for (const e of events) {
      if (e.type === 'hit') {
        const n = Math.min(70, Math.round(e.impact * 2.5));
        for (let k = 0; k < n; k++) this.add.emit(e.x, e.y, e.z,
          e.vx * 0.7 - e.nx * rnd(2, 12) + rnd(-6, 6), e.vy * 0.7 - e.ny * rnd(2, 12) + rnd(0, 8), e.vz * 0.7 - e.nz * rnd(2, 12) + rnd(-6, 6),
          rnd(0.25, 0.7), rnd(0.25, 0.45), 1.0, rnd(0.5, 0.8), 0.25, 1, -0.3, 0, -25, 0, 0.5);
        if (e.impact > 15) for (let k = 0; k < 14; k++) this.norm.emit(e.x, e.y, e.z,
          e.vx * 0.6 + rnd(-8, 8), e.vy * 0.6 + rnd(2, 10), e.vz * 0.6 + rnd(-8, 8), rnd(0.8, 1.4), rnd(0.3, 0.6), 0.16, 0.13, 0.11, 0.95, 0, 0, -25, 0, 0.3);
      } else if (e.type === 'checkpoint' || e.type === 'lap') {
        // Anneau lumineux au franchissement d'un point de contrôle
        const i = e.idx, c = Track.pos[i], U = Track.U[i], R = Track.R[i];
        const col = e.type === 'lap' ? [1, 0.62, 0.11] : [0.1, 0.95, 0.85];
        for (let k = 0; k < 140; k++) {
          const a = k / 140 * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a);
          const ox = R.x * ca + U.x * sa, oy = R.y * ca + U.y * sa, oz = R.z * ca + U.z * sa;
          this.add.emit(c.x + U.x * 6 + ox * 12, c.y + U.y * 6 + oy * 12, c.z + U.z * 6 + oz * 12, ox * 14, oy * 14, oz * 14, 0.9, 1.4, col[0], col[1], col[2], 0.9, 0.5, 0, 0, 0, 1);
        }
      }
    }
    // Tempête de poussières colorées autour de la caméra (désert et canyon)
    if (zone === 0 || zone === 1) {
      this.acc.storm += dt * (zone === 1 ? 90 : 35);
      const fwd = camera.getWorldDirection(tmp2), right = new V3().crossVectors(fwd, camera.up).normalize();
      while (this.acc.storm >= 1) {
        this.acc.storm -= 1;
        const d = rnd(20, 150), lat = rnd(-90, 90), h = rnd(-12, 30);
        tmp.copy(camera.position).addScaledVector(fwd, d).addScaledVector(right, lat); tmp.y += h;
        const w = rnd(18, 32), warm = Math.random() < 0.5;
        this.norm.emit(tmp.x, tmp.y, tmp.z, right.x * w, rnd(-1, 2), right.z * w, rnd(2.2, 3.5), rnd(5, 11),
          warm ? 0.86 : 0.62, warm ? 0.52 : 0.45, warm ? 0.36 : 0.72, 0.10, 0.8);
      }
    }
    this.add.update(dt); this.norm.update(dt);
  }
}

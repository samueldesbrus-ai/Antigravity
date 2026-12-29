// Vaisseau : modèle (primitives + métal procédural) et physique antigravitationnelle
import * as THREE from '../vendor/three.module.js';
import { CFG } from './config.js';
import { Track } from './track.js';
import { registerMaterial } from './fx/textures.js';
const V3 = THREE.Vector3;

export function buildShipMesh(metalSet) {
  const g = new THREE.Group();
  const hull = registerMaterial(new THREE.MeshStandardMaterial({ color: 0xe2ded8, metalness: 0.85, roughness: 0.3, map: metalSet.map }), metalSet);
  const accent = registerMaterial(new THREE.MeshStandardMaterial({ color: 0xff9e1b, metalness: 0.55, roughness: 0.4, map: metalSet.map }), metalSet);
  const glow = new THREE.MeshBasicMaterial({ color: 0x6ff6ff });
  const body = new THREE.Mesh(new THREE.ConeGeometry(0.9, 5.2, 6), hull); body.rotation.x = -Math.PI / 2; body.scale.set(1.4, 1, 0.45); g.add(body);
  const cock = new THREE.Mesh(new THREE.SphereGeometry(0.55, 16, 10), new THREE.MeshStandardMaterial({ color: 0x112233, metalness: 0.9, roughness: 0.05 }));
  cock.scale.set(1, 0.6, 1.8); cock.position.set(0, 0.35, -0.2); g.add(cock);
  for (const s of [-1, 1]) {
    const pod = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.5, 3.6), accent); pod.position.set(s * 1.55, 0, 0.6); g.add(pod);
    const wing = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.1, 1.6), hull); wing.position.set(s * 0.9, 0, 0.9); g.add(wing);
    const th = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.28, 0.3, 10), glow); th.rotation.x = Math.PI / 2; th.position.set(s * 1.55, 0, 2.45); g.add(th);
  }
  const flameMat = new THREE.MeshBasicMaterial({ color: 0x6ff6ff, transparent: true, opacity: 0.7, blending: THREE.AdditiveBlending, depthWrite: false });
  const flames = [-1, 1].map(s => { const f = new THREE.Mesh(new THREE.ConeGeometry(0.2, 1.4, 10, 1, true), flameMat); f.rotation.x = -Math.PI / 2; f.position.set(s * 1.55, 0, 3.25); g.add(f); return f; });
  g.userData.flames = flames;
  g.traverse(o => { if (o.isMesh && o.material !== flameMat) o.castShadow = true; });
  return g;
}

export class Ship {
  constructor(mesh) { this.mesh = mesh; this.reset(); }

  reset() {
    const i = Track.N - 30;
    this.idx = i; this.pos = Track.pos[i].clone().addScaledVector(Track.U[i], CFG.hoverH);
    this.vel = new V3(); this.head = Track.T[i].clone(); this.up = Track.U[i].clone();
    this.energy = 100; this.boosting = false; this.padTimer = 0;
    this.steerVis = 0; this.hit = 0; this.hitSide = 0; this.speed = 0; this.lat = 0; this.drifting = false;
  }

  step(inp, dt) {
    const i = this.idx = Track.nearest(this.pos, this.idx);
    const P = Track.pos[i], U = Track.U[i], R = Track.R[i];

    // 1. La vitesse et le cap suivent la rotation de la surface (collage magnétique à la piste)
    const q = new THREE.Quaternion().setFromUnitVectors(this.up, U);
    this.vel.applyQuaternion(q); this.head.applyQuaternion(q); this.up.copy(U);
    this.head.addScaledVector(this.up, -this.head.dot(this.up)).normalize();
    const sNorm = Math.min(1, Math.abs(this.vel.dot(this.head)) / CFG.maxSpeed);
    this.head.applyAxisAngle(this.up, -inp.steer * THREE.MathUtils.lerp(CFG.steer, CFG.steerHigh, sNorm) * dt).normalize();

    // 2. Vitesse décomposée : avant / latéral / normal
    const side = new V3().crossVectors(this.head, this.up).normalize();
    let vf = this.vel.dot(this.head), vs = this.vel.dot(side), vn = this.vel.dot(this.up);

    const canBoost = inp.boost && this.energy > 1;
    this.boosting = canBoost || this.padTimer > 0;
    this.energy = canBoost ? Math.max(0, this.energy - CFG.boostDrain * dt) : Math.min(100, this.energy + CFG.boostRegen * dt);
    this.padTimer = Math.max(0, this.padTimer - dt);
    const vmax = this.boosting ? CFG.boostMax : CFG.maxSpeed;

    let a = inp.throttle * CFG.accel * Math.max(0, 1 - Math.max(0, vf) / vmax);   // accélération progressive
    if (this.boosting) a += CFG.boostAccel * Math.max(0, 1 - vf / CFG.boostMax);
    if (Math.abs(vf) > 0.5) a -= inp.brake * CFG.brake * Math.sign(vf);
    a -= CFG.drag * vf * Math.abs(vf) + CFG.rolling * vf * 0.05;
    vf += a * dt;
    if (vf > vmax) vf += (vmax - vf) * Math.min(1, dt * 1.5);
    if (vf < -15) vf = -15;

    // Adhérence latérale ; dérapage = frein + virage à vitesse élevée
    this.drifting = inp.brake > 0 && Math.abs(inp.steer) > 0.3 && vf > 30;
    vs *= Math.exp(-(this.drifting ? CFG.driftGrip : CFG.grip) * dt);

    // 3. Suspension antigravitationnelle : ressort amorti selon la normale de piste
    const h = new V3().subVectors(this.pos, P).dot(U);
    vn += ((CFG.hoverH - h) * CFG.hoverK - vn * CFG.hoverD - (h > CFG.hoverH * 3 ? CFG.gravity : 0)) * dt;

    this.vel.copy(this.head).multiplyScalar(vf).addScaledVector(side, vs).addScaledVector(this.up, vn);
    this.pos.addScaledVector(this.vel, dt);
    const h2 = new V3().subVectors(this.pos, P).dot(U);
    if (h2 < 0.4) this.pos.addScaledVector(U, 0.4 - h2);

    // 4. Barrières : repositionnement, rebond, perte de vitesse
    const lat = new V3().subVectors(this.pos, P).dot(R), lim = CFG.trackWidth / 2 - 1.7;
    this.hit = 0;
    if (Math.abs(lat) > lim) {
      const s = Math.sign(lat);
      this.pos.addScaledVector(R, (lim - Math.abs(lat)) * s);
      const vr = this.vel.dot(R);
      if (vr * s > 0) {
        this.vel.addScaledVector(R, -vr * 1.35);
        this.vel.multiplyScalar(Math.max(0.6, 1 - Math.abs(vr) * 0.012));
        this.hit = Math.abs(vr); this.hitSide = s;
        this.head.lerp(Track.T[i], 0.25).normalize();
      }
    }

    // 5. Zones de boost
    for (const pd of Track.pads) {
      let d = Math.abs(i - pd.i); d = Math.min(d, Track.N - d);
      if (d < 4 && Math.abs(lat - pd.off) < 4) { if (this.padTimer < CFG.padBoost - 0.2) this.vel.addScaledVector(this.head, 6); this.padTimer = CFG.padBoost; }
    }
    this.speed = this.vel.dot(this.head);
    this.steerVis += (inp.steer - this.steerVis) * Math.min(1, dt * 6);
    this.lat = lat;
  }

  updateMesh(t) {
    const m = this.mesh; m.position.copy(this.pos).addScaledVector(this.up, Math.sin(t * 6) * 0.06);
    const z = this.head.clone().negate(), x = new V3().crossVectors(this.up, z).normalize(), y = new V3().crossVectors(z, x);
    m.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));
    m.rotateZ(-this.steerVis * 0.35); m.rotateY(-this.steerVis * 0.08);
    m.updateMatrixWorld();
    const s = THREE.MathUtils.clamp(this.speed / CFG.maxSpeed, 0.15, 1.2) * (this.boosting ? 1.5 : 1);
    for (const f of m.userData.flames) {
      f.scale.set(1, s * (0.85 + Math.random() * 0.3), 1); f.position.z = 2.6 + 0.7 * s;
      f.material.color.setHex(this.boosting ? 0xff9e1b : 0x6ff6ff);
    }
  }
}

// Pilote automatique : utilisé pour l'écran d'accueil (démo) et les tests
export function autopilot(ship) {
  const tgt = Track.pos[(ship.idx + 40) % Track.N];
  const d = new V3().subVectors(tgt, ship.pos).normalize(), side = new V3().crossVectors(ship.head, ship.up);
  return { throttle: 1, brake: 0, steer: THREE.MathUtils.clamp(d.dot(side) * 4, -1, 1), boost: ship.energy > 60 };
}

// Caméra de poursuite : décalage relatif au vaisseau, anticipation, champ de vision dynamique
import * as THREE from '../vendor/three.module.js';
import { CFG } from './config.js';
import { Track } from './track.js';
const V3 = THREE.Vector3;

export const Cam = {
  init(cam) { this.cam = cam; this.off = new V3(); this.lookOff = new V3(); this.shake = 0; this.first = true; },
  update(ship, dt) {
    const c = this.cam, sn = Math.max(0, ship.speed) / CFG.maxSpeed;
    const ahead = Track.pos[(ship.idx + Math.floor(10 + sn * 25)) % Track.N];
    const wantOff = ship.head.clone().multiplyScalar(-(9.5 + sn * 1.5)).addScaledVector(ship.up, 3.4 - sn * 0.4);
    const wantLook = ship.head.clone().multiplyScalar(12).lerp(ahead.clone().addScaledVector(ship.up, 1).sub(ship.pos), 0.25);
    if (this.first) { this.off.copy(wantOff); this.lookOff.copy(wantLook); this.first = false; }
    this.off.lerp(wantOff, 1 - Math.exp(-dt * 6)); this.lookOff.lerp(wantLook, 1 - Math.exp(-dt * 10));
    if (ship.hit > 3) this.shake = Math.min(1, this.shake + ship.hit * 0.03);
    this.shake *= Math.exp(-dt * 6);
    const sh = this.shake * 0.5 + (ship.boosting ? 0.05 : 0);
    c.position.copy(ship.pos).add(this.off).add(new V3((Math.random() - 0.5) * sh, (Math.random() - 0.5) * sh, (Math.random() - 0.5) * sh));
    c.up.copy(ship.up); c.lookAt(ship.pos.clone().add(this.lookOff));
    c.rotateZ(-ship.steerVis * 0.05);
    // Champ de vision : en portrait, on élargit pour garder une largeur de vue proche du paysage
    let fov = 68 + sn * 18 + (ship.boosting ? 8 : 0);
    if (c.aspect < 1.5) fov = Math.min(100, 2 * Math.atan(Math.tan(fov * Math.PI / 360) * 1.5 / c.aspect) * 180 / Math.PI);
    c.fov += (fov - c.fov) * Math.min(1, dt * 4); c.updateProjectionMatrix();
  }
};

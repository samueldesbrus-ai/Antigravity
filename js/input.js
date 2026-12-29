// Entrées : clavier (AZERTY/QWERTY), manette, tactile (glisser + boutons), inclinaison
import { Settings } from './config.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export const Input = {
  keys: new Set(),
  touch: { steer: 0, gas: false, brake: false, boost: false },
  tilt: { value: 0, neutral: null, active: false },

  init() {
    addEventListener('keydown', e => {
      const k = e.key.toLowerCase(); this.keys.add(k);
      if ([' ', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k)) e.preventDefault();
    });
    addEventListener('keyup', e => this.keys.delete(e.key.toLowerCase()));
    addEventListener('blur', () => { this.keys.clear(); this.releaseTouch(); });
    this.initSteerZone();
    this.bindHold('btn-gas', 'gas'); this.bindHold('btn-brake', 'brake'); this.bindHold('btn-boost', 'boost');
  },

  // Zone de direction : on pose le doigt n'importe où dans la moitié gauche puis on glisse
  initSteerZone() {
    const zone = document.getElementById('steer-zone');
    const base = document.getElementById('stick-base'), knob = document.getElementById('stick-knob');
    let id = null, x0 = 0, y0 = 0;
    const range = () => 70 / Settings.data.sens;
    zone.addEventListener('pointerdown', e => {
      if (id !== null) return;
      id = e.pointerId; x0 = e.clientX; y0 = e.clientY; zone.setPointerCapture(id);
      const r = zone.getBoundingClientRect();
      base.style.left = (x0 - r.left) + 'px'; base.style.top = (y0 - r.top) + 'px';
      base.classList.add('on'); knob.style.transform = 'translate(-50%,-50%)';
      e.preventDefault();
    });
    zone.addEventListener('pointermove', e => {
      if (e.pointerId !== id) return;
      const dx = clamp(e.clientX - x0, -range(), range());
      this.touch.steer = clamp(dx / range(), -1, 1);
      knob.style.transform = `translate(calc(-50% + ${dx * 70 / range()}px), -50%)`;
    });
    const end = e => { if (e.pointerId !== id) return; id = null; this.touch.steer = 0; base.classList.remove('on'); };
    zone.addEventListener('pointerup', end); zone.addEventListener('pointercancel', end); zone.addEventListener('lostpointercapture', end);
  },

  bindHold(elId, key) {
    const el = document.getElementById(elId); if (!el) return;
    const on = e => { this.touch[key] = true; el.classList.add('down'); el.setPointerCapture(e.pointerId); e.preventDefault(); };
    const off = () => { this.touch[key] = false; el.classList.remove('down'); };
    el.addEventListener('pointerdown', on);
    ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(t => el.addEventListener(t, off));
  },

  releaseTouch() { this.touch.steer = 0; this.touch.gas = this.touch.brake = this.touch.boost = false; },

  // Inclinaison de l'appareil (expérimental). iOS exige une autorisation déclenchée par un geste.
  async enableTilt() {
    try {
      if (typeof DeviceOrientationEvent !== 'undefined' && typeof DeviceOrientationEvent.requestPermission === 'function') {
        const r = await DeviceOrientationEvent.requestPermission(); if (r !== 'granted') return false;
      }
    } catch (e) { return false; }
    if (!this._tiltBound) {
      addEventListener('deviceorientation', e => {
        const ang = (screen.orientation && screen.orientation.angle) ?? window.orientation ?? 0;
        let raw;
        if (ang === 90) raw = e.beta; else if (ang === -90 || ang === 270) raw = -e.beta; else raw = e.gamma;
        if (raw == null) return;
        if (this.tilt.neutral === null) this.tilt.neutral = raw;
        this.tilt.value = clamp((raw - this.tilt.neutral) / (22 / Settings.data.sens), -1, 1) * (Settings.data.tiltInvert ? -1 : 1);
        this.tilt.active = true;
      });
      this._tiltBound = true;
    }
    return true;
  },
  recalibrateTilt() { this.tilt.neutral = null; },

  any(...k) { return k.some(x => this.keys.has(x)); },

  read() {
    const s = Settings.data, t = this.touch;
    const k = {
      throttle: this.any('z', 'w', 'arrowup') || t.gas ? 1 : 0,
      brake: this.any('s', 'arrowdown') || t.brake ? 1 : 0,
      steer: (this.any('d', 'arrowright') ? 1 : 0) - (this.any('q', 'a', 'arrowleft') ? 1 : 0),
      boost: this.any(' ') || t.boost
    };
    if (t.steer) k.steer = t.steer;
    if (s.steerMode === 'tilt' && this.tilt.active && Math.abs(this.tilt.value) > 0.04) k.steer = this.tilt.value;
    if (s.autoAccel && !k.brake) k.throttle = 1;
    const gp = navigator.getGamepads ? [...navigator.getGamepads()].find(g => g) : null;
    if (gp) {
      const ax = gp.axes[0] || 0; if (Math.abs(ax) > 0.15) k.steer = ax;
      if (gp.buttons[7]?.value > 0.1) k.throttle = Math.max(k.throttle, gp.buttons[7].value);
      if (gp.buttons[0]?.pressed) k.throttle = 1;
      if (gp.buttons[6]?.value > 0.1) k.brake = Math.max(k.brake, gp.buttons[6].value);
      if (gp.buttons[2]?.pressed || gp.buttons[5]?.pressed) k.boost = true;
    }
    return k;
  }
};

// Interface en course : vitesse, tours, chronos, énergie, mini-carte
import { CFG } from './config.js';
import { Track } from './track.js';
import { Race, fmt } from './race.js';

const $ = id => document.getElementById(id);

export const HUD = {
  init() {
    const mc = $('minimap'); this.mctx = mc.getContext('2d'); this.mw = mc.width;
    let minX = 1e9, maxX = -1e9, minZ = 1e9, maxZ = -1e9;
    for (const p of Track.pos) { minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x); minZ = Math.min(minZ, p.z); maxZ = Math.max(maxZ, p.z); }
    const W = mc.width - 24, sc = Math.min(W / (maxX - minX), W / (maxZ - minZ));
    const ox = 12 + (W - (maxX - minX) * sc) / 2, oz = 12 + (W - (maxZ - minZ) * sc) / 2;
    this.map = p => [ox + (p.x - minX) * sc, oz + (p.z - minZ) * sc];
    this.bg = document.createElement('canvas'); this.bg.width = this.bg.height = mc.width;
    const c = this.bg.getContext('2d');
    c.strokeStyle = 'rgba(255,255,255,0.8)'; c.lineWidth = 5; c.lineJoin = 'round'; c.beginPath();
    for (let i = 0; i <= Track.N; i += 10) { const [x, y] = this.map(Track.pos[i % Track.N]); i ? c.lineTo(x, y) : c.moveTo(x, y); }
    c.stroke();
    const [sx, sy] = this.map(Track.pos[0]); c.fillStyle = '#FF9E1B'; c.fillRect(sx - 7, sy - 2.5, 14, 5);
    this.last = {};
  },
  set(id, v, html) { if (this.last[id] === v) return; this.last[id] = v; html ? ($(id).innerHTML = v) : ($(id).textContent = v); },
  update(ship, fps) {
    const r = Race;
    this.set('speed', Math.max(0, Math.round(ship.speed * 3.6)));
    this.set('lap', `${Math.max(1, r.lap)}/${CFG.laps}`);
    this.set('time', fmt(r.t));
    this.set('cur', fmt(r.lap > 0 && r.state === 'race' ? r.t - r.lapStart : null));
    this.set('best', fmt(r.best));
    this.set('laps', r.laps.map((l, k) => `T${k + 1} ${fmt(l)}`).join('<br>'), true);
    $('boostfill').style.transform = `scaleX(${ship.energy / 100})`;
    $('boostfill').classList.toggle('boosting', ship.boosting);
    this.set('fps', fps + ' FPS');
    let msg = '';
    if (r.state === 'countdown') msg = String(Math.ceil(r.cd));
    else if (r.newBest) msg = '<small>MEILLEUR TOUR</small>';
    this.set('msg', msg, true);
    const c = this.mctx; c.clearRect(0, 0, this.mw, this.mw); c.drawImage(this.bg, 0, 0);
    const [x, y] = this.map(ship.pos); c.fillStyle = '#FF9E1B'; c.strokeStyle = '#3D3935'; c.lineWidth = 3;
    c.beginPath(); c.arc(x, y, 8, 0, 7); c.fill(); c.stroke();
  }
};

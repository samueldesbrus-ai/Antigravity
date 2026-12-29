// Course : compte à rebours, tours, points de contrôle, chronomètre, meilleur tour
import { CFG } from './config.js';
import { Track } from './track.js';

export const Race = {
  reset(state = 'countdown') {
    this.lap = 0; this.cp = 0; this.t = 0; this.lapStart = 0; this.laps = []; this.state = state; this.cd = 3;
    this.lastIdx = null; this.newBest = 0; this.events = [];
    this.best = +localStorage.getItem('nyx7_bestlap') || null;
  },
  // 4 secteurs : un tour n'est validé que si les 3 points de contrôle ont été franchis dans l'ordre
  update(ship, dt) {
    if (this.state === 'countdown') { this.cd -= dt; if (this.cd <= 0) this.state = 'race'; return; }
    if (this.state !== 'race') return;
    this.t += dt;
    const N = Track.N, i = ship.idx, prev = this.lastIdx ?? i; this.lastIdx = i;
    if (this.cp < 3 && Math.floor(i / (N / 4)) === this.cp + 1) { this.cp++; this.events.push({ type: 'checkpoint', idx: i }); }
    if (prev > N * 0.9 && i < N * 0.1) {
      if (this.cp === 3) {
        if (this.lap > 0) {
          const lt = this.t - this.lapStart; this.laps.push(lt);
          if (!this.best || lt < this.best) { this.best = lt; localStorage.setItem('nyx7_bestlap', lt); this.newBest = 2.5; }
        }
        this.lapStart = this.t; this.lap++; this.cp = 0;
        this.events.push({ type: 'lap', idx: 0 });
        if (this.lap > CFG.laps) { this.state = 'finished'; this.lap = CFG.laps; }
      } else if (this.lap === 0) { this.lap = 1; this.lapStart = this.t; this.cp = 0; }
    }
    if (this.newBest) this.newBest = Math.max(0, this.newBest - dt);
  }
};

export function fmt(t) {
  if (t == null) return '--:--.---';
  const m = Math.floor(t / 60), s = t - m * 60;
  return `${m}:${s.toFixed(3).padStart(6, '0')}`;
}

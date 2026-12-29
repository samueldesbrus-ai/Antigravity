// Circuit : spline fermée, repères locaux (T, U, R), chaussée, murs, piliers, zones de boost
import * as THREE from '../vendor/three.module.js';
import { CFG } from './config.js';
import { Terrain } from './terrain.js';
import { registerMaterial } from './fx/textures.js';
const V3 = THREE.Vector3;

export const Track = {
  build(scene, roadSet) {
    const P = [
      [0,40,0],[0,40,-260],[20,44,-480],[110,52,-640],[260,60,-690],[400,58,-620],[450,50,-480],
      [380,42,-360],[300,38,-250],[330,46,-120],[460,62,-60],[600,78,-120],[700,88,-260],
      [820,92,-300],[930,80,-200],[930,64,-20],[820,50,120],[640,46,180],[520,56,300],
      [560,70,460],[470,78,590],[300,70,600],[180,56,500],[160,46,360],[60,40,260],[0,40,140]
    ];
    const curve = new THREE.CatmullRomCurve3(P.map(p => new V3(p[0] * 1.05, p[1], p[2] * 1.05)), true, 'centripetal');
    this.length = curve.getLength();
    const N = this.N = CFG.samples;
    this.pos = []; this.T = []; this.U = []; this.R = [];
    const up = new V3(0, 1, 0);
    for (let i = 0; i < N; i++) { this.pos.push(curve.getPointAt(i / N)); this.T.push(curve.getTangentAt(i / N).normalize()); }
    // Ligne droite de départ rendue exactement plane (x = 0, y = 40, sans dévers) entre les
    // échantillons -60 et +150, avec raccords progressifs : elle accueille la bande vitrifiée réfléchissante.
    const flatW = k => k < -100 || k > 190 ? 0 : k < -60 ? THREE.MathUtils.smoothstep(k, -100, -60) : k > 150 ? 1 - THREE.MathUtils.smoothstep(k, 150, 190) : 1;
    this.flat = new Float32Array(N);
    for (let k = -100; k <= 190; k++) {
      const i = (k + N) % N, w = flatW(k); this.flat[i] = w;
      this.pos[i].x += (0 - this.pos[i].x) * w; this.pos[i].y += (40 - this.pos[i].y) * w;
    }
    for (let k = -102; k <= 192; k++) { const i = (k + N) % N; this.T[i].subVectors(this.pos[(i + 1) % N], this.pos[(i - 1 + N) % N]).normalize(); }
    // Inclinaison des virages proportionnelle à la courbure, lissée
    const bank = new Float32Array(N), sb = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      const cr = new V3().crossVectors(this.T[(i - 8 + N) % N], this.T[(i + 8) % N]).y;
      bank[i] = THREE.MathUtils.clamp(cr * 2.2, -0.32, 0.32);
    }
    for (let i = 0; i < N; i++) { let s = 0; for (let k = -30; k <= 30; k++) s += bank[(i + k + N) % N]; sb[i] = s / 61 * (1 - this.flat[i]); }
    for (let i = 0; i < N; i++) {
      const t = this.T[i];
      const r = new V3().crossVectors(t, up).normalize(), u = new V3().crossVectors(r, t).normalize();
      const q = new THREE.Quaternion().setFromAxisAngle(t, -sb[i]);
      this.R.push(r.applyQuaternion(q)); this.U.push(u.applyQuaternion(q));
    }
    this.buildMesh(scene, roadSet); this.buildPads(scene); this.buildStartGate(scene);
  },

  buildMesh(scene, roadSet) {
    const N = this.N, W = CFG.trackWidth / 2, H = CFG.wallH;
    const road = [], uv = [], idx = [], wall = [], wIdx = [];
    for (let i = 0; i <= N; i++) {
      const j = i % N, p = this.pos[j], r = this.R[j], u = this.U[j];
      const L = p.clone().addScaledVector(r, -W), Rr = p.clone().addScaledVector(r, W);
      road.push(L.x, L.y, L.z, Rr.x, Rr.y, Rr.z);
      const v = i / N * this.length / W / 2; uv.push(0, v, 1, v);
      const Lt = L.clone().addScaledVector(u, H).addScaledVector(r, -0.6), Rt = Rr.clone().addScaledVector(u, H).addScaledVector(r, 0.6);
      wall.push(L.x, L.y, L.z, Lt.x, Lt.y, Lt.z, Rr.x, Rr.y, Rr.z, Rt.x, Rt.y, Rt.z);
      if (i < N) {
        const a = i * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
        const b = i * 4; wIdx.push(b, b + 1, b + 4, b + 1, b + 5, b + 4, b + 2, b + 6, b + 3, b + 3, b + 6, b + 7);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(road, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx); g.computeVertexNormals();
    const roadMat = registerMaterial(new THREE.MeshStandardMaterial({ map: roadSet.map, roughness: 0.55, metalness: 0.25, side: THREE.DoubleSide }), roadSet);
    const roadMesh = new THREE.Mesh(g, roadMat);
    roadMesh.receiveShadow = true; scene.add(roadMesh);

    const wg = new THREE.BufferGeometry();
    wg.setAttribute('position', new THREE.Float32BufferAttribute(wall, 3)); wg.setIndex(wIdx); wg.computeVertexNormals();
    scene.add(new THREE.Mesh(wg, new THREE.MeshStandardMaterial({ color: 0x0c3b44, emissive: 0x19e6d2, emissiveIntensity: 0.35, transparent: true, opacity: 0.55, side: THREE.DoubleSide, depthWrite: false })));

    // Piliers instanciés (un seul appel de rendu)
    const step = 40, cnt = Math.floor(N / step), M = new THREE.Matrix4();
    const inst = new THREE.InstancedMesh(new THREE.CylinderGeometry(1.4, 2.2, 1, 8), new THREE.MeshStandardMaterial({ color: 0x4a3f3a, roughness: 0.6, metalness: 0.5 }), cnt * 2);
    let n = 0;
    for (let i = 0; i < cnt; i++) {
      const j = i * step;
      for (const s of [-1, 1]) {
        const q = this.pos[j].clone().addScaledVector(this.R[j], s * W * 0.7);
        const ground = Math.max(Terrain.height(q.x, q.z), -12), h = q.y - ground - 0.5;
        if (h < 1) M.makeScale(0, 0, 0); else M.compose(new V3(q.x, ground + h / 2, q.z), new THREE.Quaternion(), new V3(1, h, 1));
        inst.setMatrixAt(n++, M);
      }
    }
    inst.castShadow = true; inst.receiveShadow = true; scene.add(inst);
  },

  buildPads(scene) {
    this.pads = [];
    const g = new THREE.PlaneGeometry(7, 14), m = new THREE.MeshBasicMaterial({ color: 0xff9e1b, transparent: true, opacity: 0.85 });
    [0.12, 0.31, 0.47, 0.66, 0.83].forEach((f, k) => {
      const i = Math.floor(f * this.N), off = (k % 2 ? 1 : -1) * CFG.trackWidth * 0.22;
      const mesh = new THREE.Mesh(g, m);
      mesh.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(this.R[i], this.T[i], this.U[i]));
      mesh.position.copy(this.pos[i]).addScaledVector(this.R[i], off).addScaledVector(this.U[i], 0.05);
      scene.add(mesh); this.pads.push({ i, off, mesh });
    });
  },

  buildStartGate(scene) {
    const p = this.pos[0], r = this.R[0], u = this.U[0];
    const mat = new THREE.MeshStandardMaterial({ color: 0x3d3935, emissive: 0xff9e1b, emissiveIntensity: 0.6, metalness: 0.6, roughness: 0.35 });
    for (const s of [-1, 1]) {
      const col = new THREE.Mesh(new THREE.BoxGeometry(1.5, 14, 1.5), mat);
      col.position.copy(p).addScaledVector(r, s * (CFG.trackWidth / 2 + 1.5)).addScaledVector(u, 7); col.castShadow = true; scene.add(col);
    }
    const beam = new THREE.Mesh(new THREE.BoxGeometry(CFG.trackWidth + 4.5, 1.5, 1.5), mat);
    beam.position.copy(p).addScaledVector(u, 14); beam.lookAt(beam.position.clone().add(this.T[0])); beam.castShadow = true; scene.add(beam);
    const line = new THREE.Mesh(new THREE.PlaneGeometry(CFG.trackWidth, 1.2), new THREE.MeshBasicMaterial({ color: 0xffffff }));
    line.position.copy(p).addScaledVector(u, 0.04);
    line.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(r, this.T[0], u)); scene.add(line);
  },

  // Échantillon le plus proche, recherché dans une fenêtre autour du précédent
  nearest(p, hint) {
    let best = hint, bd = Infinity;
    for (let k = -60; k <= 60; k++) { const i = (hint + k + this.N) % this.N, d = this.pos[i].distanceToSquared(p); if (d < bd) { bd = d; best = i; } }
    return best;
  }
};

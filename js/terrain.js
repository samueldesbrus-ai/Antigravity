// Terrain : plan déformé par bruit fractal, couleurs par sommet, occlusion ambiante précalculée
// dans les creux, matériau rocheux procédural (couleur, normales, rugosité).
import * as THREE from '../vendor/three.module.js';
import { fbm } from './noise.js';
import { registerMaterial, withRepeat } from './fx/textures.js';

export const Terrain = {
  height(x, z) { return -5 + fbm(x * 0.0025 + 3, z * 0.0025 + 7, 5) * 70 - 25; },
  build(scene, seg = 160, rockSet = null) {
    const S = 3200;
    const g = new THREE.PlaneGeometry(S, S, seg, seg); g.rotateX(-Math.PI / 2);
    const pa = g.attributes.position, col = [];
    const cA = new THREE.Color(0x5a3d33), cB = new THREE.Color(0xd08a52), cC = new THREE.Color(0x2fb8a8);
    for (let i = 0; i < pa.count; i++) {
      const x = pa.getX(i) + 450, z = pa.getZ(i) - 50; pa.setX(i, x); pa.setZ(i, z);
      const h = this.height(x, z); pa.setY(i, h);
      const t = THREE.MathUtils.clamp((h + 20) / 40, 0, 1); const c = cA.clone().lerp(cB, t);
      if (fbm(x * 0.02, z * 0.02, 2) > 0.68) c.lerp(cC, 0.6);
      // occlusion ambiante : plus le point est en contrebas de son voisinage, plus il est sombre
      const avg = (this.height(x + 35, z) + this.height(x - 35, z) + this.height(x, z + 35) + this.height(x, z - 35)) / 4;
      c.multiplyScalar(THREE.MathUtils.clamp(1 - Math.max(0, avg - h) * 0.035, 0.5, 1));
      c.convertSRGBToLinear();
      col.push(c.r, c.g, c.b);
    }
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.computeVertexNormals();
    const set = rockSet ? withRepeat(rockSet, 60) : {};
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, map: set.map || null });
    if (rockSet) registerMaterial(mat, set);
    const mesh = new THREE.Mesh(g, mat);
    mesh.receiveShadow = true; scene.add(mesh); this.mesh = mesh;
  }
};

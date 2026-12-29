// Bruits procéduraux : valeur 2D, fBm, version périodique (textures raccordables) et cellulaire
export function hash(x, y) { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); }
const fade = t => t * t * (3 - 2 * t);
export function vnoise(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y), u = fade(x - xi), v = fade(y - yi);
  const a = hash(xi, yi), b = hash(xi + 1, yi), c = hash(xi, yi + 1), d = hash(xi + 1, yi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
export function fbm(x, y, o = 5) { let s = 0, a = 0.5, f = 1; for (let i = 0; i < o; i++) { s += a * vnoise(x * f, y * f); f *= 2; a *= 0.5; } return s; }

// Table de 256×256 valeurs aléatoires (générateur congruentiel déterministe) : bien plus rapide
// que le hachage par sinus pour générer les textures, qui demandent des millions d'appels.
const TBL = new Float32Array(65536);
{ let x = 123456789; for (let i = 0; i < 65536; i++) { x = (x * 1103515245 + 12345) & 0x7fffffff; TBL[i] = x / 0x7fffffff; } }
const th = (i, j) => TBL[((i & 255) << 8) | (j & 255)];
const mod = (a, p) => ((a % p) + p) % p;

// Bruit périodique de période p (en cellules) : la texture se raccorde sans couture
export function pnoise(x, y, p, seed = 0) {
  const xi = Math.floor(x), yi = Math.floor(y), u = fade(x - xi), v = fade(y - yi);
  const sx = seed * 37, sy = seed * 91;
  const x0 = mod(xi, p) + sx, x1 = mod(xi + 1, p) + sx, y0 = mod(yi, p) + sy, y1 = mod(yi + 1, p) + sy;
  const a = th(x0, y0), b = th(x1, y0), c = th(x0, y1), d = th(x1, y1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
// fBm périodique : (u, v) dans [0,1[, base = nombre de cellules de la 1re octave
export function pfbm(u, v, base, o = 5, seed = 0) {
  let s = 0, a = 0.5, f = base;
  for (let i = 0; i < o; i++) { s += a * pnoise(u * f, v * f, f, seed + i); f *= 2; a *= 0.5; }
  return s;
}
// Bruit cellulaire (distances au point le plus proche et au suivant), périodique
export function pcell(u, v, n, seed = 0) {
  const x = u * n, y = v * n, xi = Math.floor(x), yi = Math.floor(y); let d1 = 9, d2 = 9;
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
    const cx = xi + i, cy = yi + j, mx = mod(cx, n) + seed * 13, my = mod(cy, n) + seed * 29;
    const px = cx + th(mx, my), py = cy + th(my + 101, mx + 57);
    const dx = px - x, dy = py - y, d = Math.sqrt(dx * dx + dy * dy);
    if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) d2 = d;
  }
  return [d1, d2];
}

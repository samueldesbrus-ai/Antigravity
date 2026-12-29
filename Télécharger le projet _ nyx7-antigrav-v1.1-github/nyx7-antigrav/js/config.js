// Paramètres de jeu, profils graphiques et réglages utilisateur
export const CFG = {
  trackWidth: 26, wallH: 2.2, samples: 3000, laps: 3,
  hoverH: 1.25, hoverK: 90, hoverD: 14, gravity: 30,
  maxSpeed: 125, boostMax: 175,          // m/s (125 m/s = 450 km/h)
  accel: 34, brake: 85, drag: 0.0012, rolling: 0.25,
  steer: 1.9, steerHigh: 1.05, grip: 7.5, driftGrip: 2.2,
  boostAccel: 70, boostDrain: 28, boostRegen: 7,
  padBoost: 1.6, dt: 1 / 120
};

// Liste des effets graphiques activables individuellement
export const FX_LIST = [
  ['texProc',    'Textures procédurales'],
  ['normal',     'Cartes de normales'],
  ['rough',      'Cartes de rugosité'],
  ['ssao',       'Occlusion ambiante (SSAO)'],
  ['hdri',       'Ciel HDR et éclairage d’environnement'],
  ['shadows',    'Ombres douces'],
  ['reflect',    'Réflexions planaires'],
  ['sss',        'Diffusion sous la surface'],
  ['particles',  'Particules'],
  ['volumetric', 'Éclairage volumétrique'],
  ['motionBlur', 'Flou de mouvement']
];

const ALL = v => Object.fromEntries(FX_LIST.map(([k]) => [k, v]));
export const QUALITY = {
  performance: { label: 'Performance', prMax: 1.0, shadowMap: 1024, terrainSeg: 100, texSize: 256, aa: false, reflectRes: 0.25, particles: 600,
    fx: { ...ALL(false), texProc: true, hdri: true, sss: true, particles: true } },
  equilibre:   { label: 'Équilibré',   prMax: 1.5, shadowMap: 1024, terrainSeg: 160, texSize: 512, aa: true,  reflectRes: 0.35, particles: 1500,
    fx: { ...ALL(true), ssao: false } },
  ultra:       { label: 'Ultra',       prMax: 2.0, shadowMap: 2048, terrainSeg: 220, texSize: 1024, aa: true, reflectRes: 0.5, particles: 3000,
    fx: ALL(true) }
};

export const IS_TOUCH = matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;

const KEY = 'nyx7_settings_v2';
export const Settings = {
  data: {
    quality: 'equilibre',
    fx: { ...QUALITY.equilibre.fx },
    autoAccel: IS_TOUCH,      // accélération automatique par défaut sur écran tactile
    steerMode: 'drag',        // 'drag' (glisser) ou 'tilt' (inclinaison)
    tiltInvert: false,
    sens: 1,
    vibrate: true,
    showFps: false,
    dynRes: true              // résolution dynamique
  },
  load() {
    try {
      const saved = JSON.parse(localStorage.getItem(KEY) || '{}');
      const fx = { ...this.data.fx, ...(saved.fx || {}) };
      Object.assign(this.data, saved, { fx });
    } catch (e) {}
    if (!QUALITY[this.data.quality]) this.data.quality = 'equilibre';
    return this.data;
  },
  save() { try { localStorage.setItem(KEY, JSON.stringify(this.data)); } catch (e) {} },
  // vrai si les effets correspondent exactement au profil choisi
  matchesProfile() { const p = QUALITY[this.data.quality].fx; return FX_LIST.every(([k]) => p[k] === this.data.fx[k]); }
};

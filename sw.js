// Service worker : jeu jouable hors ligne après la première visite.
// Pensez à changer VERSION à chaque mise en ligne pour forcer la mise à jour du cache.
const VERSION = 'nyx7-v1.1.0';
const ASSETS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './css/style.css',
  './vendor/three.module.js',
  './vendor/jsm/shaders/CopyShader.js',
  './vendor/jsm/shaders/SSAOShader.js',
  './vendor/jsm/postprocessing/EffectComposer.js',
  './vendor/jsm/postprocessing/MaskPass.js',
  './vendor/jsm/postprocessing/Pass.js',
  './vendor/jsm/postprocessing/RenderPass.js',
  './vendor/jsm/postprocessing/SSAOPass.js',
  './vendor/jsm/postprocessing/ShaderPass.js',
  './vendor/jsm/math/SimplexNoise.js',
  './vendor/jsm/objects/Reflector.js',
  './js/camera.js',
  './js/config.js',
  './js/hud.js',
  './js/input.js',
  './js/main.js',
  './js/noise.js',
  './js/race.js',
  './js/ship.js',
  './js/terrain.js',
  './js/track.js',
  './js/fx/decor.js',
  './js/fx/particles.js',
  './js/fx/post.js',
  './js/fx/sky.js',
  './js/fx/sss.js',
  './js/fx/textures.js',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
  './icons/apple-touch-icon.png',
  './icons/favicon-32.png'
];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k !== VERSION).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  e.respondWith(
    caches.match(req, { ignoreSearch: true }).then(hit => hit || fetch(req).then(res => {
      if (res.ok) { const copy = res.clone(); caches.open(VERSION).then(c => c.put(req, copy)); }
      return res;
    }).catch(() => caches.match('./index.html')))
  );
});

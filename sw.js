/* Tabletop Party Toybox — Offline Service Worker (Zero External Network) */
const CACHE_NAME = 'party-toybox-v3';

const CORE_ASSETS = [
  './',
  './index.html',
  './styles.css',
  './manifest.webmanifest',
  './assets/icon.svg',
  './js/audio.js',
  './js/storage.js',
  './js/party-cup.js',
  './js/physics.js',
  './js/renderer.js',
  './js/game.js',
  './js/engines/jenga-engine.js',
  './js/engines/noahs-ark-engine.js',
  './js/engines/apple-tree-engine.js',
  './js/engines/rhino-hero-engine.js',
  './js/engines/pirate-engine.js',
  './js/engines/croc-engine.js',
  './js/engines/beans-engine.js',
  './js/engines/icecool-engine.js',
  './js/games/canvas-base.js',
  './js/games/iso25d.js',
  './js/games/registry.js',
  './js/games/mini-trap-game.js',
  './js/games/jenga.js',
  './js/games/noahs-ark.js',
  './js/games/apple-tree.js',
  './js/games/rhino-hero.js',
  './js/games/pirate-barrel.js',
  './js/games/croc-dentist.js',
  './js/games/spill-beans.js',
  './js/games/icecool-game.js',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(CORE_ASSETS)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;

  event.respondWith(
    caches.match(event.request).then((cached) => {
      const networkFetch = fetch(event.request)
        .then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy));
          }
          return res;
        })
        .catch(() => cached);
      return cached || networkFetch;
    })
  );
});

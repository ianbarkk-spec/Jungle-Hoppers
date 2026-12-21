// Jungle Hoppers service worker: keeps the game playable after the first load, even offline.
// The cache name and file list below are filled in by the build (see vite.config.ts).
const CACHE = 'jungle-hoppers-0a5f28a172ef';
const FILES = ["./anim/hopper.json","./assets/index-C0Jk70VH.css","./assets/index-DBlCKXkl.js","./icons/icon-180.png","./icons/icon-192.png","./icons/icon-512.png","./index.html","./manifest.webmanifest","./voice/over.mp3","./voice/stay.mp3","./voice/stick.mp3","./voice/tigers.mp3","./voice/watching.mp3","./voice/where.mp3","./"];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k.startsWith('jungle-hoppers-') && k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return; // everything else goes to the network
  e.respondWith(caches.open(CACHE).then(async (c) => {
    const hit = await c.match(req, { ignoreSearch: true, ignoreVary: true });
    if (hit) return hit;
    const res = await fetch(req);
    if (res.ok) c.put(req, res.clone());
    return res;
  }));
});

// Jungle Hoppers service worker: keeps the game playable after the first load, even offline.
// The cache name and file list below are filled in by the build (see vite.config.ts).
const CACHE = 'jungle-hoppers-bff3f295ba87';
const FILES = ["./anim/hopper.json","./assets/index-BHKEyXmp.js","./assets/index-CiOAT1xX.css","./icons/icon-180.png","./icons/icon-192.png","./icons/icon-512.png","./index.html","./manifest.webmanifest","./voice/over.mp3","./voice/stay.mp3","./voice/stick.mp3","./voice/tigers.mp3","./voice/watching.mp3","./voice/where.mp3","./"];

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
  // Files under assets/ have a fingerprint in their name and never change: serve the saved copy.
  // Everything else (the page itself above all) is fetched fresh, so a new version shows on the very next open;
  // the saved copy is only the fallback when there is no connection.
  const fixed = new URL(req.url).pathname.includes('/assets/');
  e.respondWith(caches.open(CACHE).then(async (c) => {
    const hit = await c.match(req, { ignoreSearch: true, ignoreVary: true });
    if (fixed && hit) return hit;
    try {
      const res = await fetch(req, { cache: 'no-cache' });
      if (res.ok) c.put(req, res.clone());
      return res;
    } catch (err) {
      if (hit) return hit;
      throw err;
    }
  }));
});

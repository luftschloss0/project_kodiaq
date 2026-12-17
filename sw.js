/* Project Kodiaq – çevrimdışı önbellek. Hiçbir veri dışarı gönderilmez. */
const CACHE = 'kodiaq-v5';
const LOCAL = ['./', './index.html', './manifest.webmanifest', './icon-192.png', './icon-512.png', './apple-touch-icon.png'];
const CDN = [
  'https://cdn.jsdelivr.net/npm/chart.js@4.4.7/dist/chart.umd.js'
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) =>
    Promise.all([...LOCAL, ...CDN].map((u) => c.add(u).catch(() => null)))
  ).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // Kütüphaneler: önce önbellek
  if (url.hostname === 'cdn.jsdelivr.net') {
    e.respondWith(caches.match(req.url).then((hit) => hit || fetch(req).then((res) => {
      const copy = res.clone();
      caches.open(CACHE).then((c) => c.put(req.url, copy));
      return res;
    })));
    return;
  }
  if (url.origin !== self.location.origin) return;

  // Sayfanın kendisi: önce ağ (güncelleme için), yoksa önbellek
  if (req.mode === 'navigate') {
    e.respondWith(fetch(req).then((res) => {
      const copy = res.clone();
      caches.open(CACHE).then((c) => c.put('./index.html', copy));
      return res;
    }).catch(() => caches.match('./index.html').then((r) => r || caches.match('./'))));
    return;
  }

  e.respondWith(caches.match(req, { ignoreSearch: true }).then((hit) => hit || fetch(req)));
});

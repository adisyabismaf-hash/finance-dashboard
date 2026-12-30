// Simpan tampilan saja (bukan data keuangan) supaya aplikasi cepat terbuka.
var CACHE = 'keu-v7';
var FILES = ['./', 'index.html', 'style.css', 'app.js', 'tema.css', 'langit.js', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/apple-touch-icon.png'];
self.addEventListener('install', function (e) { e.waitUntil(caches.open(CACHE).then(function (c) { return c.addAll(FILES); })); self.skipWaiting(); });
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (ks) { return Promise.all(ks.filter(function (k) { return k !== CACHE; }).map(function (k) { return caches.delete(k); })); }));
  self.clients.claim();
});
self.addEventListener('fetch', function (e) {
  var u = new URL(e.request.url);
  if (u.origin !== location.origin || e.request.method !== 'GET') return;   // data dari Google tidak di-cache
  // no-cache: selalu tanya server (GitHub Pages menyimpan file 10 menit di cache browser).
  e.respondWith(fetch(e.request, { cache: 'no-cache' }).then(function (r) {
    var c = r.clone(); caches.open(CACHE).then(function (ca) { ca.put(e.request, c); }); return r;
  }).catch(function () { return caches.match(e.request); }));
});

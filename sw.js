/* sw.js — 离线缓存。改动了任何被缓存的文件后，把 VERSION 加 1，否则老用户会一直看到旧版本。 */
var VERSION = 'evals-duo-v5';
var SHELL = [
  './', './index.html', './css/app.css',
  './js/core.js', './js/sync.js', './js/mindmap.js', './js/player.js', './js/views.js', './js/pwa.js',
  './manifest.webmanifest', './icon.svg', './icon-192.png', './icon-512.png', './icon-maskable.png',
  './data/u01.js', './data/u02.js', './data/u03.js', './data/u04.js', './data/u05.js', './data/u06.js', './data/u07.js',
  './data/u08.js', './data/u09.js', './data/u10.js', './data/u11.js', './data/u12.js', './data/u13.js'
];

self.addEventListener('install', function (e) {
  e.waitUntil(
    caches.open(VERSION).then(function (c) { return c.addAll(SHELL); }).then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener('activate', function (e) {
  e.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.filter(function (k) { return k !== VERSION; }).map(function (k) { return caches.delete(k); }));
    }).then(function () { return self.clients.claim(); })
  );
});

// 先给缓存（秒开），同时后台更新；断网时回退到缓存或首页
self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET') return;
  if (new URL(req.url).origin !== self.location.origin) return;
  e.respondWith(
    caches.match(req, { ignoreSearch: true }).then(function (hit) {
      var net = fetch(req).then(function (res) {
        if (res && res.ok) {
          var copy = res.clone();
          caches.open(VERSION).then(function (c) { c.put(req, copy); });
        }
        return res;
      }).catch(function () { return hit || caches.match('./index.html'); });
      return hit || net;
    })
  );
});

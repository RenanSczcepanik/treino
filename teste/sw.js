// Service worker: abre o app sem internet e busca a versão nova quando há conexão.
var VERSAO = 'v2.0.2';
var CACHE = 'treino-' + VERSAO;
var ARQUIVOS = ['./', 'index.html', 'config.js', 'manifest.webmanifest', 'icone-192.png', 'icone-512.png'];

self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) { return c.addAll(ARQUIVOS); }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (ks) {
    return Promise.all(ks.filter(function (k) { return k.indexOf('treino-') === 0 && k !== CACHE; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});
// Rede primeiro (até 3 s); sem rede ou lenta, usa a cópia guardada.
self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  e.respondWith(new Promise(function (resolve) {
    var resolvido = false;
    var doCache = function () { return caches.match(req, { ignoreSearch: true }).then(function (r) { return r || caches.match('index.html'); }); };
    var t = setTimeout(function () { doCache().then(function (r) { if (r && !resolvido) { resolvido = true; resolve(r); } }); }, 3000);
    fetch(req).then(function (resp) {
      if (resp && resp.ok) { var copia = resp.clone(); caches.open(CACHE).then(function (c) { c.put(req, copia); }); }
      if (!resolvido) { resolvido = true; clearTimeout(t); resolve(resp); }
    }, function () {
      clearTimeout(t); doCache().then(function (r) { if (!resolvido) { resolvido = true; resolve(r || Response.error()); } });
    });
  }));
});

// Service worker: abre o app sem internet e busca a versão nova quando há conexão.
var VERSAO = 'v2.9.0';
var CACHE = 'treino-' + VERSAO;
var ARQUIVOS = ['./', 'index.html', 'config.js', 'manifest.webmanifest', 'icone-192.png', 'icone-512.png', 'badge.png', 'icone-agua.png'];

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

// ---- Avisos: lembretes de água (push) e botão "Tomei 1 copo" ----
self.addEventListener('push', function (e) {
  // Push sem conteúdo = fim do descanso (enviado pelo servidor na hora exata).
  if (!e.data) {
    e.waitUntil(lerCfg().then(function (cfg) {
      cfg = cfg || {};
      return self.registration.showNotification('⏱️ Descanso acabou', {
        body: 'Bora para a próxima série 💪', icon: 'icone-192.png', badge: 'badge.png', tag: 'descanso', renotify: true,
        silent: cfg.som === false, vibrate: cfg.vibrar === false ? undefined : [600, 150, 600, 150, 900], data: { tipo: 'descanso' }
      });
    }));
    return;
  }
  var d = {};
  try { d = e.data ? e.data.json() : {}; } catch (x) { d = { titulo: 'Treino', corpo: e.data ? e.data.text() : '' }; }
  var op = { body: d.corpo || '', icon: 'icone-192.png', badge: 'badge.png', tag: d.tipo || 'aviso', renotify: true, vibrate: [200, 100, 200], data: d };
  var mostrar = lerCfg().then(function (cfg) {
    if (d.tipo === 'agua') { var dose = (cfg && cfg.dose) || d.dose || 250; op.data.dose = dose; op.actions = [{ action: 'copo', title: '💧 Tomei ' + dose + ' ml' }]; }
    return self.registration.showNotification(d.titulo || 'Treino', op);
  }, function () { return self.registration.showNotification(d.titulo || 'Treino', op); });
  // Diagnóstico: avisa a planilha que o celular recebeu o push (aba Log, tipo push_recebido).
  var diag = d.tipo !== 'agua' ? Promise.resolve() : lerCfg().then(function (cfg) {
    if (!cfg) return;
    return fetch(cfg.api, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ acao: 'registrar', chave: cfg.chave, tipo: 'push_recebido', mensagem: (d.tipo || '') + ' · permissão ' + (self.Notification ? Notification.permission : '?'), versao: VERSAO, canal: cfg.canal || '' }) });
  }).catch(function () {});
  e.waitUntil(Promise.all([mostrar.catch(function (err) {
    return lerCfg().then(function (cfg) { if (cfg) return fetch(cfg.api, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ acao: 'registrar', chave: cfg.chave, tipo: 'erro_push', mensagem: String(err), versao: VERSAO, canal: cfg.canal || '' }) }); });
  }), diag]));
});

function lerCfg1() {
  return caches.open('cfg-app').then(function (c) { return c.match('cfg'); }).then(function (r) { return r ? r.json() : null; });
}
function lerCfg() {
  return lerCfg1().then(function (cfg) { return cfg || new Promise(function (ok) { setTimeout(ok, 700); }).then(lerCfg1); });
}
function avisarApps() {
  return self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (cs) { cs.forEach(function (c) { c.postMessage({ tipo: 'recarregar' }); }); });
}

self.addEventListener('notificationclick', function (e) {
  var n = e.notification; n.close();
  if (e.action === 'copo') {
    // Registra direto na aba Agua (com horário), lendo o total atual e gravando pelo mesmo caminho do app.
    e.waitUntil(lerCfg().then(function (cfg) {
      if (!cfg) throw new Error('sem_cfg');
      var dose = (n.data && n.data.dose) || cfg.dose || 250;
      var post = function (corpo) { return fetch(cfg.api, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(corpo) }).then(function (r) { return r.json(); }).then(function (j) { if (!j || !j.ok) throw new Error((j && j.erro) || 'erro'); return j; }); };
      return post({ acao: 'sync', chave: cfg.chave }).then(function (j) {
        var p = j.pessoa, d = new Date(), z = function (x) { return (x < 10 ? '0' : '') + x; };
        var dt = d.getFullYear() + '-' + z(d.getMonth() + 1) + '-' + z(d.getDate()), hora = z(d.getHours()) + ':' + z(d.getMinutes()), id = dt + '|' + p;
        var r = (j.data.Agua || []).filter(function (x) { return String(x.id) === id; })[0] || {};
        var mlAnt = parseFloat(String(r.ml === undefined ? '' : r.ml).replace(',', '.'));
        if (isNaN(mlAnt)) mlAnt = (parseInt(r.copos, 10) || 0) * 250;
        var regs = r.registros ? String(r.registros) + ';' : '';
        var obj = { id: id, data: dt, pessoa: p, copos: (parseInt(r.copos, 10) || 0) + 1, ml: mlAnt + dose, registros: regs + hora + '|' + dose };
        var cfgs = {}; (j.data.Config || []).forEach(function (c) { cfgs[c.chave] = c.valor; });
        var meta = parseFloat(String(cfgs[p === 'Renan' ? 'agua_renan_ml' : 'agua_micheli_ml'] || '2000').replace(',', '.')) || 2000;
        return post({ acao: 'lote', chave: cfg.chave, ops: [{ t: 'upsert', table: 'Agua', obj: obj }] }).then(function () {
          return caches.open('cfg-app').then(function (c) { return c.put('agua-sw', new Response(JSON.stringify({ t: Date.now(), obj: obj }))); }).catch(function () {}).then(function () { return { ml: obj.ml, meta: meta, hora: hora }; });
        });
      });
    }).then(function (res) {
      var L = function (v) { return (Math.round(v / 10) / 100).toFixed(2).replace(/\.?0+$/, '').replace('.', ',') + ' L'; };
      avisarApps();
      return self.registration.showNotification(res.ml >= res.meta ? '🎉 Meta de água batida!' : '💧 Água registrada às ' + res.hora, { body: L(res.ml) + ' de ' + L(res.meta) + ' hoje' + (res.ml >= res.meta ? '. A Olivinha aprova. 😺' : '.'), icon: 'icone-192.png', badge: 'badge.png', tag: 'agua', silent: true, data: { tipo: 'agua-ok' } });
    }).catch(function (err) {
      self.__ultimoErro = String(err && err.stack || err);
      return self.registration.showNotification('Não deu para registrar', { body: 'Abra o app e marque a água por lá.', icon: 'icone-192.png', badge: 'badge.png', tag: 'agua', data: { tipo: 'erro' } });
    }));
    return;
  }
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (cs) {
    for (var i = 0; i < cs.length; i++) { if ('focus' in cs[i]) return cs[i].focus(); }
    return self.clients.openWindow('./');
  }));
});

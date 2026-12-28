// Deixa o site instalável, abre sem internet e entrega o ícone e o nome escolhidos em "Editar logo"
const COPIA = 'tp-copia-3', MARCA = 'tp-marca';
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(n => n.startsWith('tp-copia-') && n !== COPIA).map(n => caches.delete(n)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url); if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  e.respondWith((async () => {
    if (/\/(app\.webmanifest|icones\/[a-z0-9]+\.png)$/.test(u.pathname)) { const m = await (await caches.open(MARCA)).match(u.origin + u.pathname); if (m) return m; }
    const c = await caches.open(COPIA);
    try { const r = await fetch(e.request); if (r.status === 200) c.put(e.request, r.clone()).catch(() => {}); return r; }
    catch (x) { const g = await c.match(e.request, { ignoreSearch: true }) || (e.request.mode === 'navigate' && await c.match('./', { ignoreSearch: true })); if (g) return g; throw x; }
  })());
});

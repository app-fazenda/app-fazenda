const V = 'fazenda-b545d8a5b4', ARQ = ["./", "app.js", "banco.js", "config.js", "core.js", "icone-180.png", "icone-192.png", "icone-512.png", "icone-recorte.png", "lcar.js", "lcdpr.js", "lib/archivo-latin-wght-normal.woff2", "lib/exceljs.min.js", "lib/jspdf.plugin.autotable.min.js", "lib/jspdf.umd.min.js", "lib/supabase.js", "manifest.webmanifest", "planilha.js", "style.css"];
self.addEventListener('install', e => e.waitUntil(caches.open(V).then(c => c.addAll(ARQ.map(u => new Request(u, { cache: 'reload' }))))));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x !== V && x.startsWith('fazenda-')).map(x => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener('message', e => e.data === 'troca' && self.skipWaiting());
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url); if (e.request.method !== 'GET' || u.origin !== location.origin) return; // o Supabase nunca passa pelo cache
  e.respondWith(caches.open(V).then(async c => (e.request.mode === 'navigate' ? await c.match('./') : await c.match(e.request, { ignoreSearch: true })) || fetch(e.request)));
});

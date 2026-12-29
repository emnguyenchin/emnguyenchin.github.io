const V = 'hoasen-chambai-5';
const F = ['./', 'index.html', 'css/app.css', 'manifest.webmanifest', 'icons/icon.svg', 'icons/icon-192.png', 'js/app.js', 'js/mix.js', 'js/omr.js', 'js/essay.js', 'js/config.js', 'js/sheet.js', 'vendor/jszip.min.js', 'vendor/xlsx.full.min.js', 'vendor/pdf.min.js', 'vendor/pdf.worker.min.js',
  ...['latin', 'latin-ext', 'vietnamese'].map(s => `fonts/patrick-hand-${s}-400-normal.woff2`),
  ...['latin', 'latin-ext', 'vietnamese'].flatMap(s => [400, 600, 700].map(w => `fonts/be-vietnam-pro-${s}-${w}-normal.woff2`))];
self.addEventListener('install', e => { self.skipWaiting(); e.waitUntil(caches.open(V).then(c => c.addAll(F))); });
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x.startsWith('hoasen-chambai-') && x !== V).map(x => caches.delete(x)))).then(() => clients.claim())));
// Có mạng thì lấy bản mới, mất mạng thì dùng bản đã lưu
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || !e.request.url.startsWith(self.registration.scope)) return;
  e.respondWith(fetch(e.request).then(r => { if (r.ok) { const c = r.clone(); caches.open(V).then(x => x.put(e.request, c)); } return r; }).catch(() => caches.match(e.request, { ignoreSearch: true })));
});

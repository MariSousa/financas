const CACHE = 'financas-v2';
const ARQUIVOS = ['./', 'index.html', 'style.css', 'app.js', 'extrato.js', 'vendor/pdf.min.mjs', 'vendor/pdf.worker.min.mjs',
  'manifest.webmanifest', 'icon-180.png', 'icon-192.png', 'icon-512.png'];

self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(ARQUIVOS)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys()
  .then(chaves => Promise.all(chaves.filter(k => k.startsWith('financas-') && k !== CACHE).map(k => caches.delete(k))))
  .then(() => self.clients.claim())));

// Com internet, busca sempre a versão mais nova; sem internet, usa a cópia salva
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(caches.open(CACHE).then(async cache => {
    try {
      const resposta = await fetch(e.request, { cache: 'no-cache' });
      if (resposta.ok) cache.put(e.request, resposta.clone());
      return resposta;
    } catch (erro) {
      const salvo = await cache.match(e.request, { ignoreSearch: true });
      if (salvo) return salvo;
      throw erro;
    }
  }));
});

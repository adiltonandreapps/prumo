/* sw.js · Prumo (versão loja) · © 2026 Adilton Andre
 * Guarda a "casca" do app no aparelho para abrir rápido e sem internet. Os dados não ficam
 * aqui: vêm da planilha no Google (as chamadas ao Google não passam pelo cache). A cópia
 * para abrir sem internet fica no app-loja.js (IndexedDB "prumo-offline"). */
const VERSAO = 'prumo-20270101194509';
const ARQUIVOS = ["./","./licenca-loja.js","./novidades-loja.js","./avisos-loja.js","./nota-loja.js","./juntar-loja.js","./licenca.css","./app-loja.js","./cartao-loja.js","./compacto-loja.js","./config-loja.js","./contas-ordem-loja.js","./extras-loja.js","./extrato-loja.js","./filtros-loja.js","./fixos-loja.js","./gas-sheets.js","./icones/apple-touch-icon.png","./icones/favicon.png","./icones/icone-192.png","./icones/icone-512.png","./icones/icone-maskable-192.png","./icones/icone-maskable-512.png","./index.html","./manifest.json","./pagamento-loja.js","./paginas.css","./politica.html","./servidor.js","./sugestoes-loja.js","./termos.html","./vendor/bootstrap-icons.min.css","./vendor/bootstrap.bundle.min.js","./vendor/bootstrap.min.css","./vendor/chart.umd.js","./vendor/fontes.css","./vendor/fonts/bootstrap-icons.woff","./vendor/fonts/bootstrap-icons.woff2","./vendor/fonts/bricolage.woff2","./vendor/fonts/manrope.woff2","./vendor/jspdf.plugin.autotable.min.js","./vendor/jspdf.umd.min.js","./vendor/jsQR.min.js","./vendor/xlsx.full.min.js"];
self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSAO).then(c => c.addAll(ARQUIVOS)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.indexOf('prumo-') === 0 && k !== VERSAO).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;     // Google e APIs: sempre direto na rede
  // Página e scripts: sempre confere na rede se há versão nova (sem cópia velha do navegador); sem internet, usa a cópia guardada.
  e.respondWith(fetch(new Request(url.href, { cache: 'no-cache', credentials: 'same-origin' })).then(r => {
    const copia = r.clone();
    if (r.ok) caches.open(VERSAO).then(c => c.put(e.request, copia));
    return r;
  }).catch(() => caches.match(e.request, { ignoreSearch: true }).then(r => r || caches.match('./index.html'))));
});

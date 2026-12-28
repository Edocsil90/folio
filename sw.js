/*
 * Folio — Service Worker
 * Guarda apenas os ficheiros da própria app (HTML, manifest, ícones) para funcionar 100% offline.
 * Nunca interceta pedidos a outros domínios e nunca guarda fotografias:
 * as fotografias vivem só no IndexedDB do telemóvel.
 *
 * Quando publicares uma nova versão, muda o número em VERSION e em APP_VERSION (index.html): têm de ser iguais.
 * Sem isso, os telemóveis ficam na versão que já têm.
 */
'use strict';

const VERSION = 'folio-v2.6.2';
const SHELL = [
  './',
  './index.html',
  './manifest.json',
  './icon-192.png',
  './icon-512.png',
  './icon-maskable-512.png',
  './fonts/crimson-400.woff', './fonts/crimson-400i.woff', './fonts/dmsans-400.woff', './fonts/dmsans-400i.woff', './fonts/dmsans-500.woff',
  './fonts/montserrat-500.woff', './fonts/anton-400.woff', './fonts/gelasio-400.woff', './fonts/gelasio-400i.woff', './fonts/caveat-500.woff',
  './fonts/bodoni-500.woff', './fonts/outfit-300.woff', './fonts/pinyon-400.woff'
];
const INDEX_URL = new URL('./index.html', self.registration.scope).href;
const SHELL_URLS = new Set(SHELL.map(u => new URL(u, self.registration.scope).href));   // só isto é guardado e servido

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(VERSION);
    // cache: 'reload' ignora a cache HTTP para garantir ficheiros acabados de publicar
    await cache.addAll(SHELL.map(url => new Request(url, { cache: 'reload' })));
    // Publicação ainda a meio (sw.js novo, index.html antigo): desiste e o navegador volta a tentar mais tarde
    const html = await (await cache.match(INDEX_URL)).text();
    if (!html.includes(`const APP_VERSION = '${VERSION.slice('folio-v'.length)}';`)) {
      await caches.delete(VERSION);
      throw new Error('index.html e sw.js são de versões diferentes');
    }
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(k => /^folio-v\d+(\.\d+)*$/.test(k) && k !== VERSION).map(k => caches.delete(k)));
    await self.clients.claim();
  })());
});

/** Serve a cópia local. Só vai à rede se faltar (por exemplo, se o navegador a tiver apagado). */
async function fromCache(key) {
  const cache = await caches.open(VERSION);
  const cached = await cache.match(key);
  if (cached) return cached;
  try {
    const res = await fetch(key, { cache: 'no-cache', credentials: 'same-origin' });
    if (res.ok && res.type === 'basic') await cache.put(key, res.clone()).catch(() => {});
    return res;
  } catch (_) {
    return new Response('Sem ligação à internet e sem cópia offline desta página.', {
      status: 503,
      headers: { 'Content-Type': 'text/plain; charset=utf-8' }
    });
  }
}

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  url.search = ''; url.hash = '';
  if (!SHELL_URLS.has(url.href)) return;                  // tudo o resto segue para a rede, sem ser guardado
  event.respondWith(fromCache(req.mode === 'navigate' ? INDEX_URL : url.href));
});

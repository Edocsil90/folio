/*
 * Folio — Service Worker
 * Guarda apenas os ficheiros da própria app (HTML, manifest, ícones) para funcionar 100% offline.
 * Nunca interceta pedidos a outros domínios e nunca guarda fotografias:
 * as fotografias vivem só no IndexedDB do telemóvel.
 *
 * Quando publicares uma nova versão, muda o número em VERSION.
 */
'use strict';

const VERSION = 'folio-v2.6.0';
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

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(VERSION);
    // cache: 'reload' ignora a cache HTTP para garantir ficheiros acabados de publicar
    await cache.addAll(SHELL.map(url => new Request(url, { cache: 'reload' })));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(k => k.startsWith('folio-') && k !== VERSION).map(k => caches.delete(k)));
    await self.clients.claim();
  })());
});

/** Responde logo com a cópia local e, em segundo plano, procura uma versão mais recente. */
async function cacheFirstThenRefresh(event, key) {
  const cache = await caches.open(VERSION);
  const cached = await cache.match(key, { ignoreSearch: true });
  const refresh = fetch(key, { cache: 'no-cache', credentials: 'same-origin' })
    .then(res => {
      if (res && res.ok && res.type === 'basic') cache.put(key, res.clone());
      return res;
    })
    .catch(() => null);
  if (cached) {
    event.waitUntil(refresh);
    return cached;
  }
  const fresh = await refresh;
  return fresh || new Response('Sem ligação à internet e sem cópia offline desta página.', {
    status: 503,
    headers: { 'Content-Type': 'text/plain; charset=utf-8' }
  });
}

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;        // nada externo é intercetado
  if (!url.href.startsWith(self.registration.scope)) return;

  if (req.mode === 'navigate') {
    event.respondWith(cacheFirstThenRefresh(event, INDEX_URL));
    return;
  }
  url.search = '';
  event.respondWith(cacheFirstThenRefresh(event, url.href));
});

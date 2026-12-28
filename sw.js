/*
 * Folio: Service Worker
 * Stores only the app's own files (HTML, manifest, icons, fonts) so that it works fully offline.
 * It never intercepts requests to other domains and never stores photos:
 * photos live only in the phone's IndexedDB.
 *
 * When you publish a new version, change the number in VERSION and in APP_VERSION (index.html): they must match.
 * Otherwise, phones stay on the version they already have.
 */
'use strict';

const VERSION = 'folio-v2.6.3';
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
const SHELL_URLS = new Set(SHELL.map(u => new URL(u, self.registration.scope).href));   // only these are stored and served

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(VERSION);
    // cache: 'reload' bypasses the HTTP cache to make sure the files are the ones just published
    await cache.addAll(SHELL.map(url => new Request(url, { cache: 'reload' })));
    // Publication still in progress (new sw.js, old index.html): give up, and the browser tries again later
    const html = await (await cache.match(INDEX_URL)).text();
    if (!html.includes(`const APP_VERSION = '${VERSION.slice('folio-v'.length)}';`)) {
      await caches.delete(VERSION);
      throw new Error('index.html and sw.js are different versions');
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

/** Serves the local copy. Only goes to the network if it is missing (for example, if the browser deleted it). */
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
  if (!SHELL_URLS.has(url.href)) return;                  // everything else goes to the network and is not stored
  event.respondWith(fromCache(req.mode === 'navigate' ? INDEX_URL : url.href));
});

/* eslint-disable no-restricted-globals */
/**
 * Data Engineering Academy — Offline Service Worker (plain JS, no Workbox).
 *
 * Caching strategy:
 * - Install: precache the app shell ('./' and './index.html') resolved against registration scope.
 * - Navigation (HashRouter): network-first with offline fallback to cached './index.html'.
 * - Same-origin './assets/*': cache-first (content-hashed by Vite).
 * - Other same-origin GETs: stale-while-revalidate.
 * - Pinned CDN assets (Pyodide v0.27.2, Mermaid 11.4.1): cache-first with versioned cache names.
 * - Everything else & non-GET: network-only.
 * - Runtime cache size cap: ~150 MB (evicts oldest non-shell entries).
 * - "Make available offline" (src/pwa/offline.ts) fetches every file through these same handlers, so they land in
 *   the caches above; the page keeps its manifest in OFFLINE_CACHE and checks it against Cache Storage.
 *   The cache names here must match CACHE_NAMES in that file (offline.test.ts compares them).
 */

const SHELL_CACHE = 'de-academy-shell-v1';
const ASSETS_CACHE = 'de-academy-assets-v1';
const CDN_PYODIDE_CACHE = 'de-academy-pyodide-0.27.2';
const CDN_MERMAID_CACHE = 'de-academy-mermaid-11.4.1';
const META_CACHE = 'de-academy-meta-v1';
// Written by the page (src/pwa/offline.ts): the list of files "Make available offline" saved. Keep it across updates.
const OFFLINE_CACHE = 'de-academy-offline-v1';

const ACTIVE_CACHES = new Set([
  SHELL_CACHE,
  ASSETS_CACHE,
  CDN_PYODIDE_CACHE,
  CDN_MERMAID_CACHE,
  META_CACHE,
  OFFLINE_CACHE,
]);

const PYODIDE_PREFIX = 'https://cdn.jsdelivr.net/pyodide/v0.27.2/full/';
const MERMAID_PREFIX = 'https://cdn.jsdelivr.net/npm/mermaid@11.4.1/';
const MAX_RUNTIME_BYTES = 150 * 1024 * 1024;
const META_KEY = '/_sw_meta';

function getScopeUrls() {
  const base = (self.registration && self.registration.scope) || new URL('./', self.location.href).href;
  const scopeUrl = new URL('./', base);
  const indexUrl = new URL('./index.html', base);
  const swUrl = new URL('./sw.js', base);
  const assetsPrefixPath = new URL('./assets/', base).pathname;
  return {
    scopeUrl,
    indexUrl,
    swUrl,
    assetsPrefixPath,
    protectedUrls: new Set([scopeUrl.href, indexUrl.href]),
  };
}

function isCacheableResponse(res) {
  return Boolean(res && res.status === 200 && (res.type === 'basic' || res.type === 'cors'));
}

/* ------------------------------------------------------------------ */
/* Runtime cache size tracking & oldest-first eviction (~150 MB cap)   */
/* ------------------------------------------------------------------ */

let metaState = null;
let metaQueue = Promise.resolve();

async function loadMeta() {
  if (metaState) return metaState;
  try {
    const cache = await caches.open(META_CACHE);
    const res = await cache.match(META_KEY);
    if (res) {
      const parsed = await res.json();
      if (parsed && Array.isArray(parsed.entries)) {
        metaState = { entries: parsed.entries };
        return metaState;
      }
    }
  } catch {
    // Ignore corrupt or unavailable metadata; start fresh.
  }
  metaState = { entries: [] };
  return metaState;
}

async function saveMeta(meta) {
  try {
    const cache = await caches.open(META_CACHE);
    await cache.put(
      META_KEY,
      new Response(JSON.stringify(meta), {
        headers: { 'Content-Type': 'application/json' },
      }),
    );
  } catch {
    // Best-effort metadata persistence.
  }
}

async function measureResponseBytes(response) {
  const header = response.headers.get('content-length');
  if (header !== null) {
    const parsed = Number(header);
    if (Number.isFinite(parsed) && parsed >= 0) return parsed;
  }
  try {
    const blob = await response.clone().blob();
    return blob.size;
  } catch {
    return 0;
  }
}

function enqueueSizeUpdate(cacheName, url, bytes, protectedUrls) {
  metaQueue = metaQueue
    .then(async () => {
      if (protectedUrls.has(url)) return;
      const meta = await loadMeta();
      const now = Date.now();
      const idx = meta.entries.findIndex((e) => e.cache === cacheName && e.url === url);
      if (idx >= 0) {
        meta.entries[idx].size = bytes;
        meta.entries[idx].ts = now;
      } else {
        meta.entries.push({ cache: cacheName, url, size: bytes, ts: now });
      }

      let total = 0;
      for (const entry of meta.entries) total += entry.size || 0;

      if (total > MAX_RUNTIME_BYTES) {
        meta.entries.sort((a, b) => a.ts - b.ts);
        const kept = [];
        for (const entry of meta.entries) {
          if (total > MAX_RUNTIME_BYTES && !protectedUrls.has(entry.url)) {
            try {
              const targetCache = await caches.open(entry.cache);
              await targetCache.delete(entry.url);
            } catch {
              // Ignore cache delete failure during eviction.
            }
            total -= entry.size || 0;
          } else {
            kept.push(entry);
          }
        }
        meta.entries = kept;
      }

      await saveMeta(meta);
    })
    .catch(() => {
      // Never break fetch lifecycle if cache accounting fails.
    });
  return metaQueue;
}

async function putWithCap(cacheName, requestOrUrl, response, protectedUrls) {
  if (!isCacheableResponse(response)) return;
  const cacheKey = typeof requestOrUrl === 'string' ? requestOrUrl : requestOrUrl.url;
  try {
    const bytes = await measureResponseBytes(response);
    const cache = await caches.open(cacheName);
    await cache.put(requestOrUrl, response.clone());
    await enqueueSizeUpdate(cacheName, cacheKey, bytes, protectedUrls);
  } catch {
    // QuotaExceededError or transient storage failure must not break live responses.
  }
}

/* ------------------------------------------------------------------ */
/* Lifecycle events                                                    */
/* ------------------------------------------------------------------ */

self.addEventListener('install', (event) => {
  const { scopeUrl, indexUrl } = getScopeUrls();
  event.waitUntil(
    caches.open(SHELL_CACHE).then((cache) => cache.addAll([scopeUrl.href, indexUrl.href])),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys.filter((key) => !ACTIVE_CACHES.has(key)).map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

/* ------------------------------------------------------------------ */
/* Fetch strategies                                                    */
/* ------------------------------------------------------------------ */

async function handleNavigation(request, urls) {
  try {
    const networkResponse = await fetch(request);
    if (isCacheableResponse(networkResponse)) {
      const cache = await caches.open(SHELL_CACHE);
      await cache.put(urls.indexUrl.href, networkResponse.clone());
    }
    return networkResponse;
  } catch {
    const cache = await caches.open(SHELL_CACHE);
    const cachedIndex = await cache.match(urls.indexUrl.href);
    if (cachedIndex) return cachedIndex;
    const cachedScope = await cache.match(urls.scopeUrl.href);
    if (cachedScope) return cachedScope;
    return new Response('Offline — app shell is not cached yet.', {
      status: 503,
      statusText: 'Service Unavailable',
      headers: { 'Content-Type': 'text/plain; charset=utf-8' },
    });
  }
}

async function handleCacheFirst(request, cacheName, urls) {
  const cache = await caches.open(cacheName);
  // ignoreVary: static hosts often send "Vary: Origin" and a script/style tag sends an Origin header that a plain
  // fetch() does not, so files saved by "Make available offline" would otherwise never match the page's requests.
  const cached = await cache.match(request, { ignoreVary: true });
  if (cached) return cached;

  const networkResponse = await fetch(request);
  if (isCacheableResponse(networkResponse)) {
    await putWithCap(cacheName, request, networkResponse, urls.protectedUrls);
  }
  return networkResponse;
}

function handleStaleWhileRevalidate(event, request, urls) {
  return caches.open(SHELL_CACHE).then(async (cache) => {
    const cached = await cache.match(request, { ignoreVary: true });
    const fetchPromise = fetch(request)
      .then(async (networkResponse) => {
        if (isCacheableResponse(networkResponse)) {
          await putWithCap(SHELL_CACHE, request, networkResponse, urls.protectedUrls);
        }
        return networkResponse;
      })
      .catch(() => null);

    if (cached) {
      event.waitUntil(fetchPromise);
      return cached;
    }

    const networkResponse = await fetchPromise;
    if (networkResponse) return networkResponse;
    return fetch(request);
  });
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  let url;
  try {
    url = new URL(request.url);
  } catch {
    return;
  }

  if (url.protocol !== 'http:' && url.protocol !== 'https:') return;

  const urls = getScopeUrls();
  const isSameOrigin = url.origin === self.location.origin;

  // Never intercept or cache the service worker script itself.
  if (isSameOrigin && url.pathname === urls.swUrl.pathname) return;

  // 1. Navigation requests (HashRouter): network-first with offline index.html fallback.
  if (request.mode === 'navigate') {
    event.respondWith(handleNavigation(request, urls));
    return;
  }

  // 2. Pinned immutable CDN runtimes (Pyodide v0.27.2 & Mermaid 11.4.1): cache-first.
  if (url.href.startsWith(PYODIDE_PREFIX)) {
    event.respondWith(handleCacheFirst(request, CDN_PYODIDE_CACHE, urls));
    return;
  }
  if (url.href.startsWith(MERMAID_PREFIX)) {
    event.respondWith(handleCacheFirst(request, CDN_MERMAID_CACHE, urls));
    return;
  }

  // 3. Vite content-hashed assets under ./assets/: cache-first.
  if (isSameOrigin && url.pathname.startsWith(urls.assetsPrefixPath)) {
    event.respondWith(handleCacheFirst(request, ASSETS_CACHE, urls));
    return;
  }

  // 4. Other same-origin GET requests: stale-while-revalidate.
  if (isSameOrigin) {
    event.respondWith(handleStaleWhileRevalidate(event, request, urls));
    return;
  }

  // 5. Everything else: network-only.
});

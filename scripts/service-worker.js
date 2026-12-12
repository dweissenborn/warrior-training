const scope = self.registration.scope
const cachePrefix = 'warrior-training:' + new URL(scope).pathname + ':'
const cacheName = cachePrefix + version
const appUrl = new URL('index.html', scope).href
const urls = new Set(files.map(file => new URL(file, scope).href))

self.addEventListener('install', event => {
  event.waitUntil(caches.open(cacheName).then(cache => cache.addAll(
    Array.from(urls, url => new Request(url, { cache: 'reload' })),
  )))
})

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const names = await caches.keys()
    await Promise.all(names.filter(name => name.startsWith(cachePrefix) && name !== cacheName).map(name => caches.delete(name)))
    await self.clients.claim()
  })())
})

self.addEventListener('fetch', event => {
  const request = event.request
  if (request.method !== 'GET' || !request.url.startsWith(scope)) return
  const url = new URL(request.url)
  const canonical = url.origin + url.pathname
  if (request.mode === 'navigate' && (canonical === scope || canonical === appUrl)) {
    event.respondWith(caches.open(cacheName).then(async cache => await cache.match(appUrl) ?? fetch(request)))
  } else if (urls.has(canonical)) {
    event.respondWith(caches.open(cacheName).then(async cache => await cache.match(canonical) ?? fetch(request)))
  }
})

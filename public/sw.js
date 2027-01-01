// Keeps the web version working offline. Photos are saved by the app under 'photos'.
// Many photos may be shown but not read by other sites, so only a service worker can serve them offline.
const SHELL = 'shell';
const PHOTOS = 'photos';

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

const fresh = async (request, key) => {
  const response = await fetch(request);
  if (response.ok) await (await caches.open(SHELL)).put(key, response.clone());
  return response;
};

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (request.destination === 'image' && url.origin !== location.origin) {
    event.respondWith(
      caches.open(PHOTOS).then((photos) => photos.match(request.url)).then((hit) => hit ?? fetch(request)),
    );
    return;
  }
  if (url.origin !== location.origin || !request.url.startsWith(self.registration.scope)) return;
  if (request.mode === 'navigate') {
    // Every address is the same page, so one copy serves them all.
    event.respondWith(
      fresh(request, self.registration.scope).catch(() => caches.match(self.registration.scope)),
    );
    return;
  }
  // File names carry a content hash, so a saved copy never goes stale.
  event.respondWith(caches.match(request).then((hit) => hit ?? fresh(request, request)));
});

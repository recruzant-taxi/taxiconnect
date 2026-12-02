// Chhota service worker: app ko "install" karne layak banata hai. Koi purana data cache nahi karta.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));
self.addEventListener('fetch', () => {});

const CACHE = 'tdtc-eccf6167e6';
const FILES = ['./', 'index.html', 'vendor/three.module.js', 'css/style.css', 'js/actors.js', 'js/atmosphere.js', 'js/bots.js', 'js/combat.js', 'js/controls.js', 'js/main.js', 'js/menu3d.js', 'js/menuData.js', 'js/models.js', 'js/scene.js', 'js/scenery.js', 'js/scope.js', 'js/sfx.js', 'js/shop.js', 'js/species.js', 'js/stations.js', 'js/teams.js', 'js/vehicleView.js', 'js/vehicles.js', 'js/vr.js', 'js/world.js', 'js/wristShop.js'];
self.addEventListener('install', (e) => e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil(caches.keys()
  .then((keys) => Promise.all(keys.filter((k) => k.startsWith('tdtc-') && k !== CACHE).map((k) => caches.delete(k))))
  .then(() => self.clients.claim())));
// newest copy from the web first; the saved copy only when offline
self.addEventListener('fetch', (e) => e.respondWith(fetch(e.request, { cache: 'no-cache' })
  .catch(() => caches.match(e.request, { ignoreSearch: true }))));

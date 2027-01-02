const CACHE = 'tdtc-dcae1fd1a4';
const FILES = ['./', 'index.html', 'vendor/three.module.js', 'css/style.css', 'js/actors.js', 'js/atmosphere.js', 'js/bots.js', 'js/cityMap.js', 'js/combat.js', 'js/config.js', 'js/controls.js', 'js/daily.js', 'js/dday.js', 'js/ddayMap.js', 'js/main.js', 'js/menu3d.js', 'js/menuData.js', 'js/modeGame.js', 'js/modeView.js', 'js/models.js', 'js/music.js', 'js/nav.js', 'js/net.js', 'js/netmatch.js', 'js/ogBoard.js', 'js/protocol.js', 'js/scene.js', 'js/scenery.js', 'js/scope.js', 'js/sfx.js', 'js/shop.js', 'js/species.js', 'js/stations.js', 'js/statues.js', 'js/teams.js', 'js/vehicleView.js', 'js/vehicles.js', 'js/vr.js', 'js/weather.js', 'js/world.js', 'js/wristShop.js', 'js/zombie.js', 'img/dday.jpg', 'img/zombie.jpg'];
self.addEventListener('install', (e) => e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil(caches.keys()
  .then((keys) => Promise.all(keys.filter((k) => k.startsWith('tdtc-') && k !== CACHE).map((k) => caches.delete(k))))
  .then(() => self.clients.claim())));
// newest copy from the web first; the saved copy only when offline
self.addEventListener('fetch', (e) => e.respondWith(fetch(e.request, { cache: 'no-cache' })
  .catch(() => caches.match(e.request, { ignoreSearch: true }))));

"""Builds the web-upload folder for GitHub Pages. Your game files are not changed."""
import hashlib, pathlib, shutil, urllib.request

ROOT = pathlib.Path(__file__).resolve().parent
OUT = ROOT / "web-upload"
LIB = ROOT / "vendor" / "three.module.js"

if not LIB.exists():
    print("Downloading Three.js...")
    LIB.parent.mkdir(exist_ok=True)
    LIB.write_bytes(urllib.request.urlopen(
        "https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.js", timeout=60).read())

# Only these are published: no certificates, keys or setup scripts
files = [ROOT / "index.html", LIB, *sorted((ROOT / "css").glob("*.css")), *sorted((ROOT / "js").glob("*.js")), *sorted((ROOT / "img").glob("*.jpg"))]
shutil.rmtree(OUT, ignore_errors=True)
names, digest = [], hashlib.sha256()
for f in files:
    name = f.relative_to(ROOT).as_posix()
    (OUT / name).parent.mkdir(parents=True, exist_ok=True)
    data = f.read_bytes()
    if name == "index.html":  # keep a copy on the headset for playing without internet
        data = data.replace(b"</body>", b"<script>navigator.serviceWorker?.register('sw.js')</script>\n</body>")
    (OUT / name).write_bytes(data)
    names.append(name)
    digest.update(data)

(OUT / "sw.js").write_text(f"""const CACHE = 'tdtc-{digest.hexdigest()[:10]}';
const FILES = {['./', *names]};
self.addEventListener('install', (e) => e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES.map((f) => new Request(f, {{ cache: 'reload' }})))).then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil(caches.keys()
  .then((keys) => Promise.all(keys.filter((k) => k.startsWith('tdtc-') && k !== CACHE).map((k) => caches.delete(k))))
  .then(() => self.clients.claim())));
// newest copy from the web first; the saved copy only when offline
self.addEventListener('fetch', (e) => e.respondWith(fetch(e.request, {{ cache: 'no-cache' }})
  .catch(() => caches.match(e.request, {{ ignoreSearch: true }}))));
""", encoding="utf-8")
print(f"Done. Upload everything INSIDE:  {OUT}")

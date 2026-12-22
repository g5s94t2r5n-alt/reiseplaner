/*
 * Service Worker: hält die App offline verfügbar.
 * - App selbst und data/places.json (Restaurants/Stellplätze der Ziele) liegen im Cache.
 * - Kartenkacheln, die man sich angesehen hat, werden gespeichert und ohne Netz wieder gezeigt
 *   (kein Massen-Download, so wie es die Nutzungsregeln der OpenStreetMap-Kacheln verlangen).
 * - Reisen und API-Antworten liegen ohnehin in IndexedDB.
 */
const CACHE = 'norwegen-camper-v2';
const TILES = 'norwegen-camper-tiles-v1';
const MAX_TILES = 4000;
const STATIC = /\/assets\/|\.(png|webmanifest)$/;
const DATA = /\/data\/[^/]+\.json$/;

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((c) => c.addAll(['./', './manifest.webmanifest', './icon-192.png']).then(() => c.add('./data/places.json').catch(() => undefined)))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE && k !== TILES).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

/** Netz zuerst, bei Funkloch aus dem Cache */
function networkFirst(req, cacheKey) {
  return fetch(req)
    .then((res) => {
      if (res.ok) {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put(cacheKey || req, copy));
      }
      return res;
    })
    .catch(() => caches.match(cacheKey || req).then((hit) => hit || Response.error()));
}

let trimming = false;
async function trimTiles() {
  if (trimming) return;
  trimming = true;
  try {
    const c = await caches.open(TILES);
    const keys = await c.keys();
    // die ältesten zuerst raus
    for (let i = 0; i < keys.length - MAX_TILES; i++) await c.delete(keys[i]);
  } finally {
    trimming = false;
  }
}

/** Kacheln: Cache zuerst, sonst laden und merken */
function tile(req) {
  return caches.open(TILES).then((c) =>
    c.match(req).then(
      (hit) =>
        hit ||
        fetch(req).then((res) => {
          if (res.ok) {
            c.put(req, res.clone()).then(trimTiles);
          }
          return res;
        }),
    ),
  );
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  if (url.hostname === 'tile.openstreetmap.org') {
    event.respondWith(tile(req));
    return;
  }
  if (url.origin !== self.location.origin) return;

  if (req.mode === 'navigate') {
    event.respondWith(networkFirst(req, './'));
    return;
  }

  if (DATA.test(url.pathname)) {
    event.respondWith(networkFirst(req));
    return;
  }

  // Dateien mit Hash im Namen und Icons ändern sich nie: Cache zuerst
  if (STATIC.test(url.pathname)) {
    event.respondWith(
      caches.match(req).then(
        (hit) =>
          hit ||
          fetch(req).then((res) => {
            if (res.ok) {
              const copy = res.clone();
              caches.open(CACHE).then((c) => c.put(req, copy));
            }
            return res;
          }),
      ),
    );
  }
});

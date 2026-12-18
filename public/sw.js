/*
 * Service Worker: hält die App selbst offline verfügbar, damit gespeicherte Trips
 * auch ohne Netz geöffnet werden können. Daten (Trips, API-Antworten) liegen ohnehin
 * in IndexedDB. Externe Dienste (Karten, Routing …) werden nicht abgefangen.
 */
const CACHE = 'norwegen-camper-v1';
const STATIC = /\/assets\/|\.(png|webmanifest)$/;

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((c) => c.addAll(['./', './manifest.webmanifest', './icon-192.png']))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin) return;

  // Seite selbst: erst Netz (für Updates), bei Funkloch aus dem Cache
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(CACHE).then((c) => c.put('./', copy));
          }
          return res;
        })
        .catch(() => caches.match('./')),
    );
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
  // alles andere (z. B. Versionsprüfung) normal übers Netz
});

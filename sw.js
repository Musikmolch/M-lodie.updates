/* Mölodie – Service Worker (deine Version + Offline-Ergänzungen)
   Mit Netz: immer die neueste Fassung vom Server. Bei Ausfall oder nach 3 s: gespeicherte Fassung.
   Neu gegenüber vorher: Vorab-Speichern beim Installieren, Start auch ohne Netz bei abweichender Adresse,
   Audio-Teilabrufe (Range) aus dem Speicher. */
const C = 'moelodie-4';
const CORE = ['./', 'index.html', 'manifest.json', 'icon-192.png', 'icon-512.png'];
const LIBS = [
  'https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js',
  'https://cdn.jsdelivr.net/npm/opensheetmusicdisplay@1.8.9/build/opensheetmusicdisplay.min.js'
];
const wait = ms => new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), ms));

self.addEventListener('install', e => {
  self.skipWaiting();
  e.waitUntil(caches.open(C).then(c => Promise.all([
    ...CORE.map(u => fetch(u, { cache: 'reload' }).then(r => r.ok && c.put(u, r)).catch(() => {})),
    ...LIBS.map(u => fetch(u, { mode: 'cors' }).catch(() => fetch(u, { mode: 'no-cors' }))
      .then(r => (r.ok || r.type == 'opaque') && c.put(u, r)).catch(() => {}))
  ])));
});

self.addEventListener('activate', e => e.waitUntil(
  caches.keys().then(k => Promise.all(k.filter(x => x != C).map(x => caches.delete(x)))).then(() => clients.claim())
));

self.addEventListener('fetch', e => {
  const r = e.request;
  if (r.method != 'GET') return;
  e.respondWith(new URL(r.url).origin == location.origin ? same(r, e) : cross(r));
});

// Fremde Dateien (CDN): einmal gespeichert, dann immer aus dem Speicher
async function cross(r) {
  const c = await caches.open(C), hit = await c.match(r.url);
  if (hit) return hit;
  const n = await fetch(r);
  if (n.status == 200 || n.type == 'opaque') c.put(r.url, n.clone());
  return n;
}

// Eigene Dateien: Netz zuerst, nach 3 s oder bei Ausfall die gespeicherte Fassung
async function same(r, e) {
  const c = await caches.open(C), nav = r.mode == 'navigate';
  if (r.headers.has('range')) {                      // Audio-Teilabrufe
    const hit = await c.match(r.url);
    try { return await Promise.race([fetch(r), wait(hit ? 2500 : 30000)]); }
    catch { return hit ? rangeOf(hit, r) : Response.error(); }
  }
  let hit = await c.match(r.url, { ignoreSearch: nav });
  if (!hit && nav) hit = (await c.match(new URL('index.html', self.registration.scope).href)) || (await c.match(self.registration.scope));
  const net = fetch(nav ? r.url : r, nav ? { cache: 'no-cache', credentials: 'same-origin' } : { cache: 'no-cache' })
    .then(n => {
      if (n.status == 200) { const p = c.put(r.url, n.clone()); try { e.waitUntil(p); } catch {} }
      return n;
    });
  net.catch(() => {});
  try { return await Promise.race([net, wait(hit ? 3000 : 60000)]); }
  catch { return hit || Response.error(); }
}

async function rangeOf(hit, r) {
  const m = /bytes=(\d*)-(\d*)/.exec(r.headers.get('range') || ''), buf = await hit.arrayBuffer(), n = buf.byteLength;
  let a = m && m[1] ? +m[1] : 0, b = m && m[2] ? +m[2] : n - 1;
  if (m && !m[1] && m[2]) { a = Math.max(0, n - +m[2]); b = n - 1; }
  b = Math.min(b, n - 1);
  return new Response(buf.slice(a, b + 1), { status: 206, headers: {
    'Content-Type': hit.headers.get('Content-Type') || 'audio/mpeg',
    'Content-Range': `bytes ${a}-${b}/${n}`, 'Content-Length': String(b - a + 1), 'Accept-Ranges': 'bytes' } });
}

// JARVIS — service worker: permite instalar Jarvis como app y muestra un aviso amable si el PC está apagado.
// No guarda conversaciones ni datos: solo la página "sin conexión" y el icono.
const CACHE = "jarvis-v1";
const OFFLINE = "/offline.html";

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll([OFFLINE, "/iconos/jarvis-192.png"])));
  self.skipWaiting();
});

self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener("fetch", (e) => {
  if (e.request.mode !== "navigate") return; // todo lo demás va directo a la red
  e.respondWith((async () => {
    try {
      const r = await fetch(e.request);
      // Túnel caído (PC apagado): Cloudflare/ngrok responden con su propia página de error, sin la marca de Jarvis.
      if (!r.headers.get("x-jarvis") && [404, 502, 503, 504, 530].includes(r.status)) return (await caches.match(OFFLINE)) || r;
      return r;
    } catch {
      return (await caches.match(OFFLINE)) || Response.error();
    }
  })());
});

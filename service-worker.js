const CACHE_NAME = "homeos-v1.0.0";

// App Shell v1.0.0 (ligero: sin precachear fotos/ ni videos/; 100% de rutas verificadas en disco)
const ASSETS_TO_CACHE = [
  "./",
  "./index.html",
  "./hogar.html",
  "./nosotros.html",
  "./ocio.html",
  "./login.html",
  "./register.html",
  "./user.html",
  "./feedback.html",
  "./feedbackcss.css",
  "./kms.html",
  "./kms.css",
  "./regalo.html",
  "./regalocss.css",
  "./3enraya.html",
  "./parchis.html",
  "./cartas.html",
  "./cartas.css",
  "./cartas.js",
  "./manifest.json",
  "./auth.js",
  "./theme.js",
  "./eventos.js",
  "./recados.js",
  "./css/tokens.css",
  "./css/hig.css",
  "./css/hoy.css",
  "./css/hogar.css",
  "./css/nosotros.css",
  "./css/ocio.css",
  "./css/auth.css",
  "./js/nav.js",
  "./js/hoy.js",
  "./js/hogar.js",
  "./js/nosotros.js",
  "./js/ocio.js",
  "./js/palabra-data.js",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
];

// Rutas excluidas de caché en runtime (datos dinámicos y media pesada)
function shouldBypassCache(url, request) {
  if (
    url.hostname.includes("supabase.co") ||
    url.hostname.includes("formspree.io")
  ) {
    return true;
  }

  // No cachear peticiones parciales (streaming de vídeo/audio 206)
  if (request.headers.has("range")) {
    return true;
  }

  // No cachear vídeos ni fotos locales para no saturar cuota de almacenamiento
  const path = url.pathname.toLowerCase();
  if (path.includes("/videos/") || path.includes("/fotos/")) {
    return true;
  }

  return false;
}

// Instalación: pre-cache ligero del App Shell
self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(ASSETS_TO_CACHE))
  );
  self.skipWaiting();
});

// Activación: limpiar cachés antiguas y notificar nueva versión
self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys
          .filter((key) => key !== CACHE_NAME)
          .map((key) => caches.delete(key))
      );

      await self.clients.claim();

      const clients = await self.clients.matchAll({ type: "window" });
      for (const client of clients) {
        client.postMessage({ type: "NEW_VERSION_AVAILABLE" });
      }
    })()
  );
});

// Interceptar peticiones GET
self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.protocol !== "http:" && url.protocol !== "https:") return;

  if (shouldBypassCache(url, request)) {
    event.respondWith(fetch(request));
    return;
  }

  // Navegaciones HTML: Network-First con fallback a caché e index.html
  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request)
        .then((networkResponse) => {
          if (
            networkResponse &&
            networkResponse.status === 200 &&
            networkResponse.type === "basic"
          ) {
            const clone = networkResponse.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, clone));
          }
          return networkResponse;
        })
        .catch(async () => {
          const cached = await caches.match(request);
          return cached || caches.match("./index.html");
        })
    );
    return;
  }

  // Assets estáticos (CSS, JS, iconos): Stale-While-Revalidate
  event.respondWith(
    caches.match(request).then((cachedResponse) => {
      const networkFetch = fetch(request)
        .then((networkResponse) => {
          if (
            networkResponse &&
            networkResponse.status === 200 &&
            (networkResponse.type === "basic" || networkResponse.type === "cors")
          ) {
            const clone = networkResponse.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, clone));
          }
          return networkResponse;
        })
        .catch(() => cachedResponse);

      return cachedResponse || networkFetch;
    })
  );
});

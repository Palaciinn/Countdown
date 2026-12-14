const CACHE_NAME = "homeos-v1.0.3";
const CDN_CACHE_NAME = "homeos-cdn-v1";

// App Shell v1.0.2 (ligero: sin precachear fotos/ ni videos/; 100% de rutas verificadas en disco)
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

// Rutas HTML del App Shell servidas con Stale-While-Revalidate instantáneo
const SHELL_HTML_PATHS = new Set([
  "",
  "index.html",
  "hogar.html",
  "nosotros.html",
  "ocio.html",
  "login.html",
  "register.html",
]);

function isEsmCdn(url) {
  return url.hostname === "esm.sh" || url.hostname.endsWith(".esm.sh");
}

function isShellHtmlRoute(url) {
  if (url.origin !== self.location.origin) return false;
  const parts = url.pathname.split("/").filter(Boolean);
  const last = parts[parts.length - 1] || "";
  if (!last || !last.includes(".")) return true;
  return SHELL_HTML_PATHS.has(last.toLowerCase());
}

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

// Activación: limpiar cachés antiguas (conservando CDN_CACHE_NAME) y notificar nueva versión
self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys
          .filter((key) => key !== CACHE_NAME && key !== CDN_CACHE_NAME)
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

  // 1. Network-Only para APIs dinámicas (Supabase, Formspree) y media local pesada
  if (shouldBypassCache(url, request)) {
    event.respondWith(fetch(request));
    return;
  }

  // 2. Cache-First para esm.sh (@supabase/supabase-js y sub-módulos) -> respuesta < 2ms
  if (isEsmCdn(url)) {
    event.respondWith(
      caches.open(CDN_CACHE_NAME).then((cache) =>
        cache.match(request).then((cached) => {
          if (cached) return cached;
          return fetch(request).then((networkResponse) => {
            if (
              networkResponse &&
              networkResponse.status === 200 &&
              (networkResponse.type === "cors" || networkResponse.type === "basic")
            ) {
              cache.put(request, networkResponse.clone());
            }
            return networkResponse;
          });
        })
      )
    );
    return;
  }

  // 3. Navegaciones HTML: Stale-While-Revalidate para el App Shell (< 10ms)
  if (request.mode === "navigate") {
    if (isShellHtmlRoute(url)) {
      event.respondWith(
        caches.open(CACHE_NAME).then(async (cache) => {
          const cached = await cache.match(request, { ignoreSearch: true });
          const networkUpdate = fetch(request)
            .then((networkResponse) => {
              if (
                networkResponse &&
                networkResponse.status === 200 &&
                networkResponse.type === "basic"
              ) {
                // Guardar bajo la URL limpia sin querystring para futuras coincidencias
                const cleanUrl = url.origin + url.pathname;
                cache.put(cleanUrl, networkResponse.clone());
              }
              return networkResponse;
            })
            .catch(() => null);

          if (cached) {
            event.waitUntil(networkUpdate);
            return cached;
          }

          const fresh = await networkUpdate;
          return fresh || cache.match("./index.html");
        })
      );
      return;
    }

    // Resto de páginas secundarias: Network-First con fallback a caché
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
          const cached = await caches.match(request, { ignoreSearch: true });
          return cached || caches.match("./index.html");
        })
    );
    return;
  }

  // 4. Assets estáticos (CSS, JS, iconos): Stale-While-Revalidate
  event.respondWith(
    caches.open(CACHE_NAME).then(async (cache) => {
      const cached = await cache.match(request);
      const networkFetch = fetch(request)
        .then((networkResponse) => {
          if (
            networkResponse &&
            networkResponse.status === 200 &&
            (networkResponse.type === "basic" || networkResponse.type === "cors")
          ) {
            cache.put(request, networkResponse.clone());
          }
          return networkResponse;
        })
        .catch(() => cached);

      if (cached) {
        event.waitUntil(networkFetch);
        return cached;
      }

      return networkFetch;
    })
  );
});

// ==========================================================================
// Home OS — Navegación Compartida (Tab Bar HIG) + View Transitions + Sheets
// ==========================================================================

/**
 * Detecta la ruta base para compatibilidad entre hosting raíz ("/")
 * y GitHub Pages ("/Countdown/").
 */
export function getAppBasePath() {
  if (location.hostname.endsWith("github.io")) {
    const parts = location.pathname.split("/").filter(Boolean);
    if (parts.length > 0) return `/${parts[0]}/`;
  }
  return "./";
}

/**
 * Resuelve una ruta relativa dentro de la app.
 */
export function resolveAppUrl(path) {
  if (/^https?:\/\//i.test(path)) return path;
  const base = getAppBasePath();
  const clean = path.replace(/^(\.\/|\/)/, "");
  return `${base}${clean}`;
}

/**
 * Definición de las 4 pestañas fijas de Home OS (Apple HIG Tab Bar).
 * Los `href` apuntan siempre a páginas operativas actuales; `routes`
 * agrupa tanto páginas actuales como los futuros hubs de fases siguientes.
 */
export const TABS = [
  {
    id: "hoy",
    label: "Hoy",
    href: "index.html",
    routes: ["", "index.html"],
    icon: `<svg class="hig-tab__icon" viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2.75v2.25M12 19v2.25M4.93 4.93l1.59 1.59M17.48 17.48l1.59 1.59M2.75 12H5M19 12h2.25M4.93 19.07l1.59-1.59M17.48 6.52l1.59-1.59" />
    </svg>`,
  },
  {
    id: "hogar",
    label: "Hogar",
    href: "hogar.html",
    routes: ["hogar.html"],
    icon: `<svg class="hig-tab__icon" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M3.5 10.5 12 3.5l8.5 7" />
      <path d="M5.5 9.5V19a1.5 1.5 0 0 0 1.5 1.5h10a1.5 1.5 0 0 0 1.5-1.5V9.5" />
      <path d="M9.5 20.5v-6a1 1 0 0 1 1-1h3a1 1 0 0 1 1 1v6" />
    </svg>`,
  },
  {
    id: "nosotros",
    label: "Nosotros",
    href: "nosotros.html",
    routes: ["nosotros.html", "kms.html", "regalo.html"],
    icon: `<svg class="hig-tab__icon" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M12 20.25s-7.5-4.65-7.5-10.25a4.5 4.5 0 0 1 7.5-3.35A4.5 4.5 0 0 1 19.5 10c0 5.6-7.5 10.25-7.5 10.25Z" />
    </svg>`,
  },
  {
    id: "ocio",
    label: "Ocio",
    href: "ocio.html",
    routes: ["ocio.html", "3enraya.html", "cartas.html", "parchis.html"],
    icon: `<svg class="hig-tab__icon" viewBox="0 0 24 24" aria-hidden="true">
      <rect x="3" y="7" width="18" height="11" rx="5.5" />
      <path d="M7.5 12.5h3M9 11v3" />
      <circle cx="15.5" cy="11.5" r="0.85" fill="currentColor" stroke="none" />
      <circle cx="17.5" cy="13.5" r="0.85" fill="currentColor" stroke="none" />
    </svg>`,
  },
];

/**
 * Obtiene el nombre del archivo actual (p. ej. "index.html").
 */
function getCurrentFilename() {
  const parts = location.pathname.split("/").filter(Boolean);
  const last = parts[parts.length - 1] || "";
  if (!last || !last.includes(".")) return "index.html";
  return last.toLowerCase();
}

/**
 * Determina qué pestaña está activa según atributo explícito o URL actual.
 */
export function detectActiveTab(explicitId) {
  if (explicitId && TABS.some((t) => t.id === explicitId)) {
    return explicitId;
  }

  const fromBody = document.body?.dataset?.activeTab;
  if (fromBody && TABS.some((t) => t.id === fromBody)) {
    return fromBody;
  }

  const currentFile = getCurrentFilename();
  const match = TABS.find((tab) => tab.routes.includes(currentFile));
  return match ? match.id : "hoy";
}

/**
 * Ejecuta una actualización de DOM envuelta en View Transitions API
 * cuando el navegador la soporta y el usuario no prefiere movimiento reducido.
 */
export function withViewTransition(updateFn) {
  const reducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  if (typeof document.startViewTransition === "function" && !reducedMotion) {
    return document.startViewTransition(() => updateFn());
  }
  updateFn();
  return null;
}

/**
 * Navega a otra página respetando View Transitions API (cross-document en Chromium/Safari
 * vía @view-transition, con fallback suave para navegadores sin soporte).
 */
function scrollPageToTop() {
  const scrollHost = document.querySelector("body.hig-app > main.hig-page");
  if (scrollHost) {
    scrollHost.scrollTo({ top: 0, behavior: "smooth" });
  } else {
    window.scrollTo({ top: 0, behavior: "smooth" });
  }
}

export function navigateTo(href) {
  const targetUrl = resolveAppUrl(href);
  const resolved = new URL(targetUrl, location.href);

  // Si ya estamos en el mismo documento, hacemos scroll suave al principio (comportamiento iOS)
  if (resolved.pathname === location.pathname && resolved.search === location.search) {
    scrollPageToTop();
    return;
  }

  location.href = resolved.href;
}

/**
 * Monta la Tab Bar flotante compartida SIEMPRE como hijo directo de <body>
 * para garantizar position: fixed consistente en iOS PWA.
 */
export function mountTabBar({ activeTab } = {}) {
  const host = document.body;
  if (!host) return null;

  // Evita montajes duplicados
  document.getElementById("hig-tabbar-scrim")?.remove();
  document.getElementById("hig-tabbar")?.remove();

  const currentId = detectActiveTab(activeTab);

  // Cortina inferior degradada fija justo detrás de la Tab Bar (z-index: 490)
  const scrim = document.createElement("div");
  scrim.id = "hig-tabbar-scrim";
  scrim.className = "hig-tabbar-scrim";
  scrim.setAttribute("aria-hidden", "true");
  host.appendChild(scrim);

  const nav = document.createElement("nav");
  nav.id = "hig-tabbar";
  nav.className = "hig-tabbar";
  nav.setAttribute("aria-label", "Navegación principal");

  const inner = document.createElement("div");
  inner.className = "hig-tabbar__inner";

  for (const tab of TABS) {
    const isActive = tab.id === currentId;
    const link = document.createElement("a");
    link.href = resolveAppUrl(tab.href);
    link.className = `hig-tab${isActive ? " hig-tab--active" : ""}`;
    link.dataset.tab = tab.id;
    if (isActive) link.setAttribute("aria-current", "page");

    link.innerHTML = `${tab.icon}<span class="hig-tab__label">${tab.label}</span>`;

    link.addEventListener("click", (e) => {
      // Permite abrir en nueva pestaña con teclas modificadoras
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;

      const resolved = new URL(link.href, location.href);
      if (resolved.pathname === location.pathname && resolved.search === location.search) {
        e.preventDefault();
        scrollPageToTop();
      }
    });

    inner.appendChild(link);
  }

  nav.appendChild(inner);
  host.appendChild(nav);

  // Precarga silenciosa de vistas hermanas cuando el hilo esté libre
  scheduleSiblingPrefetch(currentId);

  return nav;
}

const VIEW_PREFETCH_MAP = {
  hoy: ["index.html", "css/hoy.css", "js/hoy.js"],
  hogar: ["hogar.html", "css/hogar.css", "js/hogar.js"],
  nosotros: ["nosotros.html", "css/nosotros.css", "js/nosotros.js"],
  ocio: ["ocio.html", "css/ocio.css", "js/ocio.js", "js/palabra-data.js"],
};

let prefetchedOnce = false;

/**
 * Precarga silenciosamente las otras 3 pantallas principales (HTML, CSS y JS)
 * usando requestIdleCallback (con fallback para iOS Safari) para calentar caché.
 */
export function scheduleSiblingPrefetch(currentTabId) {
  if (prefetchedOnce) return;
  if (navigator.connection?.saveData) return;
  prefetchedOnce = true;

  const runPrefetch = () => {
    const head = document.head;
    if (!head) return;

    for (const [tabId, files] of Object.entries(VIEW_PREFETCH_MAP)) {
      if (tabId === currentTabId) continue;

      for (const file of files) {
        const url = resolveAppUrl(file);
        if (file.endsWith(".js")) {
          const link = document.createElement("link");
          link.rel = "modulepreload";
          link.href = url;
          head.appendChild(link);
        } else {
          const link = document.createElement("link");
          link.rel = "prefetch";
          link.href = url;
          if (file.endsWith(".css")) link.as = "style";
          else if (file.endsWith(".html")) link.as = "document";
          head.appendChild(link);
        }
      }
    }
  };

  const trigger = () => {
    if (typeof window.requestIdleCallback === "function") {
      window.requestIdleCallback(runPrefetch, { timeout: 1800 });
    } else {
      setTimeout(runPrefetch, 450);
    }
  };

  if (document.readyState === "complete") {
    trigger();
  } else {
    window.addEventListener("load", trigger, { once: true });
  }
}

/**
 * Controlador reutilizable de Bottom Sheet deslizable (Apple HIG).
 * Soporta apertura/cierre, arrastre hacia abajo desde el grabber/cabecera,
 * cierre con Escape y bloqueo de scroll del fondo.
 */
export function createBottomSheet(sheetEl, backdropEl) {
  if (!sheetEl) return null;

  let isOpen = false;
  let dragStartY = null;
  let currentDeltaY = 0;

  const open = () => {
    if (isOpen) return;
    isOpen = true;
    sheetEl.style.transform = "";
    sheetEl.classList.add("is-open");
    sheetEl.setAttribute("aria-hidden", "false");
    backdropEl?.classList.add("is-open");
    document.body.classList.add("hig-sheet-open");
    sheetEl.dispatchEvent(new CustomEvent("sheet:open"));
  };

  const close = () => {
    if (!isOpen) return;
    isOpen = false;
    sheetEl.classList.remove("is-dragging", "is-open");
    sheetEl.style.transform = "";
    sheetEl.setAttribute("aria-hidden", "true");
    backdropEl?.classList.remove("is-open");
    document.body.classList.remove("hig-sheet-open");
    sheetEl.dispatchEvent(new CustomEvent("sheet:close"));
  };

  // Cierre por backdrop y botones [data-sheet-close]
  backdropEl?.addEventListener("click", close);
  sheetEl.querySelectorAll("[data-sheet-close]").forEach((btn) => {
    btn.addEventListener("click", close);
  });

  // Cierre con Escape
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && isOpen) close();
  });

  // Gesto táctil de arrastre hacia abajo SOLO desde el grabber o la cabecera
  // (nunca interfiere con el scroll interno de .hig-sheet__body en formularios altos)
  const grabber = sheetEl.querySelector(".hig-sheet__grabber");
  const header = sheetEl.querySelector(".hig-sheet__header");
  const dragHandles = [grabber, header].filter(Boolean);

  const onTouchStart = (e) => {
    if (!isOpen || !e.touches?.length) return;
    if (e.target.closest("button, a, input, select, textarea")) return;
    dragStartY = e.touches[0].clientY;
    currentDeltaY = 0;
    sheetEl.classList.add("is-dragging");
  };

  const onTouchMove = (e) => {
    if (dragStartY === null || !e.touches?.length) return;
    const delta = e.touches[0].clientY - dragStartY;
    if (delta > 0) {
      currentDeltaY = delta;
      sheetEl.style.transform = `translate3d(0, ${delta}px, 0)`;
    }
  };

  const onTouchEnd = () => {
    if (dragStartY === null) return;
    sheetEl.classList.remove("is-dragging");
    if (currentDeltaY > 90) {
      close();
    } else {
      sheetEl.style.transform = "";
    }
    dragStartY = null;
    currentDeltaY = 0;
  };

  for (const handle of dragHandles) {
    handle.addEventListener("touchstart", onTouchStart, { passive: true });
    handle.addEventListener("touchmove", onTouchMove, { passive: true });
    handle.addEventListener("touchend", onTouchEnd, { passive: true });
  }

  return { open, close, isOpen: () => isOpen };
}

/**
 * Muestra un toast no intrusivo estilo iOS (sustituye alert()).
 */
let toastTimer = null;
export function showToast(message, durationMs = 2600) {
  let toast = document.getElementById("hig-toast");
  if (!toast) {
    toast = document.createElement("div");
    toast.id = "hig-toast";
    toast.className = "hig-toast";
    toast.setAttribute("role", "status");
    toast.setAttribute("aria-live", "polite");
    document.body.appendChild(toast);
  }

  toast.textContent = message;
  requestAnimationFrame(() => toast.classList.add("is-visible"));

  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toast.classList.remove("is-visible");
  }, durationMs);
}

// Auto-montaje cuando el <body> declara data-hig-nav
document.addEventListener("DOMContentLoaded", () => {
  if (document.body?.hasAttribute("data-hig-nav")) {
    mountTabBar();
  }
});

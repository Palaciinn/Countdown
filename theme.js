// ==========================================================================
// Home OS — Sistema de tema global unificado (Light / Dark Apple HIG)
// Compatible tanto con páginas legacy (<script src="theme.js">) como ES Modules.
// ==========================================================================

(function () {
  const THEME_STORAGE_KEY = "countdown-theme";
  const LEGACY_THEME_KEY = "theme";

  // Colores semánticos Apple HIG para la barra de estado PWA (theme-color)
  const THEME_META_COLORS = {
    light: "#F2F2F7",
    dark: "#000000",
  };

  function getThemeMetaElements() {
    return document.querySelectorAll('meta[name="theme-color"]');
  }

  function getStoredTheme() {
    try {
      const saved =
        localStorage.getItem(THEME_STORAGE_KEY) ||
        localStorage.getItem(LEGACY_THEME_KEY);
      if (saved === "light" || saved === "dark") return saved;
    } catch {}
    return null;
  }

  function getSystemTheme() {
    if (
      window.matchMedia &&
      window.matchMedia("(prefers-color-scheme: dark)").matches
    ) {
      return "dark";
    }
    return "light";
  }

  function getCurrentTheme() {
    const attr = document.documentElement.getAttribute("data-theme");
    if (attr === "light" || attr === "dark") return attr;
    return getStoredTheme() || getSystemTheme();
  }

  function syncLegacyToggleUI(theme) {
    const toggleBtn = document.getElementById("theme-toggle");
    const themeIcon = document.getElementById("theme-icon");
    if (!toggleBtn) return;

    const isDark = theme === "dark";
    toggleBtn.setAttribute(
      "aria-label",
      isDark ? "Cambiar a tema claro" : "Cambiar a tema oscuro"
    );

    if (themeIcon) {
      if (themeIcon.classList.contains("material-symbols-outlined")) {
        themeIcon.textContent = isDark ? "light_mode" : "dark_mode";
      } else {
        themeIcon.textContent = isDark ? "🌙" : "☀️";
      }
    }
  }

  function applyTheme(theme, { persist = true } = {}) {
    const resolved = theme === "dark" ? "dark" : "light";
    document.documentElement.setAttribute("data-theme", resolved);

    if (persist) {
      try {
        localStorage.setItem(THEME_STORAGE_KEY, resolved);
        localStorage.setItem(LEGACY_THEME_KEY, resolved);
      } catch (e) {
        console.warn("No se pudo guardar el tema en localStorage:", e);
      }
    }

    const metaColor = THEME_META_COLORS[resolved];
    getThemeMetaElements().forEach((meta) => {
      meta.setAttribute("content", metaColor);
    });

    syncLegacyToggleUI(resolved);

    window.dispatchEvent(
      new CustomEvent("homeos:theme-change", { detail: { theme: resolved } })
    );

    return resolved;
  }

  function toggleTheme() {
    const next = getCurrentTheme() === "dark" ? "light" : "dark";
    return applyTheme(next, { persist: true });
  }

  // Inicialización inmediata (sin parpadeo de color al cargar)
  const stored = getStoredTheme();
  applyTheme(stored || getSystemTheme(), { persist: Boolean(stored) });

  // Seguir cambios del sistema solo si el usuario no eligió un tema manualmente
  if (window.matchMedia) {
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const onSystemChange = (e) => {
      if (!getStoredTheme()) {
        applyTheme(e.matches ? "dark" : "light", { persist: false });
      }
    };
    if (typeof mq.addEventListener === "function") {
      mq.addEventListener("change", onSystemChange);
    }
  }

  // Soporte para botón clásico #theme-toggle si existe en la página
  document.addEventListener("DOMContentLoaded", () => {
    syncLegacyToggleUI(getCurrentTheme());
    const toggleBtn = document.getElementById("theme-toggle");
    if (toggleBtn && !toggleBtn.dataset.themeBound) {
      toggleBtn.dataset.themeBound = "1";
      toggleBtn.addEventListener("click", toggleTheme);
    }
  });

  // API global ligera para ES Modules (p. ej. js/hoy.js)
  window.HomeOSTheme = {
    getTheme: getCurrentTheme,
    applyTheme,
    toggleTheme,
  };
})();

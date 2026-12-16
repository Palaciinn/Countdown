import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { flushSync } from "react-dom";

export type ThemeMode = "light" | "dark";

interface ThemeContextValue {
  theme: ThemeMode;
  setTheme: (next: ThemeMode) => void;
  toggleTheme: () => void;
}

const THEME_STORAGE_KEY = "countdown-theme";
const LEGACY_THEME_KEY = "theme";

const ThemeContext = createContext<ThemeContextValue | null>(null);

export function getThemeBaseColor(theme: ThemeMode): string {
  return theme === "dark" ? "#000000" : "#F2F2F7";
}

function getThemeMeta(): HTMLMetaElement | null {
  return (
    (document.getElementById("theme-color-meta") as HTMLMetaElement | null) ??
    document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')
  );
}

function readInitialTheme(): ThemeMode {
  try {
    const saved =
      localStorage.getItem(THEME_STORAGE_KEY) ||
      localStorage.getItem(LEGACY_THEME_KEY);
    if (saved === "light" || saved === "dark") return saved;
  } catch {}
  if (
    typeof window !== "undefined" &&
    window.matchMedia?.("(prefers-color-scheme: dark)").matches
  ) {
    return "dark";
  }
  return "light";
}

/**
 * Única fuente de verdad del tema y de `<meta name="theme-color">`.
 * Actualiza síncronamente `data-theme`, `.dark`, `color-scheme`, el fondo
 * de `html`/`body`/`#root` y el atributo `content` in-place (sin destruir el nodo DOM).
 */
function applyThemeSync(theme: ThemeMode) {
  const bg = getThemeBaseColor(theme);
  const root = document.documentElement;

  root.setAttribute("data-theme", theme);
  root.classList.toggle("dark", theme === "dark");
  root.style.colorScheme = theme;
  root.style.backgroundColor = bg;

  if (document.body) {
    document.body.style.backgroundColor = bg;
  }

  const appRoot = document.getElementById("root");
  if (appRoot) {
    appRoot.style.backgroundColor = bg;
  }

  const meta = getThemeMeta();
  if (meta) {
    meta.removeAttribute("media");
    meta.setAttribute("content", bg);
  }
}

/**
 * Inserta durante 2 frames una micro-capa fija de 1px en `top: 0` (encima de cualquier Drawer)
 * para obligar al compositor de iOS WebKit a re-muestrear el color superior y repintar la status bar.
 */
function pulseTopCompositorLayer(bg: string): () => void {
  if (typeof document === "undefined" || !document.body) return () => {};
  const probe = document.createElement("div");
  probe.setAttribute("aria-hidden", "true");
  probe.style.cssText =
    `position:fixed;top:0;left:0;right:0;height:1px;z-index:2147483647;` +
    `pointer-events:none;background-color:${bg};transform:translateZ(0);`;
  document.body.appendChild(probe);

  let raf1 = 0;
  let raf2 = 0;
  raf1 = requestAnimationFrame(() => {
    probe.style.opacity = "0.99";
    raf2 = requestAnimationFrame(() => {
      probe.remove();
    });
  });

  return () => {
    cancelAnimationFrame(raf1);
    cancelAnimationFrame(raf2);
    probe.remove();
  };
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setThemeState] = useState<ThemeMode>(readInitialTheme);
  const cleanupProbeRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    applyThemeSync(theme);
  }, [theme]);

  useEffect(() => {
    return () => {
      cleanupProbeRef.current?.();
      cleanupProbeRef.current = null;
    };
  }, []);

  const setTheme = useCallback((next: ThemeMode) => {
    try {
      localStorage.setItem(THEME_STORAGE_KEY, next);
      localStorage.setItem(LEGACY_THEME_KEY, next);
    } catch {}

    const commitUpdate = () => {
      applyThemeSync(next);
      flushSync(() => {
        setThemeState(next);
      });
    };

    // Usa View Transitions API (como v1.0.5) para forzar commit del compositor raíz en iOS WebKit
    const reducedMotion = window.matchMedia?.(
      "(prefers-reduced-motion: reduce)"
    ).matches;
    const docWithVT = document as Document & {
      startViewTransition?: (cb: () => void) => { finished: Promise<void> };
    };

    if (typeof docWithVT.startViewTransition === "function" && !reducedMotion) {
      try {
        docWithVT.startViewTransition(commitUpdate);
      } catch {
        commitUpdate();
      }
    } else {
      commitUpdate();
    }

    // Refuerzo de repintado en el borde superior (y=0) por encima de Drawers abiertos
    cleanupProbeRef.current?.();
    cleanupProbeRef.current = pulseTopCompositorLayer(getThemeBaseColor(next));
  }, []);

  const toggleTheme = useCallback(() => {
    setTheme(theme === "dark" ? "light" : "dark");
  }, [theme, setTheme]);

  return (
    <ThemeContext.Provider value={{ theme, setTheme, toggleTheme }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error("useTheme debe usarse dentro de ThemeProvider");
  return ctx;
}

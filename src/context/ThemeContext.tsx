import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";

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
 * de `html`/`body` y el atributo `content` in-place (sin destruir el nodo DOM).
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

  const meta = getThemeMeta();
  if (meta) {
    meta.removeAttribute("media");
    meta.setAttribute("content", bg);
  }
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setThemeState] = useState<ThemeMode>(readInitialTheme);
  const raf1Ref = useRef<number | null>(null);
  const raf2Ref = useRef<number | null>(null);

  const cancelPendingRepaint = useCallback(() => {
    if (raf1Ref.current !== null) {
      cancelAnimationFrame(raf1Ref.current);
      raf1Ref.current = null;
    }
    if (raf2Ref.current !== null) {
      cancelAnimationFrame(raf2Ref.current);
      raf2Ref.current = null;
    }
  }, []);

  /**
   * Fuerza un repintado ligero en iOS WebKit tras el cambio de tema para que
   * re-muestree `<meta name="theme-color">` al instante incluso con un Drawer abierto.
   */
  const scheduleStatusBarRepaint = useCallback(
    (nextTheme: ThemeMode) => {
      cancelPendingRepaint();
      const targetBg = getThemeBaseColor(nextTheme);
      const nudgeBg = nextTheme === "dark" ? "#010101" : "#F2F2F6";

      // Reflow ligero inmediato tras aplicar clases/estilos nuevos
      void document.documentElement.offsetHeight;

      raf1Ref.current = requestAnimationFrame(() => {
        raf1Ref.current = null;
        const meta = getThemeMeta();
        if (meta) meta.setAttribute("content", nudgeBg);

        raf2Ref.current = requestAnimationFrame(() => {
          raf2Ref.current = null;
          const m = getThemeMeta();
          if (m) m.setAttribute("content", targetBg);
          void document.documentElement.offsetHeight;
        });
      });
    },
    [cancelPendingRepaint]
  );

  useEffect(() => {
    applyThemeSync(theme);
  }, [theme]);

  useEffect(() => {
    return () => cancelPendingRepaint();
  }, [cancelPendingRepaint]);

  const setTheme = useCallback(
    (next: ThemeMode) => {
      // Aplicar síncronamente dentro del gesto táctil del usuario
      applyThemeSync(next);
      scheduleStatusBarRepaint(next);
      setThemeState(next);
      try {
        localStorage.setItem(THEME_STORAGE_KEY, next);
        localStorage.setItem(LEGACY_THEME_KEY, next);
      } catch {}
    },
    [scheduleStatusBarRepaint]
  );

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

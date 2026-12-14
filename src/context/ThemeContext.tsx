import {
  createContext,
  useContext,
  useEffect,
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

/**
 * Sincroniza de forma unificada la única etiqueta `<meta name="theme-color">`,
 * `backgroundColor` en `<html>` y `<body>`, y `colorScheme` en `<html>`
 * para que iOS Safari / PWA funda la barra de estado con el fondo sin franjas blancas.
 */
export function applyStatusBarColor(color: string, scheme: ThemeMode) {
  const root = document.documentElement;
  root.style.backgroundColor = color;
  root.style.colorScheme = scheme;
  if (document.body) {
    document.body.style.backgroundColor = color;
  }

  const metas = Array.from(
    document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')
  );
  if (metas.length === 0) {
    const meta = document.createElement("meta");
    meta.name = "theme-color";
    meta.id = "theme-color-meta";
    meta.content = color;
    document.head.appendChild(meta);
    return;
  }

  // Mantiene una única etiqueta sin atributo `media`
  const [primary, ...duplicates] = metas;
  duplicates.forEach((d) => d.remove());
  primary.removeAttribute("media");
  primary.setAttribute("content", color);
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

function applyThemeToDom(theme: ThemeMode) {
  const root = document.documentElement;
  root.setAttribute("data-theme", theme);
  root.classList.toggle("dark", theme === "dark");
  applyStatusBarColor(getThemeBaseColor(theme), theme);
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setThemeState] = useState<ThemeMode>(readInitialTheme);

  useEffect(() => {
    applyThemeToDom(theme);
  }, [theme]);

  const setTheme = (next: ThemeMode) => {
    setThemeState(next);
    try {
      localStorage.setItem(THEME_STORAGE_KEY, next);
      localStorage.setItem(LEGACY_THEME_KEY, next);
    } catch {}
  };

  const toggleTheme = () => {
    setTheme(theme === "dark" ? "light" : "dark");
  };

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

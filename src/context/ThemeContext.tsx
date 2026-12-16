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

// Contador de overrides activos (p. ej. SorpresaPage / AbrirRegaloPage)
// para evitar que el effect inicial de ThemeProvider pise `#000000` al montar.
let activeStatusBarOverrides = 0;

export function registerStatusBarOverride(): () => void {
  activeStatusBarOverrides += 1;
  return () => {
    activeStatusBarOverrides = Math.max(0, activeStatusBarOverrides - 1);
  };
}

export function getThemeBaseColor(theme: ThemeMode): string {
  return theme === "dark" ? "#000000" : "#F2F2F7";
}

/**
 * Sincroniza de forma agresiva la barra de estado de iOS Safari / PWA:
 * 1. Elimina TODOS los `<meta name="theme-color">` existentes e inserta uno NUEVO
 *    (WebKit suele ignorar mutaciones in-place de `setAttribute("content", ...)`).
 * 2. Aplica `background-color: <color> !important` a `<html>`, `<body>` y `#root`
 *    junto con `color-scheme` para eliminar cualquier franja blanca superior.
 */
export function applyStatusBarColor(color: string, scheme: ThemeMode) {
  const root = document.documentElement;
  root.style.setProperty("background-color", color, "important");
  root.style.colorScheme = scheme;

  if (document.body) {
    document.body.style.setProperty("background-color", color, "important");
  }

  const appRoot = document.getElementById("root");
  if (appRoot) {
    appRoot.style.setProperty("background-color", color, "important");
  }

  // Eliminar todas las etiquetas existentes y crear una nueva para forzar repintado en WebKit
  document
    .querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')
    .forEach((meta) => meta.remove());

  const freshMeta = document.createElement("meta");
  freshMeta.name = "theme-color";
  freshMeta.id = "theme-color-meta";
  freshMeta.content = color;
  document.head.appendChild(freshMeta);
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

  // Solo aplicar color de barra base si ninguna vista inmersiva mantiene un override activo
  if (activeStatusBarOverrides === 0) {
    applyStatusBarColor(getThemeBaseColor(theme), theme);
  }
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

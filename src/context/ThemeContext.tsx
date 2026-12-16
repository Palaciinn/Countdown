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
 * Actualiza in-place el atributo `content` sin eliminar/recrear el nodo DOM
 * para que iOS Safari / PWA sincronice la barra de estado al instante en Claro y Oscuro.
 */
function applyThemeToDom(theme: ThemeMode) {
  const bg = getThemeBaseColor(theme);
  const root = document.documentElement;

  root.setAttribute("data-theme", theme);
  root.classList.toggle("dark", theme === "dark");
  root.style.backgroundColor = bg;
  root.style.colorScheme = theme;

  if (document.body) {
    document.body.style.backgroundColor = bg;
  }

  const meta =
    document.getElementById("theme-color-meta") ??
    document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
  if (meta) {
    meta.removeAttribute("media");
    meta.setAttribute("content", bg);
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

import { useLayoutEffect } from "react";
import {
  applyStatusBarColor,
  getThemeBaseColor,
  registerStatusBarOverride,
  useTheme,
  type ThemeMode,
} from "../context/ThemeContext";

/**
 * Sincroniza la barra de estado de iOS eliminando y recreando `<meta name="theme-color">`,
 * forzando `background-color !important` en `html`, `body` y `#root`, y ajustando `colorScheme`.
 * Restaura automáticamente los valores del tema activo de `ThemeContext` al desmontar.
 */
export function useStatusBarColor(color: string, scheme?: ThemeMode) {
  const { theme } = useTheme();
  const activeScheme: ThemeMode = scheme ?? theme;

  useLayoutEffect(() => {
    const releaseOverride = registerStatusBarOverride();
    applyStatusBarColor(color, activeScheme);

    return () => {
      releaseOverride();
      applyStatusBarColor(getThemeBaseColor(theme), theme);
    };
  }, [color, activeScheme, theme]);
}

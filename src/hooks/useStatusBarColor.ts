import { useLayoutEffect } from "react";
import {
  applyStatusBarColor,
  getThemeBaseColor,
  useTheme,
  type ThemeMode,
} from "../context/ThemeContext";

/**
 * Sincroniza la barra de estado de iOS (`meta[name="theme-color"]`, `backgroundColor`
 * de `html`/`body` y `colorScheme`) mientras la vista está montada, y restaura
 * exactamente el tema activo de `ThemeContext` al desmontar.
 */
export function useStatusBarColor(color: string, scheme?: ThemeMode) {
  const { theme } = useTheme();
  const activeScheme: ThemeMode = scheme ?? theme;

  useLayoutEffect(() => {
    applyStatusBarColor(color, activeScheme);

    return () => {
      applyStatusBarColor(getThemeBaseColor(theme), theme);
    };
  }, [color, activeScheme, theme]);
}

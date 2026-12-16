import { useEffect, useRef } from "react";
import { Outlet, useLocation } from "react-router-dom";
import { TabBar } from "./TabBar";
import { SeasonEffects } from "./SeasonEffects";
import { useRealtimeSync } from "../hooks/useRealtimeSync";
import { useAppSettings } from "../hooks/useAppSettings";

/**
 * App Shell persistente de Acasă OS v2.0.
 * - Ocupa el 100% del viewport físico (`fixed inset-0`).
 * - Solo `<main>` hace scroll interno.
 * - La Tab Bar y su cortina inferior viven FUERA de `<Outlet />`, por lo que
 *   jamás se desmontan, parpadean ni cambian de altura entre pestañas en iOS PWA.
 */
export function Layout() {
  const mainRef = useRef<HTMLElement>(null);
  const { pathname } = useLocation();

  useRealtimeSync();
  const { settings } = useAppSettings();

  // Sincroniza el atributo global `data-season` al instante (también vía Realtime)
  useEffect(() => {
    document.documentElement.setAttribute("data-season", settings.season_theme);
  }, [settings.season_theme]);

  // Al cambiar de pestaña principal, resetea scroll al inicio de la nueva vista
  useEffect(() => {
    mainRef.current?.scrollTo({ top: 0, behavior: "instant" });
  }, [pathname]);

  const handleScrollTop = () => {
    mainRef.current?.scrollTo({ top: 0, behavior: "smooth" });
  };

  return (
    <div className="fixed inset-0 flex flex-col overflow-hidden bg-[var(--hig-bg)]">
      {/* Franja translúcida superior sobre env(safe-area-inset-top) */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 z-30"
        style={{
          height: "var(--safe-top)",
          background: "var(--hig-chrome)",
          backdropFilter: "blur(20px) saturate(180%)",
          WebkitBackdropFilter: "blur(20px) saturate(180%)",
        }}
      />

      {/* Único contenedor scrolleable */}
      <main
        ref={mainRef}
        className="flex-1 overflow-y-auto overflow-x-hidden overscroll-y-contain"
        style={{
          WebkitOverflowScrolling: "touch",
          paddingTop: "calc(16px + env(safe-area-inset-top, 0px))",
          paddingBottom: "calc(124px + env(safe-area-inset-bottom, 0px))",
          paddingLeft: "env(safe-area-inset-left, 0px)",
          paddingRight: "env(safe-area-inset-right, 0px)",
        }}
      >
        <div className="mx-auto flex w-full max-w-[680px] flex-col gap-5 px-4">
          <Outlet />
        </div>
      </main>

      {/* Efectos sutiles de temporada (nieve / corazones, pointer-events-none) */}
      <SeasonEffects
        seasonTheme={settings.season_theme}
        effectsEnabled={settings.effects_enabled}
      />

      {/* Tab Bar persistente fuera de <Outlet /> */}
      <TabBar onScrollTop={handleScrollTop} />
    </div>
  );
}

import { useEffect, useState } from "react";
import { Navigate } from "react-router-dom";
import { Camera, Loader2 } from "lucide-react";
import { useTheme } from "../context/ThemeContext";
import { useAppSettings } from "../hooks/useAppSettings";

function hasExplicitSavedTheme(): boolean {
  try {
    const saved =
      localStorage.getItem("countdown-theme") || localStorage.getItem("theme");
    return saved === "light" || saved === "dark";
  } catch {
    return false;
  }
}

/**
 * Ruta pública del QR impreso en el billete físico (`#/sorpresa`, sin login).
 * - Si `gift_claimed === true`: redirige directamente a la Cartera de Viaje de Rumanía (`#/viajes/rumania-2027`).
 * - Si `gift_claimed === false`: no revela ni desbloquea nada; indica subir una foto del regalo en la Parada 8.
 */
export function SorpresaPage() {
  const { theme } = useTheme();
  const { settings, isFetched, isFetching } = useAppSettings();

  const [systemDark, setSystemDark] = useState<boolean | null>(() => {
    if (typeof window === "undefined" || hasExplicitSavedTheme()) return null;
    return window.matchMedia?.("(prefers-color-scheme: dark)").matches ?? false;
  });

  // En Safari (sin tema guardado en localStorage), seguir cambios del sistema en vivo
  useEffect(() => {
    if (typeof window === "undefined" || hasExplicitSavedTheme()) return;
    const mq = window.matchMedia?.("(prefers-color-scheme: dark)");
    if (!mq) return;

    const syncFromSystem = (dark: boolean) => {
      setSystemDark(dark);
      const nextTheme = dark ? "dark" : "light";
      const bg = dark ? "#000000" : "#F2F2F7";
      document.documentElement.setAttribute("data-theme", nextTheme);
      document.documentElement.classList.toggle("dark", dark);
      document.documentElement.style.colorScheme = nextTheme;
      document.documentElement.style.backgroundColor = bg;
      if (document.body) document.body.style.backgroundColor = bg;
      const meta =
        (document.getElementById("theme-color-meta") as HTMLMetaElement | null) ??
        document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
      if (meta) meta.setAttribute("content", bg);
    };

    syncFromSystem(mq.matches);
    const onChange = (e: MediaQueryListEvent) => syncFromSystem(e.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  const isDark = systemDark !== null ? systemDark : theme === "dark";

  // Si el regalo ya ha sido canjeado, redirigir directamente a la Cartera de Viaje
  if (settings.gift_claimed) {
    return <Navigate to="/viajes/rumania-2027" replace />;
  }

  // Esperar la primera respuesta real de Supabase si venimos desde Safari sin caché previa
  const waitingInitialFetch = !isFetched && isFetching;

  return (
    <div
      className={`fixed inset-0 flex h-[100dvh] w-screen flex-col items-center justify-center overflow-hidden px-6 ${
        isDark ? "bg-black text-white" : "bg-[#F2F2F7] text-[#1D1D1F]"
      }`}
      style={{
        paddingTop: "calc(24px + env(safe-area-inset-top, 0px))",
        paddingBottom: "calc(28px + env(safe-area-inset-bottom, 0px))",
        backgroundImage: isDark
          ? "radial-gradient(circle at 50% 42%, rgba(255, 255, 255, 0.05) 0%, transparent 62%)"
          : "radial-gradient(circle at 50% 42%, rgba(255, 255, 255, 0.92) 0%, rgba(212, 175, 55, 0.06) 44%, rgba(242, 242, 247, 0) 70%)",
      }}
    >
      <div className="flex w-full max-w-[360px] flex-col items-center text-center">
        {waitingInitialFetch ? (
          <Loader2
            className={`h-7 w-7 animate-spin ${
              isDark ? "text-white/70" : "text-[#1D1D1F]/60"
            }`}
          />
        ) : (
          <div className="flex w-full flex-col items-center gap-6">
            <div
              className={`flex h-20 w-20 items-center justify-center rounded-[24px] border backdrop-blur-xl ${
                isDark
                  ? "border-white/10 bg-white/[0.06]"
                  : "border-black/[0.06] bg-white/95 shadow-[0_12px_32px_rgba(0,0,0,0.07)]"
              }`}
            >
              <Camera
                className={`h-9 w-9 stroke-[1.6] ${
                  isDark ? "text-white/95" : "text-[#1D1D1F]"
                }`}
              />
            </div>

            <div className="flex flex-col gap-2">
              <h1
                className={`text-[30px] leading-tight font-semibold tracking-tight ${
                  isDark ? "text-white" : "text-[#1D1D1F]"
                }`}
              >
                Casi listo
              </h1>
              <p
                className={`mx-auto max-w-[300px] text-[15px] leading-relaxed ${
                  isDark ? "text-[#8E8E93]" : "text-[#6E6E73]"
                }`}
              >
                Sube una foto de este regalo en el Regalo 8 de Acasă OS para desbloquearlo.
              </p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

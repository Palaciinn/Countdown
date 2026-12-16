import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Check, Gift } from "lucide-react";
import { toast } from "sonner";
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
 * Ruta pública del QR (`#/sorpresa`, sin login).
 * Se sincroniza automáticamente con el modo Claro/Oscuro del iPhone en Safari
 * cuando no hay preferencia manual guardada, compartiendo el lenguaje visual
 * minimalista de `#/abrir-regalo`.
 */
export function SorpresaPage() {
  const { theme } = useTheme();
  const { settings, updateSettings, isUpdating } = useAppSettings();
  const [justUnlocked, setJustUnlocked] = useState(false);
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
  const isUnlocked = settings.gift_unlocked || justUnlocked;

  const handleUnlock = async () => {
    try {
      await updateSettings({ gift_unlocked: true });
      setJustUnlocked(true);
      try {
        navigator.vibrate?.([20, 30, 40]);
      } catch {}
    } catch {
      toast.error("No se pudo desbloquear ahora. Inténtalo de nuevo.");
    }
  };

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
        {!isUnlocked ? (
          <div className="flex w-full flex-col items-center gap-7">
            {/* Icono de regalo en cristal blanco (Claro) o cristal oscuro translúcido (Oscuro) */}
            <div
              className={`flex h-20 w-20 items-center justify-center rounded-[24px] border backdrop-blur-xl ${
                isDark
                  ? "border-white/10 bg-white/[0.06]"
                  : "border-black/[0.06] bg-white/95 shadow-[0_12px_32px_rgba(0,0,0,0.07)]"
              }`}
            >
              <Gift
                className={`h-9 w-9 stroke-[1.6] ${
                  isDark ? "text-white/95" : "text-[#1D1D1F]"
                }`}
              />
            </div>

            <div className="flex flex-col gap-2">
              <h1
                className={`text-[32px] leading-tight font-semibold tracking-tight ${
                  isDark ? "text-white" : "text-[#1D1D1F]"
                }`}
              >
                Para Lily
              </h1>
              <p
                className={`text-[15px] leading-relaxed ${
                  isDark ? "text-[#8E8E93]" : "text-[#6E6E73]"
                }`}
              >
                Toca abajo para activar tu sorpresa en Home OS.
              </p>
            </div>

            <button
              type="button"
              disabled={isUpdating}
              onClick={handleUnlock}
              className={`mt-2 min-h-[54px] w-full rounded-2xl px-5 text-[16px] font-semibold transition active:scale-[0.98] disabled:opacity-55 ${
                isDark
                  ? "bg-white text-black"
                  : "bg-[#1D1D1F] text-white shadow-[0_8px_24px_rgba(0,0,0,0.12)]"
              }`}
            >
              {isUpdating ? "Desbloqueando…" : "Desbloquear regalo en Home OS"}
            </button>
          </div>
        ) : (
          <div className="animate-gift-reveal flex w-full flex-col items-center gap-6">
            {/* Check minimalista Apple */}
            <div
              className={`flex h-20 w-20 items-center justify-center rounded-full border backdrop-blur-xl ${
                isDark
                  ? "border-white/12 bg-white/[0.07]"
                  : "border-black/[0.06] bg-white shadow-[0_12px_32px_rgba(0,0,0,0.07)]"
              }`}
            >
              <Check
                className={`h-9 w-9 stroke-[2.2] ${
                  isDark ? "text-white" : "text-[#1D1D1F]"
                }`}
              />
            </div>

            <div className="flex flex-col gap-2">
              <h1
                className={`text-[28px] leading-tight font-semibold tracking-tight ${
                  isDark ? "text-white" : "text-[#1D1D1F]"
                }`}
              >
                Regalo desbloqueado
              </h1>
              <p
                className={`mx-auto max-w-[280px] text-[15px] leading-relaxed ${
                  isDark ? "text-[#8E8E93]" : "text-[#6E6E73]"
                }`}
              >
                Abre Home OS en tu pantalla de inicio para descubrirlo.
              </p>
            </div>

            <Link
              to="/"
              className={`mt-4 inline-flex min-h-[44px] items-center justify-center px-4 text-[14px] font-medium transition ${
                isDark
                  ? "text-[#8E8E93] active:text-white"
                  : "text-[#6E6E73] active:text-[#1D1D1F]"
              }`}
            >
              ¿Ya estás en Home OS? Ir a Hoy
            </Link>
          </div>
        )}
      </div>
    </div>
  );
}

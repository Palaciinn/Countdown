import { useEffect } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import { Moon, PlusSquare, Share, Smartphone, Sun } from "lucide-react";
import { useTheme } from "../context/ThemeContext";
import { assetUrl } from "../lib/supabase";

function hasExplicitSavedTheme(): boolean {
  try {
    const saved =
      localStorage.getItem("countdown-theme") || localStorage.getItem("theme");
    return saved === "light" || saved === "dark";
  } catch {
    return false;
  }
}

function isRunningStandalone(): boolean {
  if (typeof window === "undefined") return false;
  const nav = window.navigator as Navigator & { standalone?: boolean };
  return (
    Boolean(window.matchMedia?.("(display-mode: standalone)").matches) ||
    nav.standalone === true
  );
}

/**
 * Ruta pública de bienvenida e instalación PWA (`#/instalar`, fuera de `Layout`).
 * - Si ya se abre como app instalada (`standalone`), redirige automáticamente a `/`.
 * - Por defecto arranca en Modo Claro si no había preferencia guardada, con selector
 *   persistente Claro/Oscuro conectado a `useTheme()`.
 * - Guía adaptada automáticamente a Chrome iOS o Safari iOS, 100 % libre de spoilers.
 */
export function InstalarPage() {
  const navigate = useNavigate();
  const { theme, setTheme } = useTheme();
  const standalone = isRunningStandalone();
  const isChromeIOS =
    typeof navigator !== "undefined" && /CriOS/i.test(navigator.userAgent);

  useEffect(() => {
    if (standalone) {
      navigate("/", { replace: true });
    }
  }, [standalone, navigate]);

  // Claro por defecto si es la primera visita sin tema guardado en localStorage
  useEffect(() => {
    if (standalone) return;
    if (!hasExplicitSavedTheme() && theme !== "light") {
      const id = window.requestAnimationFrame(() => {
        setTheme("light");
      });
      return () => window.cancelAnimationFrame(id);
    }
  }, [standalone, theme, setTheme]);

  if (standalone) {
    return <Navigate to="/" replace />;
  }

  const isDark = theme === "dark";

  return (
    <div
      className="min-h-[100dvh] w-full overflow-x-hidden bg-[#F2F2F7] px-5 pt-8 pb-8 text-[#1D1D1F] dark:bg-black dark:text-white"
      style={{
        paddingTop: "calc(32px + env(safe-area-inset-top, 0px))",
        paddingBottom: "calc(32px + env(safe-area-inset-bottom, 0px))",
        backgroundImage: isDark
          ? "radial-gradient(circle at 50% 18%, rgba(255, 255, 255, 0.06) 0%, transparent 56%)"
          : "radial-gradient(circle at 50% 18%, rgba(255, 255, 255, 0.96) 0%, rgba(0, 122, 255, 0.05) 45%, rgba(242, 242, 247, 0) 72%)",
      }}
    >
      <div className="mx-auto flex min-h-[calc(100dvh-64px)] w-full max-w-[390px] flex-col">
        {/* Selector compacto estilo iOS Claro / Oscuro */}
        <div className="mb-6 flex w-full justify-end">
          <div
            role="group"
            aria-label="Apariencia"
            className="inline-flex items-center gap-0.5 rounded-full border border-black/[0.06] bg-black/[0.05] p-[3px] dark:border-white/10 dark:bg-white/[0.08]"
          >
            <button
              type="button"
              onClick={() => setTheme("light")}
              aria-pressed={!isDark}
              className={`inline-flex min-h-[32px] items-center gap-1.5 rounded-full px-3 text-[12px] font-semibold transition ${
                !isDark
                  ? "bg-white text-[#1D1D1F] shadow-xs"
                  : "text-[#8E8E93] active:opacity-70"
              }`}
            >
              <Sun className="h-3.5 w-3.5" />
              <span>Claro</span>
            </button>

            <button
              type="button"
              onClick={() => setTheme("dark")}
              aria-pressed={isDark}
              className={`inline-flex min-h-[32px] items-center gap-1.5 rounded-full px-3 text-[12px] font-semibold transition ${
                isDark
                  ? "bg-[#2C2C2E] text-white shadow-xs"
                  : "text-[#6E6E73] active:opacity-70"
              }`}
            >
              <Moon className="h-3.5 w-3.5" />
              <span>Oscuro</span>
            </button>
          </div>
        </div>

        {/* Contenido principal centrado con respiro superior */}
        <div className="my-auto flex w-full flex-col items-center gap-6 pb-4">
          {/* Cabecera limpia con icono real de Acasă OS */}
          <div className="flex flex-col items-center gap-4 text-center">
            <img
              src={assetUrl("icons/icon-192.png")}
              alt="Acasă OS"
              className="h-20 w-20 rounded-[22px] border border-black/[0.06] object-cover shadow-[0_14px_34px_rgba(0,0,0,0.10)] dark:border-white/12 dark:shadow-[0_14px_34px_rgba(0,0,0,0.55)]"
            />

            <div className="flex flex-col gap-2">
              <h1 className="text-[26px] leading-tight font-bold tracking-tight text-[#1D1D1F] dark:text-white">
                <span className="block">¡Buenos días!</span>
                <span className="block">Tu sorpresa te espera dentro</span>
              </h1>
              <p className="mx-auto max-w-[300px] text-[15px] leading-relaxed text-[#6E6E73] dark:text-[#8E8E93]">
                Para empezar, abre Acasă OS como app en tu iPhone.
              </p>
            </div>
          </div>

          {/* Tarjeta de pasos adaptada automáticamente a Chrome iOS o Safari iOS */}
          <section
            aria-label="Pasos para añadir Acasă OS a la pantalla de inicio"
            className="w-full overflow-hidden rounded-3xl border border-black/[0.06] bg-white shadow-[0_8px_28px_rgba(0,0,0,0.05)] dark:border-white/10 dark:bg-[#1C1C1E] dark:shadow-none"
          >
            <div className="flex items-center justify-between border-b border-black/[0.06] px-4 py-3 dark:border-white/[0.08]">
              <span className="text-[12px] font-semibold tracking-wider text-[#6E6E73] uppercase dark:text-[#8E8E93]">
                Cómo abrirla en tu iPhone
              </span>
              <span className="rounded-full bg-[#F2F2F7] px-2.5 py-0.5 text-[11px] font-semibold text-[#1D1D1F] dark:bg-white/[0.08] dark:text-white/85">
                {isChromeIOS ? "Chrome iOS" : "Safari iOS"}
              </span>
            </div>

            <ol className="divide-y divide-black/[0.06] dark:divide-white/[0.08]">
              {/* Paso 1 */}
              <li className="flex items-start gap-3.5 p-4">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#007AFF]/14 text-[#007AFF] dark:bg-[#0A84FF]/20 dark:text-[#0A84FF]">
                  <Share className="h-4.5 w-4.5" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-[11px] font-bold tracking-wider text-[#6E6E73] uppercase dark:text-[#8E8E93]">
                    Paso 1
                  </p>
                  <p className="mt-0.5 text-[14px] leading-snug text-[#1D1D1F] dark:text-white/95">
                    {isChromeIOS ? (
                      <>
                        Pulsa el botón{" "}
                        <strong className="font-semibold">Compartir</strong>{" "}
                        <strong className="font-semibold">
                          arriba a la izquierda
                        </strong>{" "}
                        junto a la barra de direcciones.
                      </>
                    ) : (
                      <>
                        Pulsa el botón{" "}
                        <strong className="font-semibold">Compartir</strong>{" "}
                        <strong className="font-semibold">
                          abajo en el centro
                        </strong>{" "}
                        de la pantalla.
                      </>
                    )}
                  </p>
                </div>
              </li>

              {/* Paso 2 */}
              <li className="flex items-start gap-3.5 p-4">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#007AFF]/14 text-[#007AFF] dark:bg-[#0A84FF]/20 dark:text-[#0A84FF]">
                  <PlusSquare className="h-4.5 w-4.5" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-[11px] font-bold tracking-wider text-[#6E6E73] uppercase dark:text-[#8E8E93]">
                    Paso 2
                  </p>
                  <p className="mt-0.5 text-[14px] leading-snug text-[#1D1D1F] dark:text-white/95">
                    Desliza hacia abajo y toca{" "}
                    <strong className="font-semibold">
                      Añadir a pantalla de inicio
                    </strong>
                    .
                  </p>
                </div>
              </li>

              {/* Paso 3 */}
              <li className="flex items-start gap-3.5 p-4">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#34C759]/15 text-[#248A3D] dark:bg-[#30D158]/20 dark:text-[#30D158]">
                  <Smartphone className="h-4.5 w-4.5" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-[11px] font-bold tracking-wider text-[#6E6E73] uppercase dark:text-[#8E8E93]">
                    Paso 3
                  </p>
                  <p className="mt-0.5 text-[14px] leading-snug text-[#1D1D1F] dark:text-white/95">
                    Pulsa <strong className="font-semibold">Añadir</strong>{" "}
                    arriba a la derecha y abre{" "}
                    <strong className="font-semibold">Acasă OS</strong> desde tu
                    pantalla de inicio.
                  </p>
                </div>
              </li>
            </ol>
          </section>
        </div>
      </div>
    </div>
  );
}

import { useEffect, useState } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import { PlusSquare, Share, Smartphone } from "lucide-react";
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
 * - En Safari o Chrome de iOS, guía paso a paso para abrir Acasă OS desde la pantalla de inicio.
 * - 100 % libre de spoilers y adaptable automáticamente a Claro/Oscuro del sistema.
 */
export function InstalarPage() {
  const navigate = useNavigate();
  const { theme } = useTheme();
  const standalone = isRunningStandalone();
  const isChromeIOS =
    typeof navigator !== "undefined" && /CriOS/i.test(navigator.userAgent);

  const [systemDark, setSystemDark] = useState<boolean | null>(() => {
    if (typeof window === "undefined" || hasExplicitSavedTheme()) return null;
    return window.matchMedia?.("(prefers-color-scheme: dark)").matches ?? false;
  });

  useEffect(() => {
    if (standalone) {
      navigate("/", { replace: true });
    }
  }, [standalone, navigate]);

  // En Safari/Chrome sin tema manual guardado, seguir `prefers-color-scheme` en vivo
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

  if (standalone) {
    return <Navigate to="/" replace />;
  }

  const isDark = systemDark !== null ? systemDark : theme === "dark";

  return (
    <div
      className={`fixed inset-0 flex h-[100dvh] w-screen flex-col overflow-x-hidden overflow-y-auto px-5 ${
        isDark ? "bg-black text-white" : "bg-[#F2F2F7] text-[#1D1D1F]"
      }`}
      style={{
        WebkitOverflowScrolling: "touch",
        paddingTop: "calc(24px + env(safe-area-inset-top, 0px))",
        paddingBottom: "calc(28px + env(safe-area-inset-bottom, 0px))",
        backgroundImage: isDark
          ? "radial-gradient(circle at 50% 18%, rgba(255, 255, 255, 0.06) 0%, transparent 56%)"
          : "radial-gradient(circle at 50% 18%, rgba(255, 255, 255, 0.96) 0%, rgba(0, 122, 255, 0.05) 45%, rgba(242, 242, 247, 0) 72%)",
      }}
    >
      <div className="mx-auto my-auto flex w-full max-w-[390px] flex-col items-center gap-6 py-4">
        {/* Cabecera limpia con icono real de Acasă OS */}
        <div className="flex flex-col items-center gap-3.5 text-center">
          <img
            src={assetUrl("icons/icon-192.png")}
            alt="Acasă OS"
            className={`h-20 w-20 rounded-[22px] border object-cover ${
              isDark
                ? "border-white/12 shadow-[0_14px_34px_rgba(0,0,0,0.55)]"
                : "border-black/[0.06] shadow-[0_14px_34px_rgba(0,0,0,0.10)]"
            }`}
          />

          <div className="flex flex-col gap-1.5">
            <h1
              className={`text-[26px] leading-tight font-bold tracking-tight ${
                isDark ? "text-white" : "text-[#1D1D1F]"
              }`}
            >
              ¡Buenos días! Tu sorpresa te espera dentro
            </h1>
            <p
              className={`mx-auto max-w-[300px] text-[15px] leading-relaxed ${
                isDark ? "text-[#8E8E93]" : "text-[#6E6E73]"
              }`}
            >
              Para empezar, abre Acasă OS como app en tu iPhone.
            </p>
          </div>
        </div>

        {/* Tarjeta de pasos adaptada automáticamente a Chrome iOS o Safari iOS */}
        <section
          aria-label="Pasos para añadir Acasă OS a la pantalla de inicio"
          className={`w-full overflow-hidden rounded-3xl border ${
            isDark
              ? "border-white/10 bg-[#1C1C1E]"
              : "border-black/[0.06] bg-white shadow-[0_8px_28px_rgba(0,0,0,0.05)]"
          }`}
        >
          <div
            className={`flex items-center justify-between border-b px-4 py-3 ${
              isDark ? "border-white/[0.08]" : "border-black/[0.06]"
            }`}
          >
            <span
              className={`text-[12px] font-semibold tracking-wider uppercase ${
                isDark ? "text-[#8E8E93]" : "text-[#6E6E73]"
              }`}
            >
              Cómo abrirla en tu iPhone
            </span>
            <span
              className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                isDark
                  ? "bg-white/[0.08] text-white/85"
                  : "bg-[#F2F2F7] text-[#1D1D1F]"
              }`}
            >
              {isChromeIOS ? "Chrome iOS" : "Safari iOS"}
            </span>
          </div>

          <ol
            className={`divide-y ${
              isDark ? "divide-white/[0.08]" : "divide-black/[0.06]"
            }`}
          >
            {/* Paso 1 */}
            <li className="flex items-start gap-3.5 p-4">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#007AFF]/14 text-[#007AFF] dark:bg-[#0A84FF]/20 dark:text-[#0A84FF]">
                <Share className="h-4.5 w-4.5" />
              </span>
              <div className="min-w-0 flex-1">
                <p
                  className={`text-[11px] font-bold tracking-wider uppercase ${
                    isDark ? "text-[#8E8E93]" : "text-[#6E6E73]"
                  }`}
                >
                  Paso 1
                </p>
                <p
                  className={`mt-0.5 text-[14px] leading-snug ${
                    isDark ? "text-white/95" : "text-[#1D1D1F]"
                  }`}
                >
                  {isChromeIOS ? (
                    <>
                      Pulsa el botón{" "}
                      <strong className="font-semibold">Compartir</strong>{" "}
                      <strong className="font-semibold">
                        arriba a la derecha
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
                <p
                  className={`text-[11px] font-bold tracking-wider uppercase ${
                    isDark ? "text-[#8E8E93]" : "text-[#6E6E73]"
                  }`}
                >
                  Paso 2
                </p>
                <p
                  className={`mt-0.5 text-[14px] leading-snug ${
                    isDark ? "text-white/95" : "text-[#1D1D1F]"
                  }`}
                >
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
                <p
                  className={`text-[11px] font-bold tracking-wider uppercase ${
                    isDark ? "text-[#8E8E93]" : "text-[#6E6E73]"
                  }`}
                >
                  Paso 3
                </p>
                <p
                  className={`mt-0.5 text-[14px] leading-snug ${
                    isDark ? "text-white/95" : "text-[#1D1D1F]"
                  }`}
                >
                  Pulsa <strong className="font-semibold">Añadir</strong> arriba
                  a la derecha y abre{" "}
                  <strong className="font-semibold">Acasă OS</strong> desde tu
                  pantalla de inicio.
                </p>
              </div>
            </li>
          </ol>
        </section>

        {/* Aviso discreto por si ya tiene instalada Acasă OS (sin botón de abrir en navegador) */}
        <div
          className={`w-full rounded-2xl border px-4 py-3 text-center ${
            isDark
              ? "border-white/[0.08] bg-white/[0.04]"
              : "border-black/[0.06] bg-white/75"
          }`}
        >
          <p
            className={`m-0 text-[13px] leading-relaxed ${
              isDark ? "text-[#8E8E93]" : "text-[#6E6E73]"
            }`}
          >
            ¿Ya tienes el icono de{" "}
            <strong
              className={`font-semibold ${
                isDark ? "text-white/90" : "text-[#1D1D1F]"
              }`}
            >
              Acasă OS
            </strong>{" "}
            en tu pantalla de inicio? Cierra esta ventana y ábrela directamente
            desde ahí.
          </p>
        </div>
      </div>
    </div>
  );
}

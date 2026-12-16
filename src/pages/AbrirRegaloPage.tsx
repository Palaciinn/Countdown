import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import { useNavigate } from "react-router-dom";
import { Gift, Heart, Plane, X } from "lucide-react";
import { toast } from "sonner";
import { useTheme } from "../context/ThemeContext";
import { useAppSettings } from "../hooks/useAppSettings";

const HOLD_DURATION_MS = 2000;
const RING_RADIUS = 74;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

// 22 partículas sutiles animadas (calibradas tanto para fondo claro #F2F2F7 como oscuro #000000)
const AMBIENT_PARTICLES = Array.from({ length: 22 }, (_, i) => ({
  id: i,
  leftPct: ((i * 37 + 6) % 92) + 4,
  size: 2.5 + (i % 3) * 1.25,
  durSec: 13.5 + (i % 6) * 2.1,
  delaySec: -((i * 2.1) % 18),
  driftPx: (i % 2 === 0 ? 1 : -1) * (8 + (i % 4) * 5),
  darkOpacity: 0.14 + (i % 4) * 0.055,
  lightOpacity: 0.24 + (i % 4) * 0.06,
  tone: (i % 3 === 0 ? "gold" : i % 3 === 1 ? "silver" : "rose") as
    | "gold"
    | "silver"
    | "rose",
}));

function runViewTransitionNav(action: () => void) {
  const reducedMotion = window.matchMedia?.(
    "(prefers-reduced-motion: reduce)"
  ).matches;
  const docWithVT = document as Document & {
    startViewTransition?: (cb: () => void) => unknown;
  };
  if (typeof docWithVT.startViewTransition === "function" && !reducedMotion) {
    try {
      docWithVT.startViewTransition(action);
      return;
    } catch {}
  }
  action();
}

/**
 * Destellos limpios en <canvas> calibrados para Modo Claro y Modo Oscuro.
 */
function RevealSparkles({ active, isDark }: { active: boolean; isDark: boolean }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    if (!active) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = window.innerWidth * dpr;
    canvas.height = window.innerHeight * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const w = window.innerWidth;
    const h = window.innerHeight;
    const colors = isDark
      ? [
          "rgba(255, 255, 255, 0.95)",
          "rgba(229, 231, 235, 0.85)",
          "rgba(245, 208, 97, 0.85)",
          "rgba(255, 255, 255, 0.65)",
        ]
      : [
          "rgba(202, 161, 82, 0.85)",
          "rgba(154, 154, 162, 0.75)",
          "rgba(216, 143, 160, 0.72)",
          "rgba(29, 29, 31, 0.55)",
        ];

    const sparks = Array.from({ length: 58 }, (_, idx) => {
      const angle = (Math.PI * 2 * idx) / 58 + (Math.random() - 0.5) * 0.35;
      const speed = 2.8 + Math.random() * 6.4;
      return {
        x: w / 2,
        y: h * 0.46,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 2.2,
        r: 1.6 + Math.random() * 2.4,
        color: colors[idx % colors.length],
      };
    });

    let rafId = 0;
    const start = performance.now();

    const frame = (now: number) => {
      const elapsed = now - start;
      const life = Math.max(0, 1 - elapsed / 2400);
      ctx.clearRect(0, 0, w, h);

      if (life > 0.01) {
        for (const s of sparks) {
          s.x += s.vx;
          s.y += s.vy;
          s.vx *= 0.975;
          s.vy = s.vy * 0.975 + 0.08;
          ctx.save();
          ctx.globalAlpha = life;
          ctx.fillStyle = s.color;
          ctx.beginPath();
          ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
        rafId = requestAnimationFrame(frame);
      }
    };

    rafId = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(rafId);
  }, [active, isDark]);

  if (!active) return null;

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-30 h-full w-full"
    />
  );
}

/**
 * Unboxing interactivo dentro de la PWA (`#/abrir-regalo`).
 * Respeta estrictamente `useTheme()` sin tocar `<meta name="theme-color">`
 * (gestionado únicamente por `ThemeContext`).
 */
export function AbrirRegaloPage() {
  const navigate = useNavigate();
  const { theme } = useTheme();
  const { updateSettings, isUpdating } = useAppSettings();

  const isDark = theme === "dark";

  const [revealed, setRevealed] = useState(false);
  const [holdProgress, setHoldProgress] = useState(0);
  const [isHolding, setIsHolding] = useState(false);

  const rafRef = useRef<number | null>(null);
  const lastFrameRef = useRef<number>(0);
  const progressRef = useRef<number>(0);
  const holdingRef = useRef<boolean>(false);
  const vibStepRef = useRef<number>(0);

  const stopAnim = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => stopAnim();
  }, [stopAnim]);

  const completeReveal = useCallback(() => {
    holdingRef.current = false;
    setIsHolding(false);
    stopAnim();
    try {
      navigator.vibrate?.([35, 30, 75]);
    } catch {}
    setRevealed(true);
  }, [stopAnim]);

  const tickRing = useCallback(
    (now: number) => {
      const dt = Math.min(64, now - (lastFrameRef.current || now));
      lastFrameRef.current = now;

      if (holdingRef.current) {
        const next = Math.min(1, progressRef.current + dt / HOLD_DURATION_MS);
        progressRef.current = next;
        setHoldProgress(next);

        const step = Math.floor(next * 4);
        if (step > vibStepRef.current && step < 4) {
          vibStepRef.current = step;
          try {
            navigator.vibrate?.(12);
          } catch {}
        }

        if (next >= 1) {
          completeReveal();
          return;
        }
        rafRef.current = requestAnimationFrame(tickRing);
      } else {
        const next = Math.max(0, progressRef.current - dt / 420);
        progressRef.current = next;
        setHoldProgress(next);
        if (next > 0) {
          rafRef.current = requestAnimationFrame(tickRing);
        } else {
          vibStepRef.current = 0;
          stopAnim();
        }
      }
    },
    [completeReveal, stopAnim]
  );

  const handlePointerDown = () => {
    if (revealed) return;
    holdingRef.current = true;
    setIsHolding(true);
    lastFrameRef.current = performance.now();
    try {
      navigator.vibrate?.(10);
    } catch {}
    stopAnim();
    rafRef.current = requestAnimationFrame(tickRing);
  };

  const handlePointerRelease = () => {
    if (!holdingRef.current) return;
    holdingRef.current = false;
    setIsHolding(false);
    lastFrameRef.current = performance.now();
    stopAnim();
    rafRef.current = requestAnimationFrame(tickRing);
  };

  const handleSaveToWallet = async () => {
    try {
      await updateSettings({
        gift_claimed: true,
        gift_claimed_at: new Date().toISOString(),
        trip_widget_visible: true,
      });
      toast.success("Guardado en tu Cartera de Viaje");
      runViewTransitionNav(() => navigate("/viaje", { replace: true }));
    } catch {
      toast.error("No se pudo guardar ahora, inténtalo de nuevo");
    }
  };

  const ringOffset = RING_CIRCUMFERENCE * (1 - holdProgress);

  return (
    <div
      className={`fixed inset-0 z-[950] flex h-[100dvh] w-screen flex-col overflow-hidden ${
        isDark ? "bg-black text-white" : "bg-[#F2F2F7] text-[#1D1D1F]"
      }`}
      style={{
        paddingTop: "calc(16px + env(safe-area-inset-top, 0px))",
        paddingBottom: "calc(28px + env(safe-area-inset-bottom, 0px))",
        backgroundImage: isDark
          ? "none"
          : "radial-gradient(circle at 50% 42%, rgba(255, 255, 255, 0.94) 0%, rgba(212, 175, 55, 0.07) 42%, rgba(242, 242, 247, 0) 70%)",
      }}
    >
      {/* Partículas ambientales sutiles en movimiento continuo (GPU translate3d) */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 overflow-hidden"
      >
        {AMBIENT_PARTICLES.map((p) => {
          const style = {
            left: `${p.leftPct}%`,
            width: `${p.size}px`,
            height: `${p.size}px`,
            "--gp-dur": `${p.durSec}s`,
            "--gp-delay": `${p.delaySec}s`,
            "--gp-drift": `${p.driftPx}px`,
            "--gp-opacity": isDark ? p.darkOpacity : p.lightOpacity,
          } as CSSProperties;

          const particleColorClass = isDark
            ? "bg-white shadow-[0_0_8px_rgba(255,255,255,0.5)]"
            : p.tone === "gold"
            ? "bg-[#C9A45C] shadow-[0_0_6px_rgba(201,164,92,0.35)]"
            : p.tone === "rose"
            ? "bg-[#D88FA0] shadow-[0_0_6px_rgba(216,143,160,0.30)]"
            : "bg-[#9A9AA0]";

          return (
            <span
              key={p.id}
              style={style}
              className={`gift-particle ${particleColorClass}`}
            />
          );
        })}
      </div>

      {/* Destellos al revelar */}
      <RevealSparkles active={revealed} isDark={isDark} />

      {/* Botón cerrar discreto en esquina superior derecha */}
      <div className="relative z-20 flex justify-end px-4">
        <button
          type="button"
          onClick={() =>
            runViewTransitionNav(() => navigate("/", { replace: true }))
          }
          aria-label="Cerrar"
          className={`flex h-10 w-10 items-center justify-center rounded-full transition active:scale-95 ${
            isDark
              ? "bg-white/10 text-white"
              : "bg-black/[0.06] text-[#1D1D1F]"
          }`}
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <div className="relative z-10 mx-auto flex w-full max-w-[400px] flex-1 flex-col items-center justify-center px-6">
        {/* ================================================================
            VISTA 1: Mantener pulsado (Claro Apple Card / Oscuro OLED)
            ================================================================ */}
        {!revealed ? (
          <div className="flex flex-col items-center gap-12 text-center">
            <h1
              className={`text-[28px] font-semibold tracking-tight ${
                isDark ? "text-white/95" : "text-[#1D1D1F]"
              }`}
            >
              Para Lily
            </h1>

            {/* Círculo puro sin recuadros ni overflow-hidden recortado */}
            <div className="relative flex items-center justify-center">
              {/* Halo ambiental suave que respira */}
              <div
                aria-hidden="true"
                className="gift-halo-breathe pointer-events-none absolute h-64 w-64 rounded-full blur-3xl"
                style={{
                  background: isDark
                    ? "radial-gradient(circle, rgba(255,255,255,0.22) 0%, rgba(255,255,255,0.06) 45%, transparent 72%)"
                    : "radial-gradient(circle, rgba(255,255,255,0.98) 0%, rgba(212,175,55,0.14) 48%, transparent 74%)",
                }}
              />

              <button
                type="button"
                onPointerDown={handlePointerDown}
                onPointerUp={handlePointerRelease}
                onPointerLeave={handlePointerRelease}
                onPointerCancel={handlePointerRelease}
                onContextMenu={(e) => e.preventDefault()}
                aria-label="Mantén pulsado para abrir tu regalo"
                className="relative flex h-[168px] w-[168px] touch-none items-center justify-center rounded-full select-none outline-none"
                style={{
                  WebkitUserSelect: "none",
                  WebkitTouchCallout: "none",
                  transform: isHolding
                    ? `scale(${0.95 + holdProgress * 0.08})`
                    : "scale(1)",
                  transition: "transform 180ms ease-out",
                }}
              >
                <svg
                  viewBox="0 0 168 168"
                  className="pointer-events-none absolute inset-0 h-full w-full -rotate-90"
                  style={{ overflow: "visible" }}
                >
                  <circle
                    cx="84"
                    cy="84"
                    r={RING_RADIUS}
                    fill="none"
                    stroke={isDark ? "rgba(255,255,255,0.14)" : "rgba(0,0,0,0.08)"}
                    strokeWidth="3.5"
                  />
                  <circle
                    cx="84"
                    cy="84"
                    r={RING_RADIUS}
                    fill="none"
                    stroke={isDark ? "#FFFFFF" : "#1D1D1F"}
                    strokeWidth="4"
                    strokeLinecap="round"
                    strokeDasharray={RING_CIRCUMFERENCE}
                    strokeDashoffset={ringOffset}
                    style={{
                      filter: isDark
                        ? "drop-shadow(0 0 8px rgba(255,255,255,0.55))"
                        : "drop-shadow(0 2px 6px rgba(0,0,0,0.14))",
                    }}
                  />
                </svg>

                <span
                  className={`flex h-[128px] w-[128px] items-center justify-center rounded-full border transition-all duration-200 ${
                    isDark
                      ? isHolding
                        ? "border-white/15 bg-white/[0.14]"
                        : "border-white/10 bg-white/[0.06]"
                      : isHolding
                      ? "border-black/[0.08] bg-white shadow-[0_14px_40px_rgba(0,0,0,0.11)]"
                      : "border-black/[0.06] bg-white shadow-[0_12px_36px_rgba(0,0,0,0.08)]"
                  }`}
                >
                  {isHolding ? (
                    <Heart
                      className={`h-10 w-10 scale-105 transition-transform duration-200 ${
                        isDark
                          ? "fill-white text-white"
                          : "fill-[#1D1D1F] text-[#1D1D1F]"
                      }`}
                    />
                  ) : (
                    <Gift
                      className={`h-10 w-10 stroke-[1.5] ${
                        isDark ? "text-white/95" : "text-[#1D1D1F]"
                      }`}
                    />
                  )}
                </span>
              </button>
            </div>

            <p
              className={`text-[15px] font-medium tracking-wide ${
                isDark ? "text-[#8E8E93]" : "text-[#6E6E73]"
              }`}
            >
              Mantén pulsado
            </p>
          </div>
        ) : (
          /* ================================================================
             VISTA 2: Boarding Pass estilo Apple Wallet (Rumanía · MAD ✈ OTP)
             ================================================================ */
          <div className="animate-gift-reveal flex w-full flex-col items-center gap-7">
            <h1
              className={`text-center text-[30px] leading-tight font-bold tracking-tight ${
                isDark ? "text-white" : "text-[#1D1D1F]"
              }`}
            >
              ¡Nos vamos a Rumanía!
            </h1>

            {/* Tarjeta Apple Wallet (blanca en Claro / #1C1C1E en Oscuro) */}
            <article
              className={`w-full overflow-hidden rounded-[24px] border ${
                isDark
                  ? "border-white/10 bg-[#1C1C1E] shadow-[0_24px_80px_rgba(0,0,0,0.85)]"
                  : "border-black/[0.06] bg-white shadow-[0_16px_48px_rgba(0,0,0,0.08)]"
              }`}
            >
              {/* Cabecera limpia */}
              <div
                className={`flex items-center justify-between border-b px-5 py-3.5 ${
                  isDark ? "border-white/[0.08]" : "border-black/[0.06]"
                }`}
              >
                <div
                  className={`flex items-center gap-2 ${
                    isDark ? "text-white/85" : "text-[#1D1D1F]/80"
                  }`}
                >
                  <Plane className="h-4 w-4" />
                  <span className="text-[11px] font-semibold tracking-[0.16em] uppercase">
                    Boarding Pass
                  </span>
                </div>
                <span
                  className={`text-[11px] font-semibold tracking-[0.14em] uppercase ${
                    isDark ? "text-[#8E8E93]" : "text-[#6E6E73]"
                  }`}
                >
                  Rumanía
                </span>
              </div>

              {/* Ruta MAD ✈ OTP */}
              <div className="px-5 pt-6 pb-5">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <p
                      className={`tabular-nums text-[36px] leading-none font-bold tracking-tight ${
                        isDark ? "text-white" : "text-[#1D1D1F]"
                      }`}
                    >
                      MAD
                    </p>
                    <p
                      className={`mt-1.5 text-[13px] ${
                        isDark ? "text-[#8E8E93]" : "text-[#6E6E73]"
                      }`}
                    >
                      Madrid
                    </p>
                  </div>

                  <div className="flex flex-1 items-center gap-2 px-2">
                    <span
                      className={`h-px flex-1 ${
                        isDark ? "bg-white/15" : "bg-black/10"
                      }`}
                    />
                    <Plane
                      className={`h-5 w-5 shrink-0 ${
                        isDark ? "text-white/85" : "text-[#1D1D1F]/85"
                      }`}
                    />
                    <span
                      className={`h-px flex-1 ${
                        isDark ? "bg-white/15" : "bg-black/10"
                      }`}
                    />
                  </div>

                  <div className="text-right">
                    <p
                      className={`tabular-nums text-[36px] leading-none font-bold tracking-tight ${
                        isDark ? "text-white" : "text-[#1D1D1F]"
                      }`}
                    >
                      OTP
                    </p>
                    <p
                      className={`mt-1.5 text-[13px] ${
                        isDark ? "text-[#8E8E93]" : "text-[#6E6E73]"
                      }`}
                    >
                      Bucarest
                    </p>
                  </div>
                </div>
              </div>

              {/* Separador perforado sutil */}
              <div
                className={`mx-5 border-t border-dashed ${
                  isDark ? "border-white/12" : "border-black/10"
                }`}
              />

              {/* Fechas y pasajeros */}
              <div className="grid grid-cols-2 gap-4 px-5 py-5">
                <div>
                  <p
                    className={`text-[10px] font-semibold tracking-[0.14em] uppercase ${
                      isDark ? "text-[#8E8E93]" : "text-[#6E6E73]"
                    }`}
                  >
                    Fechas
                  </p>
                  <p
                    className={`tabular-nums mt-1 text-[16px] font-semibold ${
                      isDark ? "text-white" : "text-[#1D1D1F]"
                    }`}
                  >
                    1 – 6 ene 2027
                  </p>
                </div>

                <div className="text-right">
                  <p
                    className={`text-[10px] font-semibold tracking-[0.14em] uppercase ${
                      isDark ? "text-[#8E8E93]" : "text-[#6E6E73]"
                    }`}
                  >
                    Pasajeros
                  </p>
                  <p
                    className={`mt-1 text-[16px] font-semibold ${
                      isDark ? "text-white" : "text-[#1D1D1F]"
                    }`}
                  >
                    Angel & Lily
                  </p>
                </div>
              </div>

              {/* Única nota discreta al pie */}
              <div
                className={`border-t px-5 py-3.5 text-center ${
                  isDark
                    ? "border-white/[0.08] bg-white/[0.03]"
                    : "border-black/[0.06] bg-black/[0.02]"
                }`}
              >
                <p
                  className={`m-0 text-[12px] leading-relaxed ${
                    isDark ? "text-[#8E8E93]" : "text-[#6E6E73]"
                  }`}
                >
                  Billetes de tren a Madrid (28 dic y 7 ene) incluidos en tu Cartera
                </p>
              </div>
            </article>

            {/* Botón principal estilo Apple */}
            <button
              type="button"
              disabled={isUpdating}
              onClick={handleSaveToWallet}
              className={`min-h-[54px] w-full rounded-2xl px-5 text-[16px] font-semibold transition active:scale-[0.98] disabled:opacity-55 ${
                isDark
                  ? "bg-white text-black"
                  : "bg-[#1D1D1F] text-white shadow-[0_8px_24px_rgba(0,0,0,0.12)]"
              }`}
            >
              {isUpdating ? "Guardando…" : "Guardar en Cartera de Viaje"}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

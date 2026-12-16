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
import { useAppSettings } from "../hooks/useAppSettings";
import { useStatusBarColor } from "../hooks/useStatusBarColor";

const HOLD_DURATION_MS = 2000;
const RING_RADIUS = 74;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

// 20 partículas sutiles realmente animadas (CSS translate3d vertical lento)
const AMBIENT_PARTICLES = Array.from({ length: 20 }, (_, i) => ({
  id: i,
  leftPct: ((i * 39 + 6) % 92) + 4,
  size: 2 + (i % 3) * 1,
  durSec: 14 + (i % 6) * 2.2,
  delaySec: -((i * 2.3) % 18),
  driftPx: (i % 2 === 0 ? 1 : -1) * (8 + (i % 4) * 5),
  opacity: 0.12 + (i % 4) * 0.055,
}));

/**
 * Destellos plateados/blancos ligeros en <canvas> al completar la revelación.
 */
function RevealSparkles({ active }: { active: boolean }) {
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
    const colors = [
      "rgba(255, 255, 255, 0.95)",
      "rgba(229, 231, 235, 0.85)",
      "rgba(245, 208, 97, 0.85)",
      "rgba(255, 255, 255, 0.65)",
    ];

    const sparks = Array.from({ length: 56 }, (_, idx) => {
      const angle = (Math.PI * 2 * idx) / 56 + (Math.random() - 0.5) * 0.35;
      const speed = 2.8 + Math.random() * 6.5;
      return {
        x: w / 2,
        y: h * 0.46,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 2.2,
        r: 1.5 + Math.random() * 2.4,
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
  }, [active]);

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
 * Fondo `#000000` puro sin Tab Bar, estética Apple Watch / AirDrop → Apple Wallet.
 */
export function AbrirRegaloPage() {
  const navigate = useNavigate();
  const { updateSettings, isUpdating } = useAppSettings();

  const [revealed, setRevealed] = useState(false);
  const [holdProgress, setHoldProgress] = useState(0);
  const [isHolding, setIsHolding] = useState(false);

  const rafRef = useRef<number | null>(null);
  const lastFrameRef = useRef<number>(0);
  const progressRef = useRef<number>(0);
  const holdingRef = useRef<boolean>(false);
  const vibStepRef = useRef<number>(0);

  // Sincronizar barra de estado iOS a negro puro mientras el unboxing está montado
  useStatusBarColor("#000000", "dark");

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
      navigate("/viaje", { replace: true });
    } catch {
      toast.error("No se pudo guardar ahora, inténtalo de nuevo");
    }
  };

  const ringOffset = RING_CIRCUMFERENCE * (1 - holdProgress);

  return (
    <div
      className="fixed inset-0 z-[950] h-[100dvh] w-screen flex flex-col overflow-hidden bg-black text-white"
      style={{
        paddingTop: "calc(16px + env(safe-area-inset-top, 0px))",
        paddingBottom: "calc(28px + env(safe-area-inset-bottom, 0px))",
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
            "--gp-opacity": p.opacity,
          } as CSSProperties;
          return (
            <span
              key={p.id}
              style={style}
              className="gift-particle bg-white shadow-[0_0_8px_rgba(255,255,255,0.5)]"
            />
          );
        })}
      </div>

      {/* Destellos al revelar */}
      <RevealSparkles active={revealed} />

      {/* Botón cerrar discreto en esquina superior derecha */}
      <div className="relative z-20 flex justify-end px-4">
        <button
          type="button"
          onClick={() => navigate("/", { replace: true })}
          aria-label="Cerrar"
          className="flex h-10 w-10 items-center justify-center rounded-full bg-white/[0.08] text-white/65 transition active:scale-95 active:text-white"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <div className="relative z-10 mx-auto flex w-full max-w-[400px] flex-1 flex-col items-center justify-center px-6">
        {/* ================================================================
            VISTA 1: Mantener pulsado (estética Apple Watch / AirDrop)
            ================================================================ */}
        {!revealed ? (
          <div className="flex flex-col items-center gap-12 text-center">
            <h1 className="text-[28px] font-semibold tracking-tight text-white/95">
              Para Lily
            </h1>

            {/* Círculo puro sin recuadros ni overflow-hidden recortado */}
            <div className="relative flex items-center justify-center">
              {/* Halo ambiental suave que respira */}
              <div
                aria-hidden="true"
                className="gift-halo-breathe pointer-events-none absolute h-64 w-64 rounded-full blur-3xl"
                style={{
                  background:
                    "radial-gradient(circle, rgba(255,255,255,0.22) 0%, rgba(255,255,255,0.06) 45%, transparent 72%)",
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
                    stroke="rgba(255,255,255,0.14)"
                    strokeWidth="3.5"
                  />
                  <circle
                    cx="84"
                    cy="84"
                    r={RING_RADIUS}
                    fill="none"
                    stroke="#FFFFFF"
                    strokeWidth="4"
                    strokeLinecap="round"
                    strokeDasharray={RING_CIRCUMFERENCE}
                    strokeDashoffset={ringOffset}
                    style={{
                      filter: "drop-shadow(0 0 8px rgba(255,255,255,0.55))",
                    }}
                  />
                </svg>

                <span
                  className={`flex h-[128px] w-[128px] items-center justify-center rounded-full transition-colors duration-200 ${
                    isHolding ? "bg-white/[0.14]" : "bg-white/[0.06]"
                  }`}
                >
                  {isHolding ? (
                    <Heart className="h-10 w-10 fill-white text-white transition-transform duration-200 scale-105" />
                  ) : (
                    <Gift className="h-10 w-10 text-white/90 stroke-[1.5]" />
                  )}
                </span>
              </button>
            </div>

            <p className="text-[15px] font-medium tracking-wide text-white/55">
              Mantén pulsado
            </p>
          </div>
        ) : (
          /* ================================================================
             VISTA 2: Boarding Pass estilo Apple Wallet (Rumanía · MAD ✈ OTP)
             ================================================================ */
          <div className="animate-gift-reveal flex w-full flex-col items-center gap-7">
            <h1 className="text-center text-[30px] leading-tight font-bold tracking-tight text-white">
              ¡Nos vamos a Rumanía!
            </h1>

            {/* Tarjeta Apple Wallet minimalista */}
            <article className="w-full overflow-hidden rounded-[24px] border border-white/10 bg-[#1C1C1E] shadow-[0_24px_80px_rgba(0,0,0,0.85)]">
              {/* Cabecera limpia */}
              <div className="flex items-center justify-between border-b border-white/[0.08] px-5 py-3.5">
                <div className="flex items-center gap-2 text-white/80">
                  <Plane className="h-4 w-4" />
                  <span className="text-[11px] font-semibold tracking-[0.16em] uppercase">
                    Boarding Pass
                  </span>
                </div>
                <span className="text-[11px] font-semibold tracking-[0.14em] text-white/45 uppercase">
                  Rumanía
                </span>
              </div>

              {/* Ruta MAD ✈ OTP */}
              <div className="px-5 pt-6 pb-5">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <p className="tabular-nums text-[36px] leading-none font-bold tracking-tight text-white">
                      MAD
                    </p>
                    <p className="mt-1.5 text-[13px] text-white/55">Madrid</p>
                  </div>

                  <div className="flex flex-1 items-center gap-2 px-2">
                    <span className="h-px flex-1 bg-white/15" />
                    <Plane className="h-5 w-5 shrink-0 text-white/85" />
                    <span className="h-px flex-1 bg-white/15" />
                  </div>

                  <div className="text-right">
                    <p className="tabular-nums text-[36px] leading-none font-bold tracking-tight text-white">
                      OTP
                    </p>
                    <p className="mt-1.5 text-[13px] text-white/55">Bucarest</p>
                  </div>
                </div>
              </div>

              {/* Separador perforado sutil */}
              <div className="mx-5 border-t border-dashed border-white/12" />

              {/* Fechas y pasajeros */}
              <div className="grid grid-cols-2 gap-4 px-5 py-5">
                <div>
                  <p className="text-[10px] font-semibold tracking-[0.14em] text-white/45 uppercase">
                    Fechas
                  </p>
                  <p className="tabular-nums mt-1 text-[16px] font-semibold text-white">
                    1 – 6 ene 2027
                  </p>
                </div>

                <div className="text-right">
                  <p className="text-[10px] font-semibold tracking-[0.14em] text-white/45 uppercase">
                    Pasajeros
                  </p>
                  <p className="mt-1 text-[16px] font-semibold text-white">
                    Angel & Lily
                  </p>
                </div>
              </div>

              {/* Única nota discreta al pie */}
              <div className="border-t border-white/[0.08] bg-white/[0.03] px-5 py-3.5 text-center">
                <p className="m-0 text-[12px] leading-relaxed text-white/55">
                  Billetes de tren a Madrid (28 dic y 7 ene) incluidos en tu Cartera
                </p>
              </div>
            </article>

            {/* Botón principal estilo Apple */}
            <button
              type="button"
              disabled={isUpdating}
              onClick={handleSaveToWallet}
              className="min-h-[54px] w-full rounded-2xl bg-white px-5 text-[16px] font-semibold text-black transition active:scale-[0.98] disabled:opacity-55"
            >
              {isUpdating ? "Guardando…" : "Guardar en Cartera de Viaje"}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

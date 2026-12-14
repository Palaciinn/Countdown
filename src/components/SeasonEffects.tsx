import type { CSSProperties } from "react";
import type { SeasonTheme } from "../hooks/useAppSettings";

interface SeasonEffectsProps {
  seasonTheme: SeasonTheme;
  effectsEnabled: boolean;
}

interface ParticleSpec {
  id: number;
  leftPct: number;
  size: number;
  durationSec: number;
  delaySec: number;
  driftPx: number;
  opacity: number;
  variant: "primary" | "secondary";
}

// 22 copos deterministas para Navidad (sin saltos al re-renderizar)
const SNOW_PARTICLES: readonly ParticleSpec[] = Array.from({ length: 22 }, (_, i) => ({
  id: i,
  leftPct: ((i * 37 + 7) % 94) + 3,
  size: 4 + (i % 4) * 2.2,
  durationSec: 11 + (i % 7) * 1.4,
  delaySec: -((i * 1.9) % 16),
  driftPx: (i % 2 === 0 ? 1 : -1) * (10 + (i % 4) * 6),
  opacity: 0.26 + (i % 4) * 0.08,
  variant: i % 5 === 0 ? "secondary" : "primary",
}));

// 16 corazones/destellos deterministas para Aniversario / San Valentín
const ROMANTIC_PARTICLES: readonly ParticleSpec[] = Array.from({ length: 16 }, (_, i) => ({
  id: i,
  leftPct: ((i * 43 + 5) % 92) + 4,
  size: 11 + (i % 4) * 3,
  durationSec: 12 + (i % 6) * 1.5,
  delaySec: -((i * 2.1) % 15),
  driftPx: (i % 2 === 0 ? 1 : -1) * (12 + (i % 3) * 7),
  opacity: 0.16 + (i % 4) * 0.05,
  variant: i % 3 === 0 ? "secondary" : "primary",
}));

/**
 * Capa atmosférica muy sutil de temporada (`pointer-events-none`, GPU `translate3d`,
 * desactivada automáticamente con `prefers-reduced-motion`).
 */
export function SeasonEffects({
  seasonTheme,
  effectsEnabled,
}: SeasonEffectsProps) {
  if (!effectsEnabled || seasonTheme === "default") {
    return null;
  }

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-[450] overflow-hidden select-none"
    >
      {seasonTheme === "christmas" &&
        SNOW_PARTICLES.map((p) => {
          const style = {
            left: `${p.leftPct}%`,
            width: `${p.size}px`,
            height: `${p.size}px`,
            opacity: p.opacity,
            "--dur": `${p.durationSec}s`,
            "--delay": `${p.delaySec}s`,
            "--drift-x": `${p.driftPx}px`,
          } as CSSProperties;

          return (
            <span
              key={p.id}
              style={style}
              className={`season-flake rounded-full ${
                p.variant === "secondary"
                  ? "bg-[#D4AF37]/80 shadow-[0_0_6px_rgba(212,175,55,0.45)]"
                  : "bg-[#94A3B8]/65 shadow-[0_0_4px_rgba(255,255,255,0.4)] dark:bg-white/85"
              }`}
            />
          );
        })}

      {seasonTheme === "romantic" &&
        ROMANTIC_PARTICLES.map((p) => {
          const style = {
            left: `${p.leftPct}%`,
            width: `${p.size}px`,
            height: `${p.size}px`,
            "--dur": `${p.durationSec}s`,
            "--delay": `${p.delaySec}s`,
            "--drift-x": `${p.driftPx}px`,
            "--p-opacity": p.opacity,
          } as CSSProperties;

          return (
            <span
              key={p.id}
              style={style}
              className="season-heart text-[#E11D48] dark:text-[#FF375F]"
            >
              {p.variant === "secondary" ? (
                <svg
                  viewBox="0 0 24 24"
                  fill="currentColor"
                  className="h-full w-full"
                >
                  <path d="M12 2l2.1 6.9L21 11l-6.9 2.1L12 20l-2.1-6.9L3 11l6.9-2.1L12 2z" />
                </svg>
              ) : (
                <svg
                  viewBox="0 0 24 24"
                  fill="currentColor"
                  className="h-full w-full"
                >
                  <path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z" />
                </svg>
              )}
            </span>
          );
        })}
    </div>
  );
}

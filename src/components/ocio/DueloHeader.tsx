import { Flame, Trophy } from "lucide-react";
import type { DuelStats } from "./ocioTypes";

interface DueloHeaderProps {
  stats: DuelStats;
  isLoading: boolean;
}

export function DueloHeader({ stats, isLoading }: DueloHeaderProps) {
  return (
    <section
      className="hig-card relative overflow-hidden p-4"
      style={{
        backgroundImage:
          "radial-gradient(circle at 88% 12%, var(--hig-accent-soft), transparent 55%)",
      }}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="flex h-8 w-8 items-center justify-center rounded-[10px] bg-[var(--hig-orange)]/15 text-[#C93400] dark:text-[#FF9F0A]">
            <Trophy className="h-4 w-4" />
          </span>
          <div>
            <h2 className="text-[15px] leading-tight font-bold text-[var(--hig-label)]">
              Duelo histórico
            </h2>
            <p className="text-[11px] text-[var(--hig-label-secondary)]">
              Retos diarios en pareja
            </p>
          </div>
        </div>

        <span className="tabular-nums inline-flex items-center gap-1 rounded-full bg-[var(--hig-orange)]/14 px-2.5 py-1 text-[12px] font-bold text-[#C93400] dark:text-[#FF9F0A]">
          <Flame className="h-3.5 w-3.5 fill-current" />
          <span>
            {stats.streak} {stats.streak === 1 ? "día juntos" : "días juntos"}
          </span>
        </span>
      </div>

      {/* Marcador 3 columnas */}
      <div className="mt-3.5 grid grid-cols-3 gap-2">
        <div className="flex flex-col items-center rounded-[12px] bg-[var(--hig-accent-soft)] px-2 py-2.5">
          <span className="text-[11px] font-bold tracking-wide text-[var(--hig-accent)] uppercase">
            Angel
          </span>
          <span className="tabular-nums mt-0.5 text-[24px] leading-tight font-bold text-[var(--hig-label)]">
            {isLoading ? "–" : stats.angelWins}
          </span>
          <span className="text-[10px] font-medium text-[var(--hig-label-secondary)]">
            victorias
          </span>
        </div>

        <div className="flex flex-col items-center rounded-[12px] bg-[var(--hig-fill-subtle)] px-2 py-2.5">
          <span className="text-[11px] font-bold tracking-wide text-[var(--hig-label-secondary)] uppercase">
            Empates
          </span>
          <span className="tabular-nums mt-0.5 text-[24px] leading-tight font-bold text-[var(--hig-label)]">
            {isLoading ? "–" : stats.draws}
          </span>
          <span className="text-[10px] font-medium text-[var(--hig-label-secondary)]">
            tablas
          </span>
        </div>

        <div className="flex flex-col items-center rounded-[12px] bg-[var(--hig-pink-soft)] px-2 py-2.5">
          <span className="text-[11px] font-bold tracking-wide text-[var(--hig-pink)] uppercase">
            Lily
          </span>
          <span className="tabular-nums mt-0.5 text-[24px] leading-tight font-bold text-[var(--hig-label)]">
            {isLoading ? "–" : stats.lilyWins}
          </span>
          <span className="text-[10px] font-medium text-[var(--hig-label-secondary)]">
            victorias
          </span>
        </div>
      </div>
    </section>
  );
}

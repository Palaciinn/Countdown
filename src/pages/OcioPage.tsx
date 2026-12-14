import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ChevronDown,
  ChevronRight,
  Gamepad2,
} from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "../context/AuthContext";
import { assetUrl } from "../lib/supabase";
import { getLocalDateKey } from "../lib/constants";
import { getDailyWord } from "../data/palabraData";
import { DueloHeader } from "../components/ocio/DueloHeader";
import { PalabraDelDiaGame } from "../components/ocio/PalabraDelDiaGame";
import { ApalabrasCard } from "../components/ocio/ApalabrasCard";
import {
  buildShareGrid,
  computeDuelStats,
  fetchAllDailyScores,
  getTodayScoresForGame,
  loadLocalWordProgress,
  upsertDailyScore,
  type LocalWordProgress,
} from "../components/ocio/ocioTypes";

const CLASSICS = [
  {
    title: "3 en Raya",
    subtitle: "Partidas en tiempo real con marcador",
    href: assetUrl("legacy/3enraya.html"),
  },
  {
    title: "Parchís",
    subtitle: "Tablero clásico interactivo",
    href: assetUrl("legacy/parchis.html"),
  },
  {
    title: "Cartas de Memoria",
    subtitle: "Encuentra las parejas con vuestras fotos",
    href: assetUrl("legacy/cartas.html"),
  },
] as const;

export function OcioPage() {
  const queryClient = useQueryClient();
  const { playerDbName } = useAuth();

  const todayStr = useMemo(() => getLocalDateKey(), []);
  const targetWord = useMemo(() => getDailyWord(todayStr), [todayStr]);

  const {
    data: scores = [],
    isLoading,
    isFetched,
  } = useQuery({
    queryKey: ["daily_game_scores"],
    queryFn: fetchAllDailyScores,
  });

  const [localWordProgress, setLocalWordProgress] = useState<LocalWordProgress>(
    () => loadLocalWordProgress(todayStr)
  );
  const [classicsOpen, setClassicsOpen] = useState(false);

  const duelStats = useMemo(
    () => computeDuelStats(scores, todayStr),
    [scores, todayStr]
  );

  const todayWordScores = useMemo(
    () => getTodayScoresForGame(scores, "palabra_del_dia", todayStr),
    [scores, todayStr]
  );

  const todayApalabrasScores = useMemo(
    () => getTodayScoresForGame(scores, "apalabras", todayStr),
    [scores, todayStr]
  );

  // Auto-sync: si el usuario tiene sesión activa y una partida terminada en localStorage
  // que todavía no existe en `daily_game_scores`, súbela automáticamente a Supabase.
  const autoSyncedKeyRef = useRef<string | null>(null);
  useEffect(() => {
    if (!playerDbName || !isFetched) return;
    if (localWordProgress.status === "playing") return;
    if (localWordProgress.date !== todayStr || localWordProgress.guesses.length === 0) {
      return;
    }
    if (todayWordScores[playerDbName]) return;

    const syncKey = `${playerDbName}:${todayStr}:${localWordProgress.status}`;
    if (autoSyncedKeyRef.current === syncKey) return;
    autoSyncedKeyRef.current = syncKey;

    const shareGrid = buildShareGrid(localWordProgress.guesses, targetWord);
    upsertDailyScore({
      gameType: "palabra_del_dia",
      gameDate: todayStr,
      playerName: playerDbName,
      solved: localWordProgress.status === "won",
      attempts: localWordProgress.guesses.length,
      hints: 0,
      shareGrid,
    })
      .then(() => {
        queryClient.invalidateQueries({ queryKey: ["daily_game_scores"] });
        toast.success("Tu partida de hoy se ha sincronizado con el duelo");
      })
      .catch((err) => {
        console.warn("Error en auto-sync de Palabra del Día:", err);
      });
  }, [
    playerDbName,
    isFetched,
    localWordProgress,
    todayStr,
    todayWordScores,
    targetWord,
    queryClient,
  ]);

  return (
    <div className="flex flex-col gap-4">
      <header className="pt-1">
        <p className="text-[12px] font-semibold tracking-wider text-[var(--hig-label-secondary)] uppercase">
          Retos diarios
        </p>
        <h1 className="text-[34px] leading-tight font-bold tracking-tight text-[var(--hig-label)]">
          Ocio
        </h1>
      </header>

      {/* Cabecera de Duelo Histórico y Racha */}
      <DueloHeader stats={duelStats} isLoading={isLoading} />

      {/* Reto Diario 1: La Palabra del Día */}
      <PalabraDelDiaGame
        todayStr={todayStr}
        todayScores={todayWordScores}
        localProgress={localWordProgress}
        onLocalProgressChange={setLocalWordProgress}
      />

      {/* Reto Diario 2: Apalabras */}
      <ApalabrasCard
        todayStr={todayStr}
        todayScores={todayApalabrasScores}
      />

      {/* Sección Clásicos (plegada por defecto) */}
      <section className="hig-card overflow-hidden">
        <button
          type="button"
          onClick={() => setClassicsOpen((v) => !v)}
          aria-expanded={classicsOpen}
          className="flex min-h-[52px] w-full items-center justify-between gap-3 px-4 py-3 text-left transition active:bg-[var(--hig-fill-subtle)]"
        >
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-[10px] bg-[var(--hig-fill)] text-[var(--hig-label-secondary)]">
              <Gamepad2 className="h-4 w-4" />
            </span>
            <div>
              <span className="block text-[15px] font-semibold text-[var(--hig-label)]">
                Clásicos
              </span>
              <span className="block text-[12px] text-[var(--hig-label-secondary)]">
                3 en Raya, Parchís y Cartas
              </span>
            </div>
          </div>

          <ChevronDown
            className={`h-4 w-4 shrink-0 text-[var(--hig-label-secondary)] transition-transform ${
              classicsOpen ? "rotate-180" : "rotate-0"
            }`}
          />
        </button>

        {classicsOpen && (
          <div className="divide-y divide-[var(--hig-separator)] border-t border-[var(--hig-separator)]">
            {CLASSICS.map((game) => (
              <a
                key={game.title}
                href={game.href}
                className="flex min-h-[56px] items-center justify-between gap-3 px-4 py-2.5 transition active:bg-[var(--hig-fill-subtle)]"
              >
                <div className="min-w-0">
                  <span className="block text-[15px] font-medium text-[var(--hig-label)]">
                    {game.title}
                  </span>
                  <span className="block text-[12px] text-[var(--hig-label-secondary)]">
                    {game.subtitle}
                  </span>
                </div>
                <ChevronRight className="h-4 w-4 shrink-0 text-[var(--hig-label-tertiary)]" />
              </a>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

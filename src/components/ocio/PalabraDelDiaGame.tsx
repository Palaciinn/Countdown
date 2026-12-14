import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Copy,
  Delete,
  Eye,
  Grid3x3,
  Lock,
  Play,
  X,
} from "lucide-react";
import { toast } from "sonner";
import {
  evaluateGuess,
  getDailyWord,
  isValidGuess,
  normalizeSpanish,
  type LetterState,
} from "../../data/palabraData";
import { useAuth } from "../../context/AuthContext";
import type { PlayerDbName } from "../../lib/supabase";
import {
  buildShareGrid,
  saveLocalWordProgress,
  upsertDailyScore,
  type DailyGameScoreRow,
  type LocalWordProgress,
} from "./ocioTypes";

interface PalabraDelDiaGameProps {
  todayStr: string;
  todayScores: Partial<Record<PlayerDbName, DailyGameScoreRow>>;
  localProgress: LocalWordProgress;
  onLocalProgressChange: (next: LocalWordProgress) => void;
}

const KEYBOARD_ROWS = [
  ["Q", "W", "E", "R", "T", "Y", "U", "I", "O", "P"],
  ["A", "S", "D", "F", "G", "H", "J", "K", "L", "Ñ"],
  ["ENTER", "Z", "X", "C", "V", "B", "N", "M", "BACKSPACE"],
] as const;

const STATE_PRIORITY: Record<LetterState, number> = {
  absent: 1,
  present: 2,
  correct: 3,
};

const MAX_ATTEMPTS = 6;

function formatWordBadge(row?: DailyGameScoreRow, localFallback?: LocalWordProgress): string {
  if (row) {
    return row.solved ? `${row.attempts}/6` : "X/6";
  }
  if (localFallback && localFallback.status !== "playing") {
    return localFallback.status === "won"
      ? `${localFallback.guesses.length}/6 (local)`
      : "X/6 (local)";
  }
  return "Pendiente";
}

export function PalabraDelDiaGame({
  todayStr,
  todayScores,
  localProgress,
  onLocalProgressChange,
}: PalabraDelDiaGameProps) {
  const queryClient = useQueryClient();
  const { playerDbName } = useAuth();

  const targetWord = useMemo(() => getDailyWord(todayStr), [todayStr]);

  const [gameOpen, setGameOpen] = useState(false);

  const [currentGuess, setCurrentGuess] = useState("");
  const [popTileKey, setPopTileKey] = useState<string | null>(null);
  const [shakeRow, setShakeRow] = useState<number | null>(null);
  const [revealingRow, setRevealingRow] = useState<number | null>(null);

  const shakeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const revealTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (shakeTimerRef.current) clearTimeout(shakeTimerRef.current);
      if (revealTimerRef.current) clearTimeout(revealTimerRef.current);
    };
  }, []);

  const myDbRow = playerDbName ? todayScores[playerDbName] : undefined;
  const partnerName: PlayerDbName | null =
    playerDbName === "Angel" ? "Lily" : playerDbName === "Lily" ? "Angel" : null;
  const partnerDbRow = partnerName ? todayScores[partnerName] : undefined;

  const isLocalFinished = localProgress.status !== "playing";
  const iFinished = Boolean(myDbRow) || isLocalFinished;

  // Evaluaciones de cada fila ya enviada
  const evaluatedRows = useMemo(
    () => localProgress.guesses.map((g) => evaluateGuess(g, targetWord)),
    [localProgress.guesses, targetWord]
  );

  // Estado acumulado de cada tecla del teclado
  const keyStates = useMemo(() => {
    const map: Record<string, LetterState> = {};
    localProgress.guesses.forEach((guess, rIdx) => {
      const evals = evaluatedRows[rIdx];
      for (let i = 0; i < 5; i++) {
        const ch = guess[i];
        const st = evals[i];
        const prev = map[ch];
        if (!prev || STATE_PRIORITY[st] > STATE_PRIORITY[prev]) {
          map[ch] = st;
        }
      }
    });
    return map;
  }, [localProgress.guesses, evaluatedRows]);

  // Guardar resultado en Supabase al terminar
  const saveScoreMutation = useMutation({
    mutationFn: async (params: {
      solved: boolean;
      attempts: number;
      shareGrid: string;
    }) => {
      if (!playerDbName) return null;
      return upsertDailyScore({
        gameType: "palabra_del_dia",
        gameDate: todayStr,
        playerName: playerDbName,
        solved: params.solved,
        attempts: params.attempts,
        hints: 0,
        shareGrid: params.shareGrid,
      });
    },
    onSuccess: (saved) => {
      if (saved) {
        queryClient.invalidateQueries({ queryKey: ["daily_game_scores"] });
      }
    },
    onError: () => {
      toast.error("Partida guardada en local, pero no se pudo subir ahora");
    },
  });

  const triggerShake = useCallback((rowIdx: number) => {
    setShakeRow(null);
    requestAnimationFrame(() => {
      setShakeRow(rowIdx);
      if (shakeTimerRef.current) clearTimeout(shakeTimerRef.current);
      shakeTimerRef.current = setTimeout(() => setShakeRow(null), 420);
    });
  }, []);

  const handleKeyInput = useCallback(
    (key: string) => {
      if (localProgress.status !== "playing") return;
      const activeRow = localProgress.guesses.length;
      if (activeRow >= MAX_ATTEMPTS) return;

      if (key === "BACKSPACE") {
        setCurrentGuess((prev) => prev.slice(0, -1));
        return;
      }

      if (key === "ENTER") {
        if (currentGuess.length < 5) {
          triggerShake(activeRow);
          toast.error("Faltan letras (5 letras)");
          return;
        }

        const normalized = normalizeSpanish(currentGuess);
        if (!isValidGuess(normalized)) {
          triggerShake(activeRow);
          toast.error("Palabra no válida");
          return;
        }

        const nextGuesses = [...localProgress.guesses, normalized];
        const won = normalized === targetWord;
        const lost = !won && nextGuesses.length >= MAX_ATTEMPTS;
        const nextStatus: LocalWordProgress["status"] = won
          ? "won"
          : lost
          ? "lost"
          : "playing";

        const nextProgress: LocalWordProgress = {
          date: todayStr,
          guesses: nextGuesses,
          status: nextStatus,
        };

        saveLocalWordProgress(nextProgress);
        onLocalProgressChange(nextProgress);
        setCurrentGuess("");

        setRevealingRow(activeRow);
        if (revealTimerRef.current) clearTimeout(revealTimerRef.current);
        revealTimerRef.current = setTimeout(() => setRevealingRow(null), 700);

        if (won || lost) {
          const shareGrid = buildShareGrid(nextGuesses, targetWord);
          if (playerDbName) {
            saveScoreMutation.mutate({
              solved: won,
              attempts: nextGuesses.length,
              shareGrid,
            });
          }
          setTimeout(() => {
            if (won) {
              toast.success(
                `¡Acertada en ${nextGuesses.length}/6!${
                  playerDbName ? "" : " (guardada en local)"
                }`
              );
            } else {
              toast.info(`La palabra de hoy era ${targetWord}`);
            }
          }, 480);
        }
        return;
      }

      // Letra A-Z o Ñ
      const normalizedKey = normalizeSpanish(key);
      if (normalizedKey.length === 1 && currentGuess.length < 5) {
        const nextIdx = currentGuess.length;
        setCurrentGuess((prev) => prev + normalizedKey);
        setPopTileKey(`${activeRow}-${nextIdx}`);
      }
    },
    [
      localProgress,
      currentGuess,
      targetWord,
      todayStr,
      onLocalProgressChange,
      playerDbName,
      saveScoreMutation,
      triggerShake,
    ]
  );

  // Soporte teclado físico cuando el juego fullscreen está abierto
  useEffect(() => {
    if (!gameOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === "Escape") {
        setGameOpen(false);
        return;
      }
      if (e.key === "Enter") {
        e.preventDefault();
        handleKeyInput("ENTER");
        return;
      }
      if (e.key === "Backspace") {
        e.preventDefault();
        handleKeyInput("BACKSPACE");
        return;
      }
      if (/^[a-zA-ZñÑáéíóúÁÉÍÓÚüÜ]$/.test(e.key)) {
        e.preventDefault();
        handleKeyInput(e.key);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [gameOpen, handleKeyInput]);

  const handleOpenGameClick = () => {
    setGameOpen(true);
  };

  const handleCopyResult = async () => {
    const grid =
      myDbRow?.share_grid ||
      (localProgress.guesses.length > 0
        ? buildShareGrid(localProgress.guesses, targetWord)
        : "");
    if (!grid) return;

    const attemptsLabel = myDbRow
      ? myDbRow.solved
        ? `${myDbRow.attempts}/6`
        : "X/6"
      : localProgress.status === "won"
      ? `${localProgress.guesses.length}/6`
      : "X/6";
    const text = `La Palabra del Día · ${todayStr} (${attemptsLabel})\n\n${grid}`;
    try {
      await navigator.clipboard.writeText(text);
      toast.success("Resultado copiado al portapapeles");
    } catch {
      toast.error("No se pudo copiar");
    }
  };

  // Anti-spoiler y cuadrículas revelables
  const localShareGrid =
    isLocalFinished && localProgress.guesses.length > 0
      ? buildShareGrid(localProgress.guesses, targetWord)
      : "";
  const angelGrid =
    todayScores.Angel?.share_grid ||
    (playerDbName === "Angel" ? localShareGrid : "");
  const lilyGrid =
    todayScores.Lily?.share_grid ||
    (playerDbName === "Lily" ? localShareGrid : "");
  const showSpoilerLock = !iFinished && Boolean(partnerDbRow);
  const showComparisonGrids =
    iFinished && Boolean(angelGrid || lilyGrid || localShareGrid);

  const ctaLabel = iFinished
    ? "Ver mi partida"
    : localProgress.guesses.length > 0
    ? `Continuar (${localProgress.guesses.length}/6)`
    : "Jugar";

  return (
    <>
      {/* Tarjeta en OcioPage */}
      <section className="hig-card flex flex-col gap-3.5 p-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[13px] bg-[var(--hig-green)]/15 text-[#248A3D] dark:text-[#30D158]">
              <Grid3x3 className="h-5 w-5" />
            </span>
            <div>
              <h3 className="text-[17px] leading-tight font-bold text-[var(--hig-label)]">
                La Palabra del Día
              </h3>
              <p className="text-[12px] text-[var(--hig-label-secondary)]">
                5 letras · 6 intentos · Misma palabra hoy
              </p>
            </div>
          </div>
        </div>

        {/* Estado de hoy de ambos */}
        <div className="grid grid-cols-2 gap-2">
          {(["Angel", "Lily"] as const).map((name) => {
            const row = todayScores[name];
            const localForPlayer =
              !row && playerDbName === name ? localProgress : undefined;
            const badge = formatWordBadge(row, localForPlayer);
            const isDone = badge !== "Pendiente";
            const isWon = row
              ? row.solved
              : localForPlayer?.status === "won";

            return (
              <div
                key={name}
                className="flex items-center justify-between gap-2 rounded-[12px] bg-[var(--hig-fill-subtle)] px-3 py-2.5"
              >
                <span
                  className={`text-[13px] font-semibold ${
                    name === "Lily"
                      ? "text-[var(--hig-pink)]"
                      : "text-[var(--hig-accent)]"
                  }`}
                >
                  {name}
                </span>
                <span
                  className={`tabular-nums truncate text-[12px] font-semibold ${
                    isDone
                      ? isWon
                        ? "text-[#248A3D] dark:text-[#30D158]"
                        : "text-[var(--hig-red)]"
                      : "text-[var(--hig-label-tertiary)]"
                  }`}
                >
                  {badge}
                </span>
              </div>
            );
          })}
        </div>

        {/* Aviso anti-spoiler si la pareja ya terminó y tú aún no */}
        {showSpoilerLock && (
          <div className="flex items-center gap-2 rounded-[12px] bg-[var(--hig-fill-subtle)] px-3 py-2 text-[12px] font-medium text-[var(--hig-label-secondary)]">
            <Lock className="h-3.5 w-3.5 shrink-0 text-[var(--hig-accent)]" />
            <span>
              {partnerName} ya terminó hoy. Completa tu partida para revelar su cuadrícula.
            </span>
          </div>
        )}

        {/* Comparación de cuadrículas (solo visible si tú terminaste y hay cuadrícula revelable) */}
        {showComparisonGrids && (
          <div className="grid grid-cols-2 gap-2.5 rounded-[14px] bg-[var(--hig-fill-subtle)] p-3">
            {playerDbName ? (
              (["Angel", "Lily"] as const).map((name) => {
                const grid = name === "Angel" ? angelGrid : lilyGrid;
                return (
                  <div
                    key={name}
                    className="flex flex-col items-center gap-1.5 text-center"
                  >
                    <span
                      className={`text-[11px] font-bold tracking-wide uppercase ${
                        name === "Lily"
                          ? "text-[var(--hig-pink)]"
                          : "text-[var(--hig-accent)]"
                      }`}
                    >
                      {name}
                    </span>
                    {grid ? (
                      <pre className="m-0 font-sans text-[14px] leading-[1.2] tracking-[1px]">
                        {grid}
                      </pre>
                    ) : (
                      <span className="py-3 text-[12px] text-[var(--hig-label-tertiary)]">
                        Pendiente
                      </span>
                    )}
                  </div>
                );
              })
            ) : (
              <div className="col-span-2 flex flex-col items-center gap-1.5 text-center">
                <span className="text-[11px] font-bold tracking-wide text-[var(--hig-label-secondary)] uppercase">
                  Tu partida local
                </span>
                <pre className="m-0 font-sans text-[14px] leading-[1.2] tracking-[1px]">
                  {localShareGrid}
                </pre>
              </div>
            )}
          </div>
        )}

        {/* CTA principal */}
        <button
          type="button"
          onClick={handleOpenGameClick}
          className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-[12px] bg-[var(--hig-accent)] px-4 text-[15px] font-semibold text-white transition active:scale-[0.985]"
        >
          {iFinished ? (
            <Eye className="h-4 w-4" />
          ) : (
            <Play className="h-4 w-4 fill-current" />
          )}
          <span>{ctaLabel}</span>
        </button>
      </section>

      {/* Vista Fullscreen HIG por encima de la Tab Bar */}
      {gameOpen &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-label="La Palabra del Día"
            className="fixed inset-0 z-[900] flex flex-col overflow-hidden bg-[var(--hig-bg)]"
            style={{
              paddingTop: "env(safe-area-inset-top, 0px)",
              paddingBottom: "env(safe-area-inset-bottom, 0px)",
            }}
          >
            {/* Cabecera del juego */}
            <header className="flex shrink-0 items-center justify-between border-b border-[var(--hig-separator)] bg-[var(--hig-chrome)] px-4 py-2.5 backdrop-blur-xl">
              <div>
                <h2 className="text-[17px] leading-tight font-bold text-[var(--hig-label)]">
                  La Palabra del Día
                </h2>
                <p className="tabular-nums text-[12px] text-[var(--hig-label-secondary)]">
                  {todayStr} ·{" "}
                  {localProgress.status === "won"
                    ? `Resuelta en ${localProgress.guesses.length}/6`
                    : localProgress.status === "lost"
                    ? `Palabra: ${targetWord}`
                    : `Intento ${Math.min(
                        localProgress.guesses.length + 1,
                        MAX_ATTEMPTS
                      )} de 6`}
                </p>
              </div>

              <button
                type="button"
                onClick={() => setGameOpen(false)}
                aria-label="Cerrar juego"
                className="flex h-10 w-10 items-center justify-center rounded-full bg-[var(--hig-fill)] text-[var(--hig-label)] active:scale-95"
              >
                <X className="h-5 w-5" />
              </button>
            </header>

            {/* Zona central: Cuadrícula 5×6 + banner de fin */}
            <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-3 overflow-y-auto px-4 py-3">
              {/* Banner si ya jugó en otro dispositivo pero este no tiene filas locales */}
              {myDbRow && localProgress.guesses.length === 0 ? (
                <div className="hig-card flex w-full max-w-[340px] flex-col items-center gap-3 p-5 text-center">
                  <p className="text-[16px] font-bold text-[var(--hig-label)]">
                    Ya completaste el reto de hoy ({myDbRow.solved ? `${myDbRow.attempts}/6` : "X/6"})
                  </p>
                  {myDbRow.share_grid && (
                    <pre className="m-0 font-sans text-[20px] leading-[1.25] tracking-[2px]">
                      {myDbRow.share_grid}
                    </pre>
                  )}
                  <p className="text-[13px] text-[var(--hig-label-secondary)]">
                    La palabra de hoy era{" "}
                    <strong className="text-[var(--hig-label)]">{targetWord}</strong>
                  </p>
                  <button
                    type="button"
                    onClick={handleCopyResult}
                    className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-[12px] bg-[var(--hig-accent)] px-4 text-[14px] font-semibold text-white active:scale-[0.98]"
                  >
                    <Copy className="h-4 w-4" />
                    <span>Copiar resultado</span>
                  </button>
                </div>
              ) : (
                <>
                  {/* Cuadrícula 5×6 */}
                  <div className="grid w-full max-w-[330px] grid-rows-6 gap-[6px]">
                    {Array.from({ length: MAX_ATTEMPTS }).map((_, rIdx) => {
                      const isSubmitted = rIdx < localProgress.guesses.length;
                      const isActive =
                        rIdx === localProgress.guesses.length &&
                        localProgress.status === "playing";
                      const word = isSubmitted
                        ? localProgress.guesses[rIdx]
                        : isActive
                        ? currentGuess
                        : "";
                      const rowEvals = isSubmitted ? evaluatedRows[rIdx] : null;

                      return (
                        <div
                          key={rIdx}
                          className={`grid grid-cols-5 gap-[6px] ${
                            shakeRow === rIdx ? "animate-row-shake" : ""
                          }`}
                        >
                          {Array.from({ length: 5 }).map((__, cIdx) => {
                            const letter = word[cIdx] || "";
                            const state = rowEvals?.[cIdx];
                            const tileKey = `${rIdx}-${cIdx}`;
                            const isPop = popTileKey === tileKey && isActive && Boolean(letter);
                            const isFlipping = revealingRow === rIdx;

                            let tileClasses =
                              "border-2 border-[var(--hig-separator)] bg-[var(--hig-surface)] text-[var(--hig-label)]";
                            if (state === "correct") {
                              tileClasses =
                                "border-[#34C759] bg-[#34C759] text-white dark:border-[#30D158] dark:bg-[#30D158]";
                            } else if (state === "present") {
                              tileClasses =
                                "border-[#FF9500] bg-[#FF9500] text-white dark:border-[#FF9F0A] dark:bg-[#FF9F0A]";
                            } else if (state === "absent") {
                              tileClasses =
                                "border-[#787C7E] bg-[#787C7E] text-white dark:border-[#3A3A3C] dark:bg-[#3A3A3C]";
                            } else if (letter) {
                              tileClasses =
                                "border-[var(--hig-label-secondary)] bg-[var(--hig-surface)] text-[var(--hig-label)]";
                            }

                            return (
                              <div
                                key={cIdx}
                                style={
                                  isFlipping
                                    ? { animationDelay: `${cIdx * 85}ms` }
                                    : undefined
                                }
                                className={`flex aspect-square items-center justify-center rounded-[10px] text-[24px] font-extrabold select-none ${tileClasses} ${
                                  isPop ? "animate-tile-pop" : ""
                                } ${isFlipping ? "animate-tile-flip" : ""}`}
                              >
                                {letter}
                              </div>
                            );
                          })}
                        </div>
                      );
                    })}
                  </div>

                  {/* Resumen final de partida */}
                  {localProgress.status !== "playing" && (
                    <div className="hig-card flex w-full max-w-[330px] items-center justify-between gap-3 px-3.5 py-2.5">
                      <div className="min-w-0">
                        <p className="text-[14px] font-bold text-[var(--hig-label)]">
                          {localProgress.status === "won"
                            ? `¡Enhorabuena! (${localProgress.guesses.length}/6)`
                            : `Palabra: ${targetWord}`}
                        </p>
                        <p className="text-[11px] text-[var(--hig-label-secondary)]">
                          {playerDbName
                            ? "Sincronizado en vuestro duelo"
                            : "Inicia sesión para subirlo al duelo"}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={handleCopyResult}
                        className="inline-flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-full bg-[var(--hig-accent)] px-3 text-[13px] font-semibold text-white active:scale-95"
                      >
                        <Copy className="h-3.5 w-3.5" />
                        <span>Copiar</span>
                      </button>
                    </div>
                  )}
                </>
              )}
            </div>

            {/* Teclado QWERTY español completo (con Ñ, ENTER y ⌫) */}
            <div className="mx-auto flex w-full max-w-[520px] shrink-0 flex-col gap-[6px] px-1.5 pt-1 pb-2.5">
              {KEYBOARD_ROWS.map((row, rowIndex) => (
                <div key={rowIndex} className="flex w-full justify-center gap-[4px]">
                  {row.map((key) => {
                    const isEnter = key === "ENTER";
                    const isBack = key === "BACKSPACE";
                    const st = !isEnter && !isBack ? keyStates[key] : undefined;

                    let keyBg =
                      "bg-[var(--hig-surface)] text-[var(--hig-label)] border border-[var(--hig-border)] shadow-[0_1px_0_rgba(0,0,0,0.08)]";
                    if (isEnter) {
                      keyBg = "bg-[var(--hig-accent)] text-white";
                    } else if (st === "correct") {
                      keyBg = "bg-[#34C759] text-white dark:bg-[#30D158]";
                    } else if (st === "present") {
                      keyBg = "bg-[#FF9500] text-white dark:bg-[#FF9F0A]";
                    } else if (st === "absent") {
                      keyBg =
                        "bg-[#787C7E] text-white dark:bg-[#3A3A3C] dark:text-white/75";
                    }

                    return (
                      <button
                        key={key}
                        type="button"
                        disabled={
                          localProgress.status !== "playing" ||
                          (Boolean(myDbRow) && localProgress.guesses.length === 0)
                        }
                        onClick={() => handleKeyInput(key)}
                        aria-label={isBack ? "Borrar" : isEnter ? "Enviar" : key}
                        className={`flex min-h-[48px] items-center justify-center rounded-[8px] font-bold select-none transition active:scale-95 disabled:opacity-45 ${keyBg} ${
                          isEnter
                            ? "flex-[1.55] px-1 text-[11px] tracking-wide"
                            : isBack
                            ? "flex-[1.45] px-1"
                            : "flex-1 text-[15px]"
                        }`}
                      >
                        {isBack ? <Delete className="h-5 w-5" /> : key}
                      </button>
                    );
                  })}
                </div>
              ))}
            </div>
          </div>,
          document.body
        )}
    </>
  );
}

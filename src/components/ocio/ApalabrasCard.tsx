import { useState, type FormEvent } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  CheckCircle2,
  ClipboardPaste,
  ExternalLink,
  Lightbulb,
  Minus,
  PenLine,
  Plus,
  Sparkles,
} from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "../../context/AuthContext";
import type { PlayerDbName } from "../../lib/supabase";
import { HigDrawer } from "../HigDrawer";
import {
  parseApalabrasText,
  upsertDailyScore,
  type DailyGameScoreRow,
} from "./ocioTypes";

interface ApalabrasCardProps {
  todayStr: string;
  todayScores: Partial<Record<PlayerDbName, DailyGameScoreRow>>;
}

function formatApalabrasBadge(row?: DailyGameScoreRow): string {
  if (!row) return "Pendiente";
  if (!row.solved) return "Sin acertar";
  const att = `${row.attempts} ${row.attempts === 1 ? "intento" : "intentos"}`;
  return row.hints > 0 ? `${att} · ${row.hints}p` : att;
}

export function ApalabrasCard({ todayStr, todayScores }: ApalabrasCardProps) {
  const queryClient = useQueryClient();
  const { playerDbName } = useAuth();

  const [drawerOpen, setDrawerOpen] = useState(false);

  const [pasteText, setPasteText] = useState("");
  const [parseFeedback, setParseFeedback] = useState<string | null>(null);
  const [attempts, setAttempts] = useState(10);
  const [hints, setHints] = useState(0);
  const [solved, setSolved] = useState(true);
  const [shareGrid, setShareGrid] = useState("");

  const myExisting = playerDbName ? todayScores[playerDbName] : undefined;

  const openRecordDrawer = () => {
    setPasteText("");
    setParseFeedback(null);
    setAttempts(myExisting ? Number(myExisting.attempts) || 10 : 10);
    setHints(myExisting ? Number(myExisting.hints) || 0 : 0);
    setSolved(myExisting ? Boolean(myExisting.solved) : true);
    setShareGrid(myExisting?.share_grid || "");
    setDrawerOpen(true);
  };

  const handlePasteChange = (value: string) => {
    setPasteText(value);
    const parsed = parseApalabrasText(value);
    if (!parsed) {
      setParseFeedback(null);
      return;
    }

    const parts: string[] = [];
    if (parsed.attempts !== null) {
      setAttempts(Math.max(1, Math.min(200, parsed.attempts)));
      parts.push(`${parsed.attempts} intentos`);
    }
    if (parsed.hints !== null) {
      setHints(Math.max(0, Math.min(30, parsed.hints)));
      parts.push(`${parsed.hints} pistas`);
    }
    if (parsed.solved !== null) {
      setSolved(parsed.solved);
      parts.push(parsed.solved ? "acertada" : "sin acertar");
    }
    if (parsed.shareGrid) {
      setShareGrid(parsed.shareGrid);
    }

    setParseFeedback(
      parts.length > 0 ? `Detectado: ${parts.join(" · ")}` : null
    );
  };

  const saveMutation = useMutation({
    mutationFn: async () => {
      if (!playerDbName) throw new Error("NO_AUTH");
      return upsertDailyScore({
        gameType: "apalabras",
        gameDate: todayStr,
        playerName: playerDbName,
        solved,
        attempts,
        hints,
        shareGrid: shareGrid || null,
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["daily_game_scores"] });
      setDrawerOpen(false);
      toast.success("Resultado de Apalabras guardado");
    },
    onError: () => {
      toast.error("No se pudo guardar el resultado");
    },
  });

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    saveMutation.mutate();
  };

  return (
    <>
      <section className="hig-card flex flex-col gap-3.5 p-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[13px] bg-[#AF52DE]/15 text-[#8944AB] dark:text-[#BF5AF2]">
              <Sparkles className="h-5 w-5" />
            </span>
            <div>
              <h3 className="text-[17px] leading-tight font-bold text-[var(--hig-label)]">
                Apalabras
              </h3>
              <p className="text-[12px] text-[var(--hig-label-secondary)]">
                Adivina la palabra secreta por cercanía
              </p>
            </div>
          </div>
        </div>

        {/* Estado de hoy de ambos */}
        <div className="grid grid-cols-2 gap-2">
          {(["Angel", "Lily"] as const).map((name) => {
            const row = todayScores[name];
            const done = Boolean(row);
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
                    done
                      ? row?.solved
                        ? "text-[#248A3D] dark:text-[#30D158]"
                        : "text-[var(--hig-red)]"
                      : "text-[var(--hig-label-tertiary)]"
                  }`}
                >
                  {formatApalabrasBadge(row)}
                </span>
              </div>
            );
          })}
        </div>

        {/* 2 botones alineados en 1 sola línea */}
        <div className="flex items-center gap-2">
          <a
            href="https://apalabras.com/"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-[12px] bg-[var(--hig-accent)] px-3 text-[14px] font-semibold whitespace-nowrap text-white transition active:scale-[0.98]"
          >
            <span>Abrir Apalabras</span>
            <ExternalLink className="h-4 w-4 shrink-0" />
          </a>

          <button
            type="button"
            onClick={openRecordDrawer}
            className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-1.5 rounded-[12px] bg-[var(--hig-fill)] px-4 text-[14px] font-semibold whitespace-nowrap text-[var(--hig-label)] transition active:scale-[0.98]"
          >
            <PenLine className="h-4 w-4 shrink-0 text-[var(--hig-accent)]" />
            <span>{myExisting ? "Editar" : "Anotar"}</span>
          </button>
        </div>
      </section>

      {/* Drawer: Anotar resultado de Apalabras */}
      <HigDrawer
        open={drawerOpen}
        onOpenChange={setDrawerOpen}
        title="Resultado de Apalabras"
        description="Pega tu resultado copiado o introdúcelo manualmente"
        footer={
          <button
            type="submit"
            form="apalabras-form"
            disabled={saveMutation.isPending}
            className="min-h-[50px] w-full rounded-[14px] bg-[var(--hig-accent)] px-4 text-[16px] font-semibold text-white transition active:scale-[0.985] disabled:opacity-60"
          >
            {saveMutation.isPending ? "Guardando..." : "Guardar resultado"}
          </button>
        }
      >
        <form
          id="apalabras-form"
          onSubmit={handleSubmit}
          className="flex flex-col gap-4"
        >
          {/* Caja auto-parser */}
          <div className="flex flex-col gap-1.5">
            <label
              htmlFor="apalabras-paste"
              className="flex items-center gap-1.5 text-[13px] font-semibold text-[var(--hig-label-secondary)]"
            >
              <ClipboardPaste className="h-3.5 w-3.5" />
              <span>Pegar resultado copiado (opcional)</span>
            </label>
            <textarea
              id="apalabras-paste"
              rows={3}
              value={pasteText}
              onChange={(e) => handlePasteChange(e.target.value)}
              placeholder="Pega aquí el texto que copias de apalabras.com para rellenar automáticamente…"
              className="w-full resize-none rounded-[12px] border border-[var(--hig-border)] bg-[var(--hig-fill-subtle)] p-3 text-[14px] leading-snug text-[var(--hig-label)] placeholder:text-[var(--hig-label-tertiary)]"
            />
            {parseFeedback && (
              <p className="inline-flex items-center gap-1.5 rounded-[10px] bg-[var(--hig-green)]/14 px-3 py-1.5 text-[12px] font-semibold text-[#248A3D] dark:text-[#30D158]">
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                <span>{parseFeedback}</span>
              </p>
            )}
          </div>

          {/* Toggle acertada / no acertada */}
          <div className="flex flex-col gap-1.5">
            <span className="text-[13px] font-semibold text-[var(--hig-label-secondary)]">
              Estado
            </span>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setSolved(true)}
                className={`min-h-[44px] rounded-[12px] border text-[14px] font-semibold transition ${
                  solved
                    ? "border-[var(--hig-green)] bg-[var(--hig-green)]/15 text-[#248A3D] dark:text-[#30D158]"
                    : "border-[var(--hig-border)] bg-[var(--hig-fill-subtle)] text-[var(--hig-label)]"
                }`}
              >
                Acertada
              </button>
              <button
                type="button"
                onClick={() => setSolved(false)}
                className={`min-h-[44px] rounded-[12px] border text-[14px] font-semibold transition ${
                  !solved
                    ? "border-[var(--hig-red)] bg-[var(--hig-red)]/14 text-[var(--hig-red)]"
                    : "border-[var(--hig-border)] bg-[var(--hig-fill-subtle)] text-[var(--hig-label)]"
                }`}
              >
                Sin acertar
              </button>
            </div>
          </div>

          {/* Steppers manuales rápidos */}
          <div className="grid grid-cols-2 gap-3">
            <div className="flex flex-col gap-1.5 rounded-[14px] border border-[var(--hig-border)] bg-[var(--hig-fill-subtle)] p-3">
              <span className="text-[12px] font-semibold text-[var(--hig-label-secondary)]">
                Intentos
              </span>
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  aria-label="Restar intento"
                  onClick={() => setAttempts((a) => Math.max(1, a - 1))}
                  className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--hig-surface)] text-[var(--hig-label)] shadow-sm active:scale-90"
                >
                  <Minus className="h-4 w-4" />
                </button>
                <span className="tabular-nums text-[22px] font-bold text-[var(--hig-label)]">
                  {attempts}
                </span>
                <button
                  type="button"
                  aria-label="Sumar intento"
                  onClick={() => setAttempts((a) => Math.min(200, a + 1))}
                  className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--hig-surface)] text-[var(--hig-label)] shadow-sm active:scale-90"
                >
                  <Plus className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="flex flex-col gap-1.5 rounded-[14px] border border-[var(--hig-border)] bg-[var(--hig-fill-subtle)] p-3">
              <span className="flex items-center gap-1 text-[12px] font-semibold text-[var(--hig-label-secondary)]">
                <Lightbulb className="h-3.5 w-3.5" />
                Pistas
              </span>
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  aria-label="Restar pista"
                  onClick={() => setHints((h) => Math.max(0, h - 1))}
                  className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--hig-surface)] text-[var(--hig-label)] shadow-sm active:scale-90"
                >
                  <Minus className="h-4 w-4" />
                </button>
                <span className="tabular-nums text-[22px] font-bold text-[var(--hig-label)]">
                  {hints}
                </span>
                <button
                  type="button"
                  aria-label="Sumar pista"
                  onClick={() => setHints((h) => Math.min(30, h + 1))}
                  className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--hig-surface)] text-[var(--hig-label)] shadow-sm active:scale-90"
                >
                  <Plus className="h-4 w-4" />
                </button>
              </div>
            </div>
          </div>
        </form>
      </HigDrawer>
    </>
  );
}

import { useEffect, useMemo, useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Archive,
  ChevronRight,
  Gift,
  Heart,
  MapPin,
  Plane,
  Repeat,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { assetUrl, supabase } from "../../lib/supabase";
import { useAppSettings } from "../../hooks/useAppSettings";
import { HigDrawer } from "../HigDrawer";
import { ConfirmDrawer } from "../ConfirmDrawer";
import {
  EVENT_ICONS,
  getEventIconConfig,
  pad2,
  resolveEventosList,
  splitCountdownDuration,
  type EventIconId,
  type EventoRow,
  type ResolvedEvento,
} from "./nosotrosTypes";

interface FechasTabProps {
  addOpen: boolean;
  onAddOpenChange: (open: boolean) => void;
}

async function fetchEventosRows(): Promise<EventoRow[]> {
  const { data, error } = await supabase.from("eventos").select("*");
  if (error) throw error;
  return (data as EventoRow[]) ?? [];
}

function formatEventDateLabel(ms: number): string {
  return new Date(ms).toLocaleDateString("es-ES", {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

function getDefaultDateTimeLocal(): string {
  const d = new Date();
  d.setDate(d.getDate() + 7);
  d.setHours(12, 0, 0, 0);
  const y = d.getFullYear();
  const m = pad2(d.getMonth() + 1);
  const day = pad2(d.getDate());
  const h = pad2(d.getHours());
  const min = pad2(d.getMinutes());
  return `${y}-${m}-${day}T${h}:${min}`;
}

export function FechasTab({ addOpen, onAddOpenChange }: FechasTabProps) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { settings } = useAppSettings();

  const { data: dbEventos = [], isLoading } = useQuery({
    queryKey: ["eventos"],
    queryFn: fetchEventosRows,
  });

  // Ticker único sincronizado al segundo
  const [nowMs, setNowMs] = useState(() => Date.now());
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const tick = () => {
      const now = Date.now();
      setNowMs(now);
      timer = setTimeout(tick, 1000 - (now % 1000) + 15);
    };
    tick();
    return () => clearTimeout(timer);
  }, []);

  const eventos = useMemo(
    () => resolveEventosList(dbEventos, nowMs),
    [dbEventos, nowMs]
  );

  // Estado formulario crear evento
  const [titulo, setTitulo] = useState("");
  const [fechaInput, setFechaInput] = useState(() => getDefaultDateTimeLocal());
  const [icono, setIcono] = useState<EventIconId>("calendar");
  const [fijo, setFijo] = useState(false);

  // Confirmación borrado
  const [deletingEvento, setDeletingEvento] = useState<ResolvedEvento | null>(
    null
  );

  useEffect(() => {
    if (!addOpen) return;
    setFechaInput(getDefaultDateTimeLocal());
  }, [addOpen]);

  const createEventoMutation = useMutation({
    mutationFn: async (payload: {
      titulo: string;
      fechaMs: number;
      fijo: boolean;
      icono: EventIconId;
    }) => {
      const { error } = await supabase.from("eventos").insert([
        {
          titulo: payload.titulo,
          fecha: String(payload.fechaMs),
          fijo: payload.fijo,
          icono: payload.icono,
        },
      ]);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["eventos"] });
      queryClient.invalidateQueries({ queryKey: ["next_event"] });
      setTitulo("");
      setIcono("calendar");
      setFijo(false);
      onAddOpenChange(false);
      toast.success("Fecha guardada");
    },
    onError: () => {
      toast.error("No se pudo guardar el evento");
    },
  });

  const deleteEventoMutation = useMutation({
    mutationFn: async (id: number | string) => {
      const { error } = await supabase.from("eventos").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["eventos"] });
      queryClient.invalidateQueries({ queryKey: ["next_event"] });
      setDeletingEvento(null);
      toast.success("Evento eliminado");
    },
    onError: () => {
      toast.error("No se pudo eliminar el evento");
    },
  });

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const cleanTitle = titulo.trim();
    if (!cleanTitle) {
      toast.error("Escribe el nombre del evento");
      return;
    }
    const parsedMs = new Date(fechaInput).getTime();
    if (!Number.isFinite(parsedMs)) {
      toast.error("Elige una fecha y hora válida");
      return;
    }
    createEventoMutation.mutate({
      titulo: cleanTitle,
      fechaMs: parsedMs,
      fijo,
      icono,
    });
  };

  return (
    <div className="flex flex-col gap-5">
      {/* Lista de próximos eventos e hitos */}
      <section className="flex flex-col gap-3">
        {isLoading ? (
          <div className="flex flex-col gap-3">
            {[1, 2].map((k) => (
              <div key={k} className="hig-card flex flex-col gap-3 p-4">
                <div className="h-5 w-40 animate-pulse rounded bg-[var(--hig-fill)]" />
                <div className="grid grid-cols-4 gap-2">
                  {[1, 2, 3, 4].map((c) => (
                    <div
                      key={c}
                      className="h-14 animate-pulse rounded-xl bg-[var(--hig-fill-subtle)]"
                    />
                  ))}
                </div>
              </div>
            ))}
          </div>
        ) : (
          eventos.map((ev, idx) => {
            const diffMs = ev.fechaMs - nowMs;
            const isPast = diffMs < 0;
            const parts = splitCountdownDuration(diffMs);
            const isNext = !isPast && idx === 0;
            const iconCfg = getEventIconConfig(
              ev.icono,
              ev.isSystemBirthday ? "cake" : "calendar"
            );
            const EventIcon = iconCfg.Icon;

            return (
              <article
                key={`${ev.isSystemBirthday ? "sys" : "db"}-${ev.id}`}
                className={`hig-card flex flex-col gap-3 p-4 ${
                  isNext ? "ring-2 ring-[var(--hig-pink)]/45" : ""
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span
                      className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px] ${iconCfg.tintClass}`}
                    >
                      <EventIcon className="h-5 w-5" />
                    </span>

                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <h3 className="truncate text-[16px] font-bold text-[var(--hig-label)]">
                          {ev.titulo}
                        </h3>
                        {ev.fijo && (
                          <span className="inline-flex items-center gap-0.5 rounded-full bg-[var(--hig-fill)] px-2 py-0.5 text-[10px] font-bold tracking-wide text-[var(--hig-label-secondary)] uppercase">
                            <Repeat className="h-2.5 w-2.5" />
                            Anual
                          </span>
                        )}
                      </div>
                      <p className="text-[12px] text-[var(--hig-label-secondary)]">
                        {formatEventDateLabel(ev.fechaMs)}
                        {isPast ? " · Ya pasó" : isNext ? " · Próximo" : ""}
                      </p>
                    </div>
                  </div>

                  {/* Borrado solo para eventos no fijos */}
                  {!ev.fijo && !ev.isSystemBirthday && (
                    <button
                      type="button"
                      onClick={() => setDeletingEvento(ev)}
                      aria-label={`Eliminar evento ${ev.titulo}`}
                      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-[var(--hig-red)]/75 transition hover:bg-[var(--hig-red)]/10 hover:text-[var(--hig-red)] active:scale-95"
                    >
                      <Trash2 className="h-[17px] w-[17px]" />
                    </button>
                  )}
                </div>

                {/* Cuenta atrás en tabular-nums */}
                <div className="grid grid-cols-4 gap-2">
                  {[
                    { value: String(parts.days), label: "Días" },
                    { value: pad2(parts.hours), label: "Horas" },
                    { value: pad2(parts.minutes), label: "Min" },
                    { value: pad2(parts.seconds), label: "Seg" },
                  ].map((unit) => (
                    <div
                      key={unit.label}
                      className="flex flex-col items-center rounded-[12px] bg-[var(--hig-fill-subtle)] py-2"
                    >
                      <span className="tabular-nums text-[20px] leading-tight font-bold text-[var(--hig-label)]">
                        {unit.value}
                      </span>
                      <span className="mt-0.5 text-[10px] font-semibold tracking-wider text-[var(--hig-label-secondary)] uppercase">
                        {unit.label}
                      </span>
                    </div>
                  ))}
                </div>
              </article>
            );
          })
        )}
      </section>

      {/* Acceso discreto a Cartera de Viaje si el regalo ya fue canjeado */}
      {settings.gift_claimed && (
        <section className="flex flex-col gap-2">
          <div className="flex items-center gap-1.5 px-1">
            <Plane className="h-3.5 w-3.5 text-[var(--hig-label-secondary)]" />
            <h2 className="text-[12px] font-semibold tracking-wider text-[var(--hig-label-secondary)] uppercase">
              Próximo gran viaje
            </h2>
          </div>

          <button
            type="button"
            onClick={() => navigate("/viaje")}
            className="hig-card flex min-h-[60px] w-full items-center gap-3 px-4 py-3 text-left transition active:bg-[var(--hig-fill-subtle)]"
          >
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px] bg-[#C81E2B]/15 text-[#C81E2B] dark:text-[#FF5E57]">
              <Plane className="h-5 w-5" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-[15px] font-semibold text-[var(--hig-label)]">
                Cartera de Viaje · Rumanía
              </p>
              <p className="tabular-nums text-[12px] text-[var(--hig-label-secondary)]">
                Billetes Iryo, vuelos y Apple Wallet · 28 dic – 7 ene
              </p>
            </div>
            <ChevronRight className="h-4 w-4 shrink-0 text-[var(--hig-label-tertiary)]" />
          </button>
        </section>
      )}

      {/* Archivo de nuestra historia (legacy) */}
      <section className="flex flex-col gap-2">
        <div className="flex items-center gap-1.5 px-1">
          <Archive className="h-3.5 w-3.5 text-[var(--hig-label-secondary)]" />
          <h2 className="text-[12px] font-semibold tracking-wider text-[var(--hig-label-secondary)] uppercase">
            Archivo de nuestra historia
          </h2>
        </div>

        <div className="hig-card divide-y divide-[var(--hig-separator)] overflow-hidden">
          {settings.anniversary_archived && (
            <button
              type="button"
              onClick={() => {
                const go = () => navigate("/dia-especial");
                const reducedMotion = window.matchMedia?.(
                  "(prefers-reduced-motion: reduce)"
                ).matches;
                const docWithVT = document as Document & {
                  startViewTransition?: (cb: () => void) => unknown;
                };
                if (
                  typeof docWithVT.startViewTransition === "function" &&
                  !reducedMotion
                ) {
                  try {
                    docWithVT.startViewTransition(go);
                    return;
                  } catch {}
                }
                go();
              }}
              className="flex min-h-[58px] w-full items-center gap-3 px-4 py-3 text-left transition active:bg-[var(--hig-fill-subtle)]"
            >
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px] bg-[var(--hig-pink-soft)] text-[var(--hig-pink)]">
                <Heart className="h-5 w-5 fill-current" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-[15px] font-semibold text-[var(--hig-label)]">
                  Primer Aniversario
                </p>
                <p className="tabular-nums text-[12px] text-[var(--hig-label-secondary)]">
                  19 dic 2026 · 8 regalos y nuestros recuerdos
                </p>
              </div>
              <ChevronRight className="h-4 w-4 shrink-0 text-[var(--hig-label-tertiary)]" />
            </button>
          )}

          <a
            href={assetUrl("legacy/kms.html")}
            className="flex min-h-[58px] items-center gap-3 px-4 py-3 transition active:bg-[var(--hig-fill-subtle)]"
          >
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px] bg-[var(--hig-accent-soft)] text-[var(--hig-accent)]">
              <MapPin className="h-5 w-5" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-[15px] font-semibold text-[var(--hig-label)]">
                Calculadora de kilómetros
              </p>
              <p className="text-[12px] text-[var(--hig-label-secondary)]">
                Recuerdo de nuestros viajes a distancia
              </p>
            </div>
            <ChevronRight className="h-4 w-4 shrink-0 text-[var(--hig-label-tertiary)]" />
          </a>

          <a
            href={assetUrl("legacy/regalo.html")}
            className="flex min-h-[58px] items-center gap-3 px-4 py-3 transition active:bg-[var(--hig-fill-subtle)]"
          >
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px] bg-[var(--hig-pink-soft)] text-[var(--hig-pink)]">
              <Gift className="h-5 w-5" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-[15px] font-semibold text-[var(--hig-label)]">
                La pregunta original
              </p>
              <p className="text-[12px] text-[var(--hig-label-secondary)]">
                Donde empezó todo
              </p>
            </div>
            <ChevronRight className="h-4 w-4 shrink-0 text-[var(--hig-label-tertiary)]" />
          </a>
        </div>
      </section>

      {/* Drawer: Nuevo evento */}
      <HigDrawer
        open={addOpen}
        onOpenChange={onAddOpenChange}
        title="Nuevo evento"
        description="Añade una fecha especial con cuenta atrás"
        footer={
          <button
            type="submit"
            form="evento-create-form"
            disabled={createEventoMutation.isPending}
            className="min-h-[50px] w-full rounded-[14px] bg-[var(--hig-accent)] px-4 text-[16px] font-semibold text-white transition active:scale-[0.985] disabled:opacity-60"
          >
            {createEventoMutation.isPending ? "Guardando..." : "Guardar fecha"}
          </button>
        }
      >
        <form
          id="evento-create-form"
          onSubmit={handleSubmit}
          className="flex flex-col gap-4"
        >
          <div className="flex flex-col gap-1.5">
            <label
              htmlFor="evento-titulo"
              className="text-[13px] font-semibold text-[var(--hig-label-secondary)]"
            >
              Nombre del evento
            </label>
            <input
              id="evento-titulo"
              type="text"
              value={titulo}
              onChange={(e) => setTitulo(e.target.value)}
              placeholder="Ej. Escapada a Roma, Aniversario..."
              autoComplete="off"
              className="min-h-[48px] w-full rounded-[12px] border border-[var(--hig-border)] bg-[var(--hig-fill-subtle)] px-3.5 text-[16px] text-[var(--hig-label)] placeholder:text-[var(--hig-label-tertiary)]"
            />
          </div>

          <div className="flex flex-col gap-2">
            <span className="text-[13px] font-semibold text-[var(--hig-label-secondary)]">
              Icono
            </span>
            <div className="grid grid-cols-4 gap-2">
              {EVENT_ICONS.map(({ id, label, Icon, tintClass }) => {
                const selected = icono === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setIcono(id)}
                    className={`flex min-h-[62px] flex-col items-center justify-center gap-1 rounded-[13px] border px-1.5 py-2 transition active:scale-95 ${
                      selected
                        ? "border-[var(--hig-accent)] bg-[var(--hig-accent-soft)]"
                        : "border-[var(--hig-border)] bg-[var(--hig-fill-subtle)]"
                    }`}
                  >
                    <span
                      className={`flex h-8 w-8 items-center justify-center rounded-[9px] ${tintClass}`}
                    >
                      <Icon className="h-4 w-4" />
                    </span>
                    <span className="max-w-full truncate text-[10px] font-semibold text-[var(--hig-label-secondary)]">
                      {label}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <label
              htmlFor="evento-fecha"
              className="text-[13px] font-semibold text-[var(--hig-label-secondary)]"
            >
              Fecha y hora
            </label>
            <input
              id="evento-fecha"
              type="datetime-local"
              value={fechaInput}
              onChange={(e) => setFechaInput(e.target.value)}
              className="tabular-nums min-h-[48px] w-full rounded-[12px] border border-[var(--hig-border)] bg-[var(--hig-fill-subtle)] px-3.5 text-[16px] text-[var(--hig-label)]"
            />
          </div>

          <label className="flex min-h-[54px] cursor-pointer items-center justify-between gap-3 rounded-[14px] border border-[var(--hig-border)] bg-[var(--hig-fill-subtle)] px-3.5 py-2.5">
            <div className="min-w-0">
              <p className="text-[15px] font-semibold text-[var(--hig-label)]">
                Repetir cada año
              </p>
              <p className="text-[12px] text-[var(--hig-label-secondary)]">
                Se proyecta automáticamente al año siguiente
              </p>
            </div>
            <input
              type="checkbox"
              checked={fijo}
              onChange={(e) => setFijo(e.target.checked)}
              className="sr-only"
            />
            <span
              aria-hidden="true"
              className={`relative inline-flex h-[31px] w-[51px] shrink-0 items-center rounded-full transition-colors ${
                fijo ? "bg-[var(--hig-green)]" : "bg-[var(--hig-fill-strong)]"
              }`}
            >
              <span
                className={`inline-block h-[27px] w-[27px] rounded-full bg-white shadow transition-transform ${
                  fijo ? "translate-x-[22px]" : "translate-x-[2px]"
                }`}
              />
            </span>
          </label>
        </form>
      </HigDrawer>

      {/* Confirmación borrado */}
      <ConfirmDrawer
        open={Boolean(deletingEvento)}
        onOpenChange={(open) => {
          if (!open) setDeletingEvento(null);
        }}
        title="Eliminar evento"
        description={`¿Seguro que quieres eliminar "${deletingEvento?.titulo ?? ""}"?`}
        confirmLabel="Eliminar evento"
        loading={deleteEventoMutation.isPending}
        onConfirm={() => {
          if (deletingEvento) deleteEventoMutation.mutate(deletingEvento.id);
        }}
      />
    </div>
  );
}

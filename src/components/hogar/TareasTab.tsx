import { useMemo, useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Check,
  CheckCircle2,
  ChevronDown,
  ClipboardList,
  Plus,
  RefreshCw,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "../../context/AuthContext";
import { supabase, type PlayerDbName } from "../../lib/supabase";
import { HigDrawer } from "../HigDrawer";
import { ConfirmDrawer } from "../ConfirmDrawer";
import {
  getRoutineStatus,
  RUTINA_ICONS,
  type RecadoItem,
  type TareaHogar,
} from "./hogarTypes";

interface TareasTabProps {
  addOpen: boolean;
  onAddOpenChange: (open: boolean) => void;
}

const FREQ_PRESETS = [1, 3, 7, 14, 30] as const;

async function fetchRutinas(): Promise<TareaHogar[]> {
  const { data, error } = await supabase
    .from("tareas_hogar")
    .select("*")
    .order("created_at", { ascending: true });
  if (error) throw error;
  return (data as TareaHogar[]) ?? [];
}

async function fetchAllRecados(): Promise<RecadoItem[]> {
  const { data, error } = await supabase
    .from("recados")
    .select("*")
    .order("id", { ascending: true });
  if (error) throw error;
  return (data as RecadoItem[]) ?? [];
}

export function TareasTab({ addOpen, onAddOpenChange }: TareasTabProps) {
  const queryClient = useQueryClient();
  const { playerDbName } = useAuth();
  const activeAuthor: PlayerDbName = playerDbName ?? "Angel";

  const { data: rutinas = [], isLoading: loadingRutinas } = useQuery({
    queryKey: ["tareas_hogar"],
    queryFn: fetchRutinas,
  });

  const { data: recados = [], isLoading: loadingRecados } = useQuery({
    queryKey: ["recados"],
    queryFn: fetchAllRecados,
  });

  const [completedExpanded, setCompletedExpanded] = useState(false);

  // Estado formulario crear Rutina / Recado
  const [createType, setCreateType] = useState<"rutina" | "recado">("rutina");
  const [rutinaTitulo, setRutinaTitulo] = useState("");
  const [rutinaIcono, setRutinaIcono] = useState<string>(RUTINA_ICONS[0]);
  const [rutinaDias, setRutinaDias] = useState("7");

  const [recadoTexto, setRecadoTexto] = useState("");
  const [recadoPersona, setRecadoPersona] = useState<PlayerDbName>(activeAuthor);

  // Confirmación borrado
  const [deletingTarget, setDeletingTarget] = useState<
    | { kind: "rutina"; item: TareaHogar }
    | { kind: "recado"; item: RecadoItem }
    | null
  >(null);

  // Rutinas ordenadas por urgencia
  const sortedRutinas = useMemo(() => {
    return [...rutinas]
      .map((rutina) => ({ rutina, status: getRoutineStatus(rutina) }))
      .sort((a, b) => {
        if (a.status.priority !== b.status.priority) {
          return a.status.priority - b.status.priority;
        }
        if (b.status.ratio !== a.status.ratio) {
          return b.status.ratio - a.status.ratio;
        }
        return a.rutina.titulo.localeCompare(b.rutina.titulo, "es");
      });
  }, [rutinas]);

  const pendingRecados = useMemo(
    () => recados.filter((r) => !r.completado),
    [recados]
  );
  const completedRecados = useMemo(
    () => recados.filter((r) => r.completado),
    [recados]
  );

  // Optimistic: marcar rutina como hecha
  const markRoutineDoneMutation = useMutation({
    mutationFn: async ({
      id,
      nowIso,
      autor,
    }: {
      id: number | string;
      nowIso: string;
      autor: PlayerDbName;
      titulo: string;
    }) => {
      const { error } = await supabase
        .from("tareas_hogar")
        .update({ ultima_vez: nowIso, ultimo_autor: autor })
        .eq("id", id);
      if (error) throw error;
    },
    onMutate: async ({ id, nowIso, autor }) => {
      await queryClient.cancelQueries({ queryKey: ["tareas_hogar"] });
      const previous = queryClient.getQueryData<TareaHogar[]>(["tareas_hogar"]);
      queryClient.setQueryData<TareaHogar[]>(["tareas_hogar"], (old = []) =>
        old.map((r) =>
          String(r.id) === String(id)
            ? { ...r, ultima_vez: nowIso, ultimo_autor: autor }
            : r
        )
      );
      return { previous };
    },
    onError: (_err, _vars, ctx) => {
      if (ctx?.previous) {
        queryClient.setQueryData(["tareas_hogar"], ctx.previous);
      }
      toast.error("No se pudo actualizar la rutina");
    },
    onSuccess: (_data, vars) => {
      toast.success(`"${vars.titulo}" marcada como hecha`);
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ["tareas_hogar"] });
    },
  });

  // Optimistic: completar/reabrir recado puntual (sincronizado con HoyPage)
  const toggleRecadoMutation = useMutation({
    mutationFn: async ({
      id,
      completado,
    }: {
      id: number;
      completado: boolean;
    }) => {
      const { error } = await supabase
        .from("recados")
        .update({ completado })
        .eq("id", id);
      if (error) throw error;
    },
    onMutate: async ({ id, completado }) => {
      await Promise.all([
        queryClient.cancelQueries({ queryKey: ["recados"] }),
        queryClient.cancelQueries({ queryKey: ["recados", "pending"] }),
      ]);
      const prevAll = queryClient.getQueryData<RecadoItem[]>(["recados"]);
      const prevPending = queryClient.getQueryData<RecadoItem[]>([
        "recados",
        "pending",
      ]);

      queryClient.setQueryData<RecadoItem[]>(["recados"], (old = []) =>
        old.map((r) => (r.id === id ? { ...r, completado } : r))
      );

      queryClient.setQueryData<RecadoItem[]>(
        ["recados", "pending"],
        (old = []) => {
          if (completado) {
            return old.filter((r) => r.id !== id);
          }
          const found = prevAll?.find((r) => r.id === id);
          if (!found || old.some((r) => r.id === id)) return old;
          return [...old, { ...found, completado: false }];
        }
      );

      return { prevAll, prevPending };
    },
    onError: (_err, _vars, ctx) => {
      if (ctx?.prevAll) queryClient.setQueryData(["recados"], ctx.prevAll);
      if (ctx?.prevPending) {
        queryClient.setQueryData(["recados", "pending"], ctx.prevPending);
      }
      toast.error("No se pudo actualizar el recado");
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ["recados"] });
      queryClient.invalidateQueries({ queryKey: ["recados", "pending"] });
    },
  });

  // Crear rutina
  const createRutinaMutation = useMutation({
    mutationFn: async (payload: {
      titulo: string;
      icono: string;
      frecuencia_dias: number;
    }) => {
      const { data, error } = await supabase
        .from("tareas_hogar")
        .insert([
          {
            titulo: payload.titulo,
            icono: payload.icono,
            frecuencia_dias: payload.frecuencia_dias,
            ultima_vez: null,
            ultimo_autor: null,
          },
        ])
        .select()
        .single();
      if (error) throw error;
      return data as TareaHogar;
    },
    onSuccess: (created) => {
      queryClient.setQueryData<TareaHogar[]>(["tareas_hogar"], (old = []) =>
        old.some((r) => String(r.id) === String(created.id))
          ? old
          : [...old, created]
      );
      setRutinaTitulo("");
      setRutinaDias("7");
      onAddOpenChange(false);
      toast.success(`Rutina "${created.titulo}" creada`);
    },
    onError: () => {
      toast.error("No se pudo crear la rutina");
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ["tareas_hogar"] });
    },
  });

  // Crear recado puntual
  const createRecadoMutation = useMutation({
    mutationFn: async (payload: { texto: string; nombre: PlayerDbName }) => {
      const { data, error } = await supabase
        .from("recados")
        .insert([
          {
            nombre: payload.nombre,
            texto: payload.texto,
            completado: false,
          },
        ])
        .select()
        .single();
      if (error) throw error;
      return data as RecadoItem;
    },
    onSuccess: (created) => {
      queryClient.setQueryData<RecadoItem[]>(["recados"], (old = []) =>
        old.some((r) => r.id === created.id) ? old : [...old, created]
      );
      setRecadoTexto("");
      onAddOpenChange(false);
      toast.success("Recado añadido");
    },
    onError: () => {
      toast.error("No se pudo guardar el recado");
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ["recados"] });
      queryClient.invalidateQueries({ queryKey: ["recados", "pending"] });
    },
  });

  // Eliminar rutina o recado
  const deleteMutation = useMutation({
    mutationFn: async (
      target:
        | { kind: "rutina"; item: TareaHogar }
        | { kind: "recado"; item: RecadoItem }
    ) => {
      const table = target.kind === "rutina" ? "tareas_hogar" : "recados";
      const { error } = await supabase
        .from(table)
        .delete()
        .eq("id", target.item.id);
      if (error) throw error;
    },
    onSuccess: (_data, target) => {
      setDeletingTarget(null);
      toast.success(
        target.kind === "rutina" ? "Rutina eliminada" : "Recado eliminado"
      );
    },
    onError: () => {
      toast.error("No se pudo eliminar");
    },
    onSettled: (_d, _e, target) => {
      if (target.kind === "rutina") {
        queryClient.invalidateQueries({ queryKey: ["tareas_hogar"] });
      } else {
        queryClient.invalidateQueries({ queryKey: ["recados"] });
        queryClient.invalidateQueries({ queryKey: ["recados", "pending"] });
      }
    },
  });

  const handleSubmitCreate = (e: FormEvent) => {
    e.preventDefault();
    if (createType === "rutina") {
      const clean = rutinaTitulo.trim();
      const freq = Math.max(1, Math.min(365, Math.round(Number(rutinaDias) || 7)));
      if (!clean) {
        toast.error("Escribe el nombre de la rutina");
        return;
      }
      createRutinaMutation.mutate({
        titulo: clean,
        icono: rutinaIcono,
        frecuencia_dias: freq,
      });
      return;
    }

    const clean = recadoTexto.trim();
    if (!clean) {
      toast.error("Escribe el recado");
      return;
    }
    createRecadoMutation.mutate({
      texto: clean,
      nombre: recadoPersona,
    });
  };

  const isCreating =
    createRutinaMutation.isPending || createRecadoMutation.isPending;

  return (
    <div className="flex flex-col gap-5">
      {/* Bloque 1: Rutinas de casa */}
      <section className="flex flex-col gap-2">
        <div className="flex items-center justify-between px-1">
          <h2 className="text-[12px] font-semibold tracking-wider text-[var(--hig-label-secondary)] uppercase">
            Rutinas de casa
          </h2>
          <span className="tabular-nums text-[12px] text-[var(--hig-label-tertiary)]">
            {sortedRutinas.length}
          </span>
        </div>

        {loadingRutinas ? (
          <div className="hig-card flex flex-col gap-3 p-4">
            <div className="h-14 w-full animate-pulse rounded-xl bg-[var(--hig-fill-subtle)]" />
            <div className="h-14 w-full animate-pulse rounded-xl bg-[var(--hig-fill-subtle)]" />
          </div>
        ) : sortedRutinas.length === 0 ? (
          <div className="hig-card flex flex-col items-center gap-2 px-5 py-7 text-center">
            <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[var(--hig-accent-soft)] text-[var(--hig-accent)]">
              <RefreshCw className="h-5 w-5" />
            </span>
            <p className="text-[15px] font-semibold text-[var(--hig-label)]">
              Sin rutinas todavía
            </p>
            <p className="max-w-[260px] text-[13px] text-[var(--hig-label-secondary)]">
              Crea tareas periódicas (poner lavadora, limpiar baño, regar plantas) para ver cuándo toca cada una.
            </p>
            <button
              type="button"
              onClick={() => {
                setCreateType("rutina");
                onAddOpenChange(true);
              }}
              className="mt-1 inline-flex min-h-[40px] items-center gap-1.5 rounded-full bg-[var(--hig-accent)] px-4 text-[13px] font-semibold text-white active:scale-[0.97]"
            >
              <Plus className="h-4 w-4 stroke-[2.4]" />
              <span>Crear rutina</span>
            </button>
          </div>
        ) : (
          <div className="hig-card divide-y divide-[var(--hig-separator)] overflow-hidden">
            {sortedRutinas.map(({ rutina, status }) => {
              const badgeClasses =
                status.level === "due"
                  ? "bg-[var(--hig-red)]/14 text-[var(--hig-red)]"
                  : status.level === "soon"
                  ? "bg-[var(--hig-orange)]/16 text-[#C93400] dark:text-[#FF9F0A]"
                  : "bg-[var(--hig-green)]/15 text-[#248A3D] dark:text-[#30D158]";

              const dotClasses =
                status.level === "due"
                  ? "bg-[var(--hig-red)]"
                  : status.level === "soon"
                  ? "bg-[var(--hig-orange)]"
                  : "bg-[var(--hig-green)]";

              return (
                <div
                  key={rutina.id}
                  className="flex items-center gap-3 px-3.5 py-3"
                >
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[13px] bg-[var(--hig-fill-subtle)] text-[22px]">
                    {rutina.icono || "✨"}
                  </span>

                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <p className="truncate text-[15px] font-semibold text-[var(--hig-label)]">
                        {rutina.titulo}
                      </p>
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ${badgeClasses}`}
                      >
                        <span className={`h-1.5 w-1.5 rounded-full ${dotClasses}`} />
                        {status.badgeText}
                      </span>
                    </div>
                    <p className="mt-0.5 truncate text-[12px] text-[var(--hig-label-secondary)]">
                      {status.subtitleText}
                      {rutina.ultima_vez
                        ? ` · Cada ${rutina.frecuencia_dias}d`
                        : ""}
                    </p>
                  </div>

                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      onClick={() =>
                        markRoutineDoneMutation.mutate({
                          id: rutina.id,
                          nowIso: new Date().toISOString(),
                          autor: activeAuthor,
                          titulo: rutina.titulo,
                        })
                      }
                      className="inline-flex min-h-[38px] items-center gap-1 rounded-full bg-[var(--hig-accent-soft)] px-3 text-[13px] font-semibold text-[var(--hig-accent)] transition active:scale-95"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5 stroke-[2.3]" />
                      <span>Hecho</span>
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        setDeletingTarget({ kind: "rutina", item: rutina })
                      }
                      aria-label={`Eliminar rutina ${rutina.titulo}`}
                      className="flex h-10 w-9 items-center justify-center rounded-xl text-[var(--hig-label-tertiary)] active:text-[var(--hig-red)]"
                    >
                      <Trash2 className="h-[17px] w-[17px]" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Bloque 2: Recados puntuales (sincronizado con Hoy) */}
      <section className="flex flex-col gap-2">
        <div className="flex items-center justify-between px-1">
          <h2 className="text-[12px] font-semibold tracking-wider text-[var(--hig-label-secondary)] uppercase">
            Recados puntuales
          </h2>
          <span className="tabular-nums text-[12px] text-[var(--hig-label-tertiary)]">
            {pendingRecados.length}{" "}
            {pendingRecados.length === 1 ? "pendiente" : "pendientes"}
          </span>
        </div>

        {loadingRecados ? (
          <div className="hig-card flex flex-col gap-3 p-4">
            <div className="h-11 w-full animate-pulse rounded-xl bg-[var(--hig-fill-subtle)]" />
          </div>
        ) : pendingRecados.length === 0 ? (
          <div className="hig-card flex items-center justify-between gap-3 px-4 py-4">
            <div className="flex items-center gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--hig-green)]/15 text-[var(--hig-green)]">
                <ClipboardList className="h-5 w-5" />
              </span>
              <div>
                <p className="text-[15px] font-semibold text-[var(--hig-label)]">
                  Todo al día
                </p>
                <p className="text-[13px] text-[var(--hig-label-secondary)]">
                  No hay recados puntuales pendientes
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                setCreateType("recado");
                setRecadoPersona(activeAuthor);
                onAddOpenChange(true);
              }}
              className="inline-flex min-h-[38px] shrink-0 items-center gap-1 rounded-full bg-[var(--hig-fill)] px-3 text-[13px] font-semibold text-[var(--hig-accent)] active:scale-95"
            >
              <Plus className="h-4 w-4 stroke-[2.3]" />
              <span>Recado</span>
            </button>
          </div>
        ) : (
          <div className="hig-card divide-y divide-[var(--hig-separator)] overflow-hidden">
            {pendingRecados.map((recado) => {
              const isLily = recado.nombre.toLowerCase() === "lily";
              return (
                <div
                  key={recado.id}
                  className="flex min-h-[52px] items-center gap-2 pr-2 pl-3"
                >
                  <button
                    type="button"
                    onClick={() =>
                      toggleRecadoMutation.mutate({
                        id: recado.id,
                        completado: true,
                      })
                    }
                    className="flex min-h-[48px] min-w-0 flex-1 items-center gap-3 py-2 text-left active:opacity-65"
                    aria-label={`Completar recado ${recado.texto}`}
                  >
                    <span className="flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded-full border-2 border-[var(--hig-label-tertiary)]" />
                    <div className="min-w-0 flex-1">
                      <p className="text-[15px] leading-snug font-medium text-[var(--hig-label)]">
                        {recado.texto}
                      </p>
                      <span
                        className={`mt-1 inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                          isLily
                            ? "bg-[var(--hig-pink-soft)] text-[var(--hig-pink)]"
                            : "bg-[var(--hig-accent-soft)] text-[var(--hig-accent)]"
                        }`}
                      >
                        {isLily ? "Lily" : "Angel"}
                      </span>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      setDeletingTarget({ kind: "recado", item: recado })
                    }
                    aria-label={`Eliminar recado ${recado.texto}`}
                    className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-[var(--hig-label-tertiary)] active:text-[var(--hig-red)]"
                  >
                    <Trash2 className="h-[17px] w-[17px]" />
                  </button>
                </div>
              );
            })}
          </div>
        )}

        {/* Recados completados (colapsable) */}
        {completedRecados.length > 0 && (
          <div className="hig-card overflow-hidden">
            <button
              type="button"
              onClick={() => setCompletedExpanded((v) => !v)}
              className="flex min-h-[46px] w-full items-center justify-between px-3.5 py-2 text-left"
              aria-expanded={completedExpanded}
            >
              <span className="flex items-center gap-2 text-[14px] font-semibold text-[var(--hig-label-secondary)]">
                <ChevronDown
                  className={`h-4 w-4 transition-transform ${
                    completedExpanded ? "rotate-0" : "-rotate-90"
                  }`}
                />
                <span>Completados</span>
                <span className="tabular-nums rounded-full bg-[var(--hig-fill)] px-2 py-0.5 text-[12px]">
                  {completedRecados.length}
                </span>
              </span>
            </button>

            {completedExpanded && (
              <div className="divide-y divide-[var(--hig-separator)] border-t border-[var(--hig-separator)]">
                {completedRecados.map((recado) => (
                  <div
                    key={recado.id}
                    className="flex min-h-[48px] items-center gap-2 pr-2 pl-3"
                  >
                    <button
                      type="button"
                      onClick={() =>
                        toggleRecadoMutation.mutate({
                          id: recado.id,
                          completado: false,
                        })
                      }
                      className="flex min-h-[44px] min-w-0 flex-1 items-center gap-3 py-1.5 text-left active:opacity-65"
                      aria-label={`Reabrir recado ${recado.texto}`}
                    >
                      <span className="flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded-full bg-[var(--hig-green)] text-white">
                        <Check className="h-3.5 w-3.5 stroke-[2.75]" />
                      </span>
                      <span className="truncate text-[14px] text-[var(--hig-label-secondary)] line-through">
                        {recado.texto}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        setDeletingTarget({ kind: "recado", item: recado })
                      }
                      aria-label={`Eliminar recado ${recado.texto}`}
                      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-[var(--hig-label-tertiary)] active:text-[var(--hig-red)]"
                    >
                      <Trash2 className="h-[17px] w-[17px]" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </section>

      {/* Drawer: Crear Rutina o Recado puntual */}
      <HigDrawer
        open={addOpen}
        onOpenChange={onAddOpenChange}
        title={createType === "rutina" ? "Nueva rutina" : "Nuevo recado"}
        description="Crea una rutina periódica del hogar o un recado puntual"
        footer={
          <button
            type="submit"
            form="tarea-create-form"
            disabled={isCreating}
            className="min-h-[50px] w-full rounded-[14px] bg-[var(--hig-accent)] px-4 text-[16px] font-semibold text-white transition active:scale-[0.985] disabled:opacity-60"
          >
            {isCreating
              ? "Guardando..."
              : createType === "rutina"
              ? "Guardar rutina"
              : "Añadir recado"}
          </button>
        }
      >
        <form
          id="tarea-create-form"
          onSubmit={handleSubmitCreate}
          className="flex flex-col gap-4"
        >
          {/* Selector Rutina vs Recado puntual */}
          <div className="grid grid-cols-2 gap-1 rounded-[10px] bg-[var(--hig-fill)] p-[3px]">
            <button
              type="button"
              onClick={() => setCreateType("rutina")}
              className={`min-h-[38px] rounded-[8px] text-[13px] font-semibold transition ${
                createType === "rutina"
                  ? "bg-[var(--hig-surface)] text-[var(--hig-label)] shadow-sm"
                  : "text-[var(--hig-label-secondary)]"
              }`}
            >
              Rutina periódica
            </button>
            <button
              type="button"
              onClick={() => {
                setCreateType("recado");
                setRecadoPersona(activeAuthor);
              }}
              className={`min-h-[38px] rounded-[8px] text-[13px] font-semibold transition ${
                createType === "recado"
                  ? "bg-[var(--hig-surface)] text-[var(--hig-label)] shadow-sm"
                  : "text-[var(--hig-label-secondary)]"
              }`}
            >
              Recado puntual
            </button>
          </div>

          {createType === "rutina" ? (
            <>
              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="rutina-titulo"
                  className="text-[13px] font-semibold text-[var(--hig-label-secondary)]"
                >
                  Nombre de la rutina
                </label>
                <input
                  id="rutina-titulo"
                  type="text"
                  value={rutinaTitulo}
                  onChange={(e) => setRutinaTitulo(e.target.value)}
                  placeholder="Ej. Cambiar sábanas, Poner lavadora..."
                  autoComplete="off"
                  className="min-h-[48px] w-full rounded-[12px] border border-[var(--hig-border)] bg-[var(--hig-fill-subtle)] px-3.5 text-[16px] text-[var(--hig-label)] placeholder:text-[var(--hig-label-tertiary)]"
                />
              </div>

              <div className="flex flex-col gap-2">
                <span className="text-[13px] font-semibold text-[var(--hig-label-secondary)]">
                  Icono
                </span>
                <div className="grid grid-cols-5 gap-2">
                  {RUTINA_ICONS.map((emoji) => (
                    <button
                      key={emoji}
                      type="button"
                      onClick={() => setRutinaIcono(emoji)}
                      className={`flex min-h-[46px] items-center justify-center rounded-[12px] border text-[22px] transition active:scale-95 ${
                        rutinaIcono === emoji
                          ? "border-[var(--hig-accent)] bg-[var(--hig-accent-soft)]"
                          : "border-[var(--hig-border)] bg-[var(--hig-fill-subtle)]"
                      }`}
                    >
                      {emoji}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex flex-col gap-2">
                <label
                  htmlFor="rutina-dias"
                  className="text-[13px] font-semibold text-[var(--hig-label-secondary)]"
                >
                  Frecuencia (cada cuántos días)
                </label>
                <div className="flex flex-wrap gap-2">
                  {FREQ_PRESETS.map((d) => {
                    const active = Number(rutinaDias) === d;
                    return (
                      <button
                        key={d}
                        type="button"
                        onClick={() => setRutinaDias(String(d))}
                        className={`tabular-nums min-h-[38px] rounded-full border px-3.5 text-[13px] font-semibold transition ${
                          active
                            ? "border-[var(--hig-accent)] bg-[var(--hig-accent-soft)] text-[var(--hig-accent)]"
                            : "border-[var(--hig-border)] bg-[var(--hig-fill-subtle)] text-[var(--hig-label)]"
                        }`}
                      >
                        {d === 1 ? "Diaria" : `${d} días`}
                      </button>
                    );
                  })}
                </div>
                <input
                  id="rutina-dias"
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={365}
                  value={rutinaDias}
                  onChange={(e) => setRutinaDias(e.target.value)}
                  className="tabular-nums min-h-[46px] w-full rounded-[12px] border border-[var(--hig-border)] bg-[var(--hig-fill-subtle)] px-3.5 text-[16px] text-[var(--hig-label)]"
                />
              </div>
            </>
          ) : (
            <>
              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="recado-texto"
                  className="text-[13px] font-semibold text-[var(--hig-label-secondary)]"
                >
                  ¿Qué hay que hacer?
                </label>
                <input
                  id="recado-texto"
                  type="text"
                  value={recadoTexto}
                  onChange={(e) => setRecadoTexto(e.target.value)}
                  placeholder="Ej. Recoger paquete, Llamar al fontanero..."
                  autoComplete="off"
                  className="min-h-[48px] w-full rounded-[12px] border border-[var(--hig-border)] bg-[var(--hig-fill-subtle)] px-3.5 text-[16px] text-[var(--hig-label)] placeholder:text-[var(--hig-label-tertiary)]"
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <span className="text-[13px] font-semibold text-[var(--hig-label-secondary)]">
                  Para
                </span>
                <div className="grid grid-cols-2 gap-2">
                  {(["Angel", "Lily"] as const).map((name) => {
                    const selected = recadoPersona === name;
                    return (
                      <button
                        key={name}
                        type="button"
                        onClick={() => setRecadoPersona(name)}
                        className={`min-h-[46px] rounded-[12px] border text-[15px] font-semibold transition active:scale-[0.98] ${
                          selected
                            ? name === "Lily"
                              ? "border-[var(--hig-pink)] bg-[var(--hig-pink-soft)] text-[var(--hig-pink)]"
                              : "border-[var(--hig-accent)] bg-[var(--hig-accent-soft)] text-[var(--hig-accent)]"
                            : "border-[var(--hig-border)] bg-[var(--hig-fill-subtle)] text-[var(--hig-label)]"
                        }`}
                      >
                        {name}
                      </button>
                    );
                  })}
                </div>
              </div>
            </>
          )}
        </form>
      </HigDrawer>

      {/* Confirmación de borrado */}
      <ConfirmDrawer
        open={Boolean(deletingTarget)}
        onOpenChange={(open) => {
          if (!open) setDeletingTarget(null);
        }}
        title={
          deletingTarget?.kind === "rutina"
            ? "Eliminar rutina"
            : "Eliminar recado"
        }
        description={
          deletingTarget?.kind === "rutina"
            ? `¿Seguro que quieres eliminar la rutina "${deletingTarget.item.titulo}"?`
            : `¿Seguro que quieres eliminar "${deletingTarget?.item.texto ?? ""}"?`
        }
        confirmLabel="Eliminar"
        loading={deleteMutation.isPending}
        onConfirm={() => {
          if (deletingTarget) deleteMutation.mutate(deletingTarget);
        }}
      />
    </div>
  );
}

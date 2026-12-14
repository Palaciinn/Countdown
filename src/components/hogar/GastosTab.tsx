import { useEffect, useMemo, useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ChevronLeft,
  ChevronRight,
  Plus,
  Repeat,
  Scale,
  Trash2,
  Wallet,
} from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "../../context/AuthContext";
import {
  supabase,
  toDbPlayerName,
  type PlayerDbName,
} from "../../lib/supabase";
import { HigDrawer } from "../HigDrawer";
import { ConfirmDrawer } from "../ConfirmDrawer";
import {
  formatCents,
  formatShortDate,
  GASTO_CATEGORIES,
  getGastoCategoryConfig,
  getMonthBounds,
  toIsoDateInput,
  type GastoRow,
  type TipoReparto,
} from "./hogarTypes";

interface GastosTabProps {
  addOpen: boolean;
  onAddOpenChange: (open: boolean) => void;
}

async function fetchMonthGastos(
  year: number,
  monthIndex: number
): Promise<GastoRow[]> {
  const { startIso, endIso } = getMonthBounds(year, monthIndex);
  const { data, error } = await supabase
    .from("gastos")
    .select("*")
    .gte("fecha", startIso)
    .lte("fecha", endIso)
    .order("fecha", { ascending: false })
    .order("created_at", { ascending: false });

  if (error) throw error;
  return (data as GastoRow[]) ?? [];
}

export function GastosTab({ addOpen, onAddOpenChange }: GastosTabProps) {
  const queryClient = useQueryClient();
  const { playerDbName } = useAuth();
  const activeAuthor: PlayerDbName = playerDbName ?? "Angel";

  const now = new Date();
  const [year, setYear] = useState(now.getFullYear());
  const [monthIndex, setMonthIndex] = useState(now.getMonth());

  const { label: monthLabel } = useMemo(
    () => getMonthBounds(year, monthIndex),
    [year, monthIndex]
  );

  const isCurrentMonth =
    year === now.getFullYear() && monthIndex === now.getMonth();

  const { data: gastos = [], isLoading } = useQuery({
    queryKey: ["gastos", year, monthIndex],
    queryFn: () => fetchMonthGastos(year, monthIndex),
  });

  // Estado formulario "Nuevo gasto"
  const [importeRaw, setImporteRaw] = useState("");
  const [concepto, setConcepto] = useState("");
  const [categoria, setCategoria] = useState<string>("Supermercado");
  const [pagadoPor, setPagadoPor] = useState<PlayerDbName>(activeAuthor);
  const [tipoReparto, setTipoReparto] = useState<TipoReparto>("mitad");
  const [esFijo, setEsFijo] = useState(false);
  const [fecha, setFecha] = useState(() => toIsoDateInput());

  // Confirmación borrado
  const [deletingGasto, setDeletingGasto] = useState<GastoRow | null>(null);

  // Al abrir el drawer, inicializa fecha dentro del mes visible y pagador activo
  useEffect(() => {
    if (!addOpen) return;
    setPagadoPor(activeAuthor);
    const today = new Date();
    const defaultDate =
      today.getFullYear() === year && today.getMonth() === monthIndex
        ? today
        : new Date(year, monthIndex, 1);
    setFecha(toIsoDateInput(defaultDate));
  }, [addOpen, activeAuthor, year, monthIndex]);

  // Cálculos exactos en céntimos
  const summary = useMemo(() => {
    let totalCents = 0;
    let angelPaidCents = 0;
    let lilyPaidCents = 0;
    let angelNetCents = 0; // >0 => Lily debe a Angel; <0 => Angel debe a Lily

    for (const g of gastos) {
      const cents = Math.round((Number(g.importe) || 0) * 100);
      totalCents += cents;

      const payer = toDbPlayerName(g.pagado_por) ?? "Angel";
      const split: TipoReparto =
        g.tipo_reparto === "todo_otro" ? "todo_otro" : "mitad";
      const owedCents = split === "todo_otro" ? cents : Math.round(cents / 2);

      if (payer === "Angel") {
        angelPaidCents += cents;
        angelNetCents += owedCents;
      } else {
        lilyPaidCents += cents;
        angelNetCents -= owedCents;
      }
    }

    return { totalCents, angelPaidCents, lilyPaidCents, angelNetCents };
  }, [gastos]);

  // Mutación crear gasto
  const addGastoMutation = useMutation({
    mutationFn: async (payload: {
      concepto: string;
      importe: number;
      categoria: string;
      pagado_por: PlayerDbName;
      tipo_reparto: TipoReparto;
      es_fijo: boolean;
      fecha: string;
    }) => {
      const { error } = await supabase.from("gastos").insert([payload]);
      if (error) throw error;
      return payload;
    },
    onSuccess: (saved) => {
      // Navegar al mes de la fecha guardada si es distinto
      const [fy, fm] = saved.fecha.split("-").map(Number);
      if (fy && fm) {
        setYear(fy);
        setMonthIndex(fm - 1);
      }
      queryClient.invalidateQueries({ queryKey: ["gastos"] });
      setImporteRaw("");
      setConcepto("");
      setTipoReparto("mitad");
      setEsFijo(false);
      onAddOpenChange(false);
      toast.success("Gasto guardado");
    },
    onError: () => {
      toast.error("No se pudo guardar el gasto");
    },
  });

  // Mutación eliminar gasto (optimista)
  const deleteGastoMutation = useMutation({
    mutationFn: async (id: number | string) => {
      const { error } = await supabase.from("gastos").delete().eq("id", id);
      if (error) throw error;
    },
    onMutate: async (id) => {
      await queryClient.cancelQueries({ queryKey: ["gastos", year, monthIndex] });
      const previous = queryClient.getQueryData<GastoRow[]>([
        "gastos",
        year,
        monthIndex,
      ]);
      queryClient.setQueryData<GastoRow[]>(
        ["gastos", year, monthIndex],
        (old = []) => old.filter((g) => String(g.id) !== String(id))
      );
      return { previous };
    },
    onError: (_err, _id, ctx) => {
      if (ctx?.previous) {
        queryClient.setQueryData(["gastos", year, monthIndex], ctx.previous);
      }
      toast.error("No se pudo eliminar el gasto");
    },
    onSuccess: () => {
      setDeletingGasto(null);
      toast.success("Gasto eliminado");
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ["gastos"] });
    },
  });

  const stepMonth = (delta: number) => {
    const next = new Date(year, monthIndex + delta, 1);
    setYear(next.getFullYear());
    setMonthIndex(next.getMonth());
  };

  const handleSubmitGasto = (e: FormEvent) => {
    e.preventDefault();
    const parsed = parseFloat(
      importeRaw.trim().replace(/\s+/g, "").replace(",", ".")
    );
    const cleanConcepto = concepto.trim();

    if (!Number.isFinite(parsed) || parsed <= 0) {
      toast.error("Introduce un importe válido mayor que 0");
      return;
    }
    if (!cleanConcepto) {
      toast.error("Escribe el concepto del gasto");
      return;
    }

    const importe = Math.round(parsed * 100) / 100;
    addGastoMutation.mutate({
      concepto: cleanConcepto,
      importe,
      categoria,
      pagado_por: pagadoPor,
      tipo_reparto: tipoReparto,
      es_fijo: esFijo,
      fecha: fecha || toIsoDateInput(),
    });
  };

  const balanceText =
    summary.angelNetCents > 0
      ? `Lily debe ${formatCents(summary.angelNetCents)} a Angel`
      : summary.angelNetCents < 0
      ? `Angel debe ${formatCents(-summary.angelNetCents)} a Lily`
      : "Estáis en paz";

  return (
    <div className="flex flex-col gap-4">
      {/* Selector de mes */}
      <div className="hig-card flex items-center justify-between gap-2 px-2 py-1.5">
        <button
          type="button"
          onClick={() => stepMonth(-1)}
          aria-label="Mes anterior"
          className="flex h-11 w-11 items-center justify-center rounded-xl text-[var(--hig-accent)] transition active:bg-[var(--hig-fill)]"
        >
          <ChevronLeft className="h-5 w-5" />
        </button>

        <div className="flex flex-col items-center">
          <span className="tabular-nums text-[16px] font-bold text-[var(--hig-label)]">
            {monthLabel}
          </span>
          {!isCurrentMonth && (
            <button
              type="button"
              onClick={() => {
                setYear(now.getFullYear());
                setMonthIndex(now.getMonth());
              }}
              className="text-[11px] font-semibold text-[var(--hig-accent)]"
            >
              Volver al mes actual
            </button>
          )}
        </div>

        <button
          type="button"
          onClick={() => stepMonth(1)}
          aria-label="Mes siguiente"
          className="flex h-11 w-11 items-center justify-center rounded-xl text-[var(--hig-accent)] transition active:bg-[var(--hig-fill)]"
        >
          <ChevronRight className="h-5 w-5" />
        </button>
      </div>

      {/* Tarjeta resumen del mes */}
      <section className="hig-card flex flex-col gap-3.5 p-4">
        <div className="flex items-start justify-between gap-2">
          <div>
            <p className="text-[12px] font-semibold tracking-wider text-[var(--hig-label-secondary)] uppercase">
              Total del hogar
            </p>
            <p className="tabular-nums mt-0.5 text-[30px] leading-tight font-bold tracking-tight text-[var(--hig-label)]">
              {formatCents(summary.totalCents)}
            </p>
          </div>
          <span className="tabular-nums rounded-full bg-[var(--hig-fill)] px-2.5 py-1 text-[12px] font-semibold text-[var(--hig-label-secondary)]">
            {gastos.length} {gastos.length === 1 ? "gasto" : "gastos"}
          </span>
        </div>

        {/* Pagado por cada uno */}
        <div className="grid grid-cols-2 gap-2.5">
          <div className="rounded-[12px] bg-[var(--hig-fill-subtle)] px-3 py-2.5">
            <p className="text-[12px] font-semibold text-[var(--hig-accent)]">
              Angel pagó
            </p>
            <p className="tabular-nums mt-0.5 text-[18px] font-bold text-[var(--hig-label)]">
              {formatCents(summary.angelPaidCents)}
            </p>
          </div>
          <div className="rounded-[12px] bg-[var(--hig-fill-subtle)] px-3 py-2.5">
            <p className="text-[12px] font-semibold text-[var(--hig-pink)]">
              Lily pagó
            </p>
            <p className="tabular-nums mt-0.5 text-[18px] font-bold text-[var(--hig-label)]">
              {formatCents(summary.lilyPaidCents)}
            </p>
          </div>
        </div>

        {/* Balance neto */}
        <div
          className={`flex items-center gap-2.5 rounded-[12px] px-3.5 py-2.5 ${
            summary.angelNetCents === 0
              ? "bg-[var(--hig-green)]/14 text-[#248A3D] dark:text-[#30D158]"
              : "bg-[var(--hig-accent-soft)] text-[var(--hig-accent)]"
          }`}
        >
          <Scale className="h-4 w-4 shrink-0" />
          <span className="tabular-nums text-[14px] font-semibold">
            {balanceText}
          </span>
        </div>
      </section>

      {/* Lista de movimientos */}
      <section className="flex flex-col gap-2">
        <div className="flex items-center justify-between px-1">
          <h2 className="text-[12px] font-semibold tracking-wider text-[var(--hig-label-secondary)] uppercase">
            Movimientos
          </h2>
        </div>

        {isLoading ? (
          <div className="hig-card flex flex-col gap-3 p-4">
            <div className="h-12 w-full animate-pulse rounded-xl bg-[var(--hig-fill-subtle)]" />
            <div className="h-12 w-full animate-pulse rounded-xl bg-[var(--hig-fill-subtle)]" />
          </div>
        ) : gastos.length === 0 ? (
          <div className="hig-card flex flex-col items-center gap-2.5 px-5 py-9 text-center">
            <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--hig-accent-soft)] text-[var(--hig-accent)]">
              <Wallet className="h-6 w-6" />
            </span>
            <h3 className="text-[17px] font-bold text-[var(--hig-label)]">
              Sin gastos este mes
            </h3>
            <p className="max-w-[260px] text-[14px] text-[var(--hig-label-secondary)]">
              Anota compras, facturas o salidas para llevar el balance al céntimo.
            </p>
            <button
              type="button"
              onClick={() => onAddOpenChange(true)}
              className="mt-1 inline-flex min-h-[42px] items-center gap-1.5 rounded-full bg-[var(--hig-accent)] px-4 text-[14px] font-semibold text-white active:scale-[0.97]"
            >
              <Plus className="h-4 w-4 stroke-[2.4]" />
              <span>Añadir gasto</span>
            </button>
          </div>
        ) : (
          <div className="hig-card divide-y divide-[var(--hig-separator)] overflow-hidden">
            {gastos.map((g) => {
              const cents = Math.round((Number(g.importe) || 0) * 100);
              const payer = toDbPlayerName(g.pagado_por) ?? "Angel";
              const splitLabel =
                g.tipo_reparto === "todo_otro" ? "100%" : "50/50";
              const cat = getGastoCategoryConfig(g.categoria);
              const CatIcon = cat.Icon;

              return (
                <div
                  key={g.id}
                  className="flex items-center gap-3 py-3 pr-2 pl-3.5"
                >
                  <span
                    className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px] ${cat.tintClass}`}
                  >
                    <CatIcon className="h-[18px] w-[18px]" />
                  </span>

                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <p className="truncate text-[15px] font-semibold text-[var(--hig-label)]">
                        {g.concepto}
                      </p>
                      {g.es_fijo && (
                        <span className="inline-flex shrink-0 items-center gap-0.5 rounded-full bg-[var(--hig-fill)] px-1.5 py-0.5 text-[10px] font-bold tracking-wide text-[var(--hig-label-secondary)] uppercase">
                          <Repeat className="h-2.5 w-2.5" />
                          Fijo
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 truncate text-[12px] text-[var(--hig-label-secondary)]">
                      {formatShortDate(g.fecha)} · Pagó {payer} · {splitLabel}
                    </p>
                  </div>

                  <div className="flex shrink-0 items-center gap-1">
                    <span className="tabular-nums text-[15px] font-bold text-[var(--hig-label)]">
                      {formatCents(cents)}
                    </span>

                    <button
                      type="button"
                      onClick={() => setDeletingGasto(g)}
                      aria-label={`Eliminar gasto ${g.concepto}`}
                      className="flex h-10 w-9 items-center justify-center rounded-xl text-[var(--hig-red)]/75 transition hover:bg-[var(--hig-red)]/10 hover:text-[var(--hig-red)] active:scale-95 active:text-[var(--hig-red)]"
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

      {/* Drawer: Nuevo gasto (scroll interno fluido + botón fijo siempre accesible) */}
      <HigDrawer
        open={addOpen}
        onOpenChange={onAddOpenChange}
        title="Nuevo gasto"
        description="Registra un gasto compartido del hogar"
        footer={
          <button
            type="submit"
            form="gasto-create-form"
            disabled={addGastoMutation.isPending}
            className="min-h-[50px] w-full rounded-[14px] bg-[var(--hig-accent)] px-4 text-[16px] font-semibold text-white transition active:scale-[0.985] disabled:opacity-60"
          >
            {addGastoMutation.isPending ? "Guardando..." : "Guardar gasto"}
          </button>
        }
      >
        <form
          id="gasto-create-form"
          onSubmit={handleSubmitGasto}
          className="flex flex-col gap-4"
        >
          {/* Importe grande con teclado decimal */}
          <div className="flex flex-col gap-1.5">
            <label
              htmlFor="gasto-importe"
              className="text-[13px] font-semibold text-[var(--hig-label-secondary)]"
            >
              Importe
            </label>
            <div className="relative flex items-center">
              <input
                id="gasto-importe"
                type="text"
                inputMode="decimal"
                value={importeRaw}
                onChange={(e) => setImporteRaw(e.target.value)}
                placeholder="0,00"
                autoComplete="off"
                className="tabular-nums min-h-[56px] w-full rounded-[14px] border border-[var(--hig-border)] bg-[var(--hig-fill-subtle)] pr-12 pl-4 text-[26px] font-bold text-[var(--hig-label)] placeholder:text-[var(--hig-label-tertiary)]"
              />
              <span className="pointer-events-none absolute right-4 text-[22px] font-bold text-[var(--hig-label-secondary)]">
                €
              </span>
            </div>
          </div>

          {/* Concepto */}
          <div className="flex flex-col gap-1.5">
            <label
              htmlFor="gasto-concepto"
              className="text-[13px] font-semibold text-[var(--hig-label-secondary)]"
            >
              Concepto
            </label>
            <input
              id="gasto-concepto"
              type="text"
              value={concepto}
              onChange={(e) => setConcepto(e.target.value)}
              placeholder="Ej. Compra Mercadona, Luz, Cena..."
              autoComplete="off"
              className="min-h-[48px] w-full rounded-[12px] border border-[var(--hig-border)] bg-[var(--hig-fill-subtle)] px-3.5 text-[16px] text-[var(--hig-label)] placeholder:text-[var(--hig-label-tertiary)]"
            />
          </div>

          {/* Categoría */}
          <div className="flex flex-col gap-2">
            <span className="text-[13px] font-semibold text-[var(--hig-label-secondary)]">
              Categoría
            </span>
            <div className="grid grid-cols-2 gap-2">
              {GASTO_CATEGORIES.map(({ id, Icon }) => {
                const selected = categoria === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setCategoria(id)}
                    className={`flex min-h-[44px] items-center gap-2 rounded-[12px] border px-3 text-left text-[13px] font-semibold transition active:scale-[0.98] ${
                      selected
                        ? "border-[var(--hig-accent)] bg-[var(--hig-accent-soft)] text-[var(--hig-accent)]"
                        : "border-[var(--hig-border)] bg-[var(--hig-fill-subtle)] text-[var(--hig-label)]"
                    }`}
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    <span className="truncate">{id}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Pagado por */}
          <div className="flex flex-col gap-1.5">
            <span className="text-[13px] font-semibold text-[var(--hig-label-secondary)]">
              Pagado por
            </span>
            <div className="grid grid-cols-2 gap-2">
              {(["Angel", "Lily"] as const).map((name) => {
                const selected = pagadoPor === name;
                return (
                  <button
                    key={name}
                    type="button"
                    onClick={() => setPagadoPor(name)}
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

          {/* Reparto */}
          <div className="flex flex-col gap-1.5">
            <span className="text-[13px] font-semibold text-[var(--hig-label-secondary)]">
              Reparto
            </span>
            <div className="grid grid-cols-2 gap-2">
              {(
                [
                  { id: "mitad" as const, label: "50 / 50" },
                  { id: "todo_otro" as const, label: "100% del otro" },
                ] as const
              ).map(({ id, label }) => {
                const selected = tipoReparto === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setTipoReparto(id)}
                    className={`min-h-[46px] rounded-[12px] border px-2 text-[14px] font-semibold transition active:scale-[0.98] ${
                      selected
                        ? "border-[var(--hig-accent)] bg-[var(--hig-accent-soft)] text-[var(--hig-accent)]"
                        : "border-[var(--hig-border)] bg-[var(--hig-fill-subtle)] text-[var(--hig-label)]"
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Fecha */}
          <div className="flex flex-col gap-1.5">
            <label
              htmlFor="gasto-fecha"
              className="text-[13px] font-semibold text-[var(--hig-label-secondary)]"
            >
              Fecha
            </label>
            <input
              id="gasto-fecha"
              type="date"
              value={fecha}
              onChange={(e) => setFecha(e.target.value)}
              className="tabular-nums min-h-[48px] w-full rounded-[12px] border border-[var(--hig-border)] bg-[var(--hig-fill-subtle)] px-3.5 text-[16px] text-[var(--hig-label)]"
            />
          </div>

          {/* Toggle Gasto fijo mensual */}
          <label className="flex min-h-[54px] cursor-pointer items-center justify-between gap-3 rounded-[14px] border border-[var(--hig-border)] bg-[var(--hig-fill-subtle)] px-3.5 py-2.5">
            <div className="min-w-0">
              <p className="text-[15px] font-semibold text-[var(--hig-label)]">
                Gasto fijo mensual
              </p>
              <p className="text-[12px] text-[var(--hig-label-secondary)]">
                Lo etiqueta como recurrente (alquiler, fibra, luz…)
              </p>
            </div>
            <input
              type="checkbox"
              checked={esFijo}
              onChange={(e) => setEsFijo(e.target.checked)}
              className="sr-only"
            />
            <span
              aria-hidden="true"
              className={`relative inline-flex h-[31px] w-[51px] shrink-0 items-center rounded-full transition-colors ${
                esFijo ? "bg-[var(--hig-green)]" : "bg-[var(--hig-fill-strong)]"
              }`}
            >
              <span
                className={`inline-block h-[27px] w-[27px] rounded-full bg-white shadow transition-transform ${
                  esFijo ? "translate-x-[22px]" : "translate-x-[2px]"
                }`}
              />
            </span>
          </label>
        </form>
      </HigDrawer>

      {/* Confirmación de borrado */}
      <ConfirmDrawer
        open={Boolean(deletingGasto)}
        onOpenChange={(open) => {
          if (!open) setDeletingGasto(null);
        }}
        title="Eliminar gasto"
        description={
          deletingGasto
            ? `¿Seguro que quieres eliminar "${deletingGasto.concepto}" (${formatCents(
                Math.round((Number(deletingGasto.importe) || 0) * 100)
              )})?`
            : ""
        }
        confirmLabel="Eliminar gasto"
        loading={deleteGastoMutation.isPending}
        onConfirm={() => {
          if (deletingGasto) deleteGastoMutation.mutate(deletingGasto.id);
        }}
      />
    </div>
  );
}

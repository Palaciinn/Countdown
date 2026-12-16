import { useEffect, useState, type FormEvent } from "react";
import {
  ArrowLeftRight,
  Bed,
  Check,
  Clock,
  Compass,
  ExternalLink,
  Landmark,
  MapPin,
  NotebookPen,
  Plus,
  TrainFront,
  Trash2,
  UtensilsCrossed,
} from "lucide-react";
import { toast } from "sonner";
import {
  PLAN_CATEGORIES,
  useTripPlans,
  useTrips,
  type PlanCategory,
  type Trip,
  type TripPlan,
} from "../../hooks/useTrips";
import { HigDrawer } from "../HigDrawer";
import { ConfirmDrawer } from "../ConfirmDrawer";

interface TripPlansTabProps {
  trip: Trip;
  addOpen: boolean;
  onAddOpenChange: (open: boolean) => void;
}

const PLAN_CAT_META: Record<
  PlanCategory,
  { Icon: typeof Landmark; tint: string }
> = {
  Sitio: {
    Icon: Landmark,
    tint: "bg-[#007AFF]/15 text-[#007AFF] dark:text-[#0A84FF]",
  },
  Comida: {
    Icon: UtensilsCrossed,
    tint: "bg-[#FF9500]/15 text-[#C93400] dark:text-[#FF9F0A]",
  },
  Plan: {
    Icon: Compass,
    tint: "bg-[#34C759]/15 text-[#248A3D] dark:text-[#30D158]",
  },
  Transporte: {
    Icon: TrainFront,
    tint: "bg-[#AF52DE]/15 text-[#8944AB] dark:text-[#BF5AF2]",
  },
  Alojamiento: {
    Icon: Bed,
    tint: "bg-[#FF2D55]/15 text-[#D70015] dark:text-[#FF375F]",
  },
};

function formatPlanDay(iso: string | null): string {
  if (!iso) return "";
  const [y, m, d] = iso.split("-").map(Number);
  if (!y || !m || !d) return iso;
  return new Date(y, m - 1, d).toLocaleDateString("es-ES", {
    weekday: "short",
    day: "numeric",
    month: "short",
  });
}

function parseNumericInput(raw: string): number | null {
  const clean = raw.trim().replace(/\s+/g, "").replace(",", ".");
  if (!clean) return null;
  const val = parseFloat(clean);
  return Number.isFinite(val) && val >= 0 ? val : null;
}

function formatNumEs(val: number): string {
  return val.toFixed(2).replace(".", ",");
}

export function TripPlansTab({
  trip,
  addOpen,
  onAddOpenChange,
}: TripPlansTabProps) {
  const { updateTrip, isUpdatingTrip } = useTrips();
  const {
    plans,
    isLoading,
    savePlan,
    isSavingPlan,
    togglePlanDone,
    deletePlan,
    isDeletingPlan,
  } = useTripPlans(trip.id);

  const rate = trip.exchange_rate || 4.97;
  const currency = trip.currency_code || "RON";

  // Conversor bidireccional EUR ↔ RON
  const [eurInput, setEurInput] = useState("10");
  const [ronInput, setRonInput] = useState(() => formatNumEs(10 * rate));
  const [editingRate, setEditingRate] = useState(false);
  const [rateDraft, setRateDraft] = useState(() => String(rate).replace(".", ","));

  // Notas del viaje (`trips.notes`)
  const [notesDraft, setNotesDraft] = useState(trip.notes);
  useEffect(() => {
    setNotesDraft(trip.notes);
  }, [trip.notes]);

  useEffect(() => {
    const eurVal = parseNumericInput(eurInput);
    if (eurVal !== null) {
      setRonInput(formatNumEs(eurVal * rate));
    }
    setRateDraft(String(rate).replace(".", ","));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rate]);

  const handleEurChange = (val: string) => {
    setEurInput(val);
    const num = parseNumericInput(val);
    setRonInput(num === null ? "" : formatNumEs(num * rate));
  };

  const handleRonChange = (val: string) => {
    setRonInput(val);
    const num = parseNumericInput(val);
    setEurInput(num === null ? "" : formatNumEs(num / rate));
  };

  const handleSaveRate = async (e: FormEvent) => {
    e.preventDefault();
    const parsed = parseNumericInput(rateDraft);
    if (!parsed || parsed <= 0) {
      toast.error("Introduce un tipo de cambio válido");
      return;
    }
    try {
      await updateTrip({ tripId: trip.id, patch: { exchange_rate: parsed } });
      setEditingRate(false);
      toast.success(`Cambio actualizado: 1 € = ${formatNumEs(parsed)} ${currency}`);
    } catch {
      toast.error("No se pudo guardar el tipo de cambio");
    }
  };

  const handleSaveNotes = async () => {
    try {
      await updateTrip({ tripId: trip.id, patch: { notes: notesDraft } });
      toast.success("Notas del viaje guardadas");
    } catch {
      toast.error("No se pudieron guardar las notas");
    }
  };

  // Estado del Drawer Crear / Editar plan
  const [editingPlan, setEditingPlan] = useState<TripPlan | null>(null);
  const [planTitle, setPlanTitle] = useState("");
  const [planCategory, setPlanCategory] = useState<PlanCategory>("Sitio");
  const [planDate, setPlanDate] = useState("");
  const [planTime, setPlanTime] = useState("");
  const [planLocation, setPlanLocation] = useState("");
  const [planNotes, setPlanNotes] = useState("");
  const [deletingPlan, setDeletingPlan] = useState<TripPlan | null>(null);

  const drawerOpen = addOpen || Boolean(editingPlan);

  useEffect(() => {
    if (addOpen && !editingPlan) {
      setPlanTitle("");
      setPlanCategory("Sitio");
      setPlanDate(trip.start_date || "");
      setPlanTime("");
      setPlanLocation("");
      setPlanNotes("");
    }
  }, [addOpen, editingPlan, trip.start_date]);

  const openEditPlan = (plan: TripPlan) => {
    const validCat = PLAN_CATEGORIES.find((c) => c === plan.category) ?? "Sitio";
    setEditingPlan(plan);
    setPlanTitle(plan.title || "");
    setPlanCategory(validCat);
    setPlanDate(plan.day_date || "");
    setPlanTime(plan.time_slot || "");
    setPlanLocation(plan.location_name || "");
    setPlanNotes(plan.notes || "");
  };

  const closePlanDrawer = () => {
    setEditingPlan(null);
    onAddOpenChange(false);
  };

  const handleSubmitPlan = async (e: FormEvent) => {
    e.preventDefault();
    if (!planTitle.trim()) {
      toast.error("Escribe el nombre del plan o sitio");
      return;
    }
    try {
      await savePlan({
        id: editingPlan?.id,
        title: planTitle,
        category: planCategory,
        day_date: planDate.trim() || null,
        time_slot: planTime.trim() || null,
        location_name: planLocation.trim() || null,
        notes: planNotes.trim() || null,
      });
      closePlanDrawer();
      toast.success(editingPlan ? "Plan actualizado" : "Plan añadido al viaje");
    } catch {
      toast.error("No se pudo guardar el plan");
    }
  };

  return (
    <div className="flex flex-col gap-4">
      {/* 1. Conversor rápido bidireccional EUR ↔ RON */}
      <section className="hig-card flex flex-col gap-3 p-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-[10px] bg-[var(--hig-accent-soft)] text-[var(--hig-accent)]">
              <ArrowLeftRight className="h-4 w-4" />
            </span>
            <div>
              <h2 className="text-[15px] leading-tight font-bold text-[var(--hig-label)]">
                Conversor EUR ⇄ {currency}
              </h2>
              <p className="tabular-nums text-[11px] text-[var(--hig-label-secondary)]">
                1 € = {formatNumEs(rate)} {currency}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setEditingRate((v) => !v)}
            className="min-h-[32px] rounded-full bg-[var(--hig-fill)] px-3 text-[12px] font-semibold text-[var(--hig-accent)] active:scale-95"
          >
            {editingRate ? "Cancelar" : "Ajustar"}
          </button>
        </div>

        {editingRate && (
          <form
            onSubmit={handleSaveRate}
            className="flex items-center gap-2 rounded-[12px] bg-[var(--hig-fill-subtle)] p-2"
          >
            <span className="pl-1.5 text-[13px] font-semibold text-[var(--hig-label-secondary)]">
              1 € =
            </span>
            <input
              type="text"
              inputMode="decimal"
              value={rateDraft}
              onChange={(e) => setRateDraft(e.target.value)}
              className="tabular-nums min-h-[40px] flex-1 rounded-[10px] border border-[var(--hig-border)] bg-[var(--hig-surface)] px-3 text-base font-semibold text-[var(--hig-label)]"
            />
            <button
              type="submit"
              disabled={isUpdatingTrip}
              className="min-h-[40px] rounded-[10px] bg-[var(--hig-accent)] px-3.5 text-[13px] font-semibold text-white active:scale-95"
            >
              Guardar
            </button>
          </form>
        )}

        <div className="grid grid-cols-2 gap-2.5">
          <div className="flex flex-col gap-1">
            <label
              htmlFor="conv-eur"
              className="text-[11px] font-bold tracking-wider text-[var(--hig-label-secondary)] uppercase"
            >
              Euros (€)
            </label>
            <input
              id="conv-eur"
              type="text"
              inputMode="decimal"
              value={eurInput}
              onChange={(e) => handleEurChange(e.target.value)}
              placeholder="0,00"
              className="tabular-nums min-h-[46px] w-full rounded-[12px] border border-[var(--hig-border)] bg-[var(--hig-fill-subtle)] px-3 text-base font-bold text-[var(--hig-label)]"
            />
          </div>

          <div className="flex flex-col gap-1">
            <label
              htmlFor="conv-ron"
              className="text-[11px] font-bold tracking-wider text-[var(--hig-label-secondary)] uppercase"
            >
              Lei ({currency})
            </label>
            <input
              id="conv-ron"
              type="text"
              inputMode="decimal"
              value={ronInput}
              onChange={(e) => handleRonChange(e.target.value)}
              placeholder="0,00"
              className="tabular-nums min-h-[46px] w-full rounded-[12px] border border-[var(--hig-border)] bg-[var(--hig-fill-subtle)] px-3 text-base font-bold text-[var(--hig-label)]"
            />
          </div>
        </div>
      </section>

      {/* 2. Lista de planes y sitios que ver */}
      <section className="flex flex-col gap-2">
        <div className="flex items-center justify-between px-1">
          <h2 className="text-[12px] font-semibold tracking-wider text-[var(--hig-label-secondary)] uppercase">
            Planes y sitios que ver
          </h2>
          <span className="tabular-nums text-[12px] text-[var(--hig-label-tertiary)]">
            {plans.length}
          </span>
        </div>

        {isLoading ? (
          <div className="hig-card flex flex-col gap-3 p-4">
            <div className="h-14 animate-pulse rounded-xl bg-[var(--hig-fill-subtle)]" />
          </div>
        ) : plans.length === 0 ? (
          <div className="hig-card flex flex-col items-center gap-2.5 px-5 py-8 text-center">
            <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[var(--hig-accent-soft)] text-[var(--hig-accent)]">
              <Compass className="h-5 w-5" />
            </span>
            <h3 className="text-[16px] font-bold text-[var(--hig-label)]">
              Sin planes apuntados aún
            </h3>
            <p className="max-w-[260px] text-[13px] text-[var(--hig-label-secondary)]">
              Guarda restaurantes, lugares emblemáticos o excursiones con enlace directo a Mapas.
            </p>
            <button
              type="button"
              onClick={() => onAddOpenChange(true)}
              className="mt-1 inline-flex min-h-[40px] items-center gap-1.5 rounded-full bg-[var(--hig-accent)] px-4 text-[13px] font-semibold text-white active:scale-[0.97]"
            >
              <Plus className="h-4 w-4 stroke-[2.4]" />
              <span>Añadir plan</span>
            </button>
          </div>
        ) : (
          <div className="hig-card divide-y divide-[var(--hig-separator)] overflow-hidden">
            {plans.map((plan) => {
              const catKey = (
                PLAN_CATEGORIES.includes(plan.category as PlanCategory)
                  ? plan.category
                  : "Sitio"
              ) as PlanCategory;
              const { Icon, tint } = PLAN_CAT_META[catKey];
              const mapsHref = plan.location_name?.trim()
                ? `https://maps.apple.com/?q=${encodeURIComponent(
                    plan.location_name.trim()
                  )}`
                : null;

              return (
                <div
                  key={plan.id}
                  className="flex items-start gap-2.5 py-3 pr-2 pl-3"
                >
                  <button
                    type="button"
                    onClick={() =>
                      togglePlanDone({ id: plan.id, is_done: !plan.is_done })
                    }
                    aria-label={
                      plan.is_done
                        ? `Desmarcar ${plan.title}`
                        : `Marcar ${plan.title} como hecho`
                    }
                    className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full active:scale-90"
                  >
                    <span
                      className={`flex h-[22px] w-[22px] items-center justify-center rounded-full transition ${
                        plan.is_done
                          ? "bg-[var(--hig-green)] text-white"
                          : "border-2 border-[var(--hig-label-tertiary)]"
                      }`}
                    >
                      {plan.is_done && (
                        <Check className="h-3.5 w-3.5 stroke-[2.75]" />
                      )}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => openEditPlan(plan)}
                    className="min-w-0 flex-1 py-0.5 text-left active:opacity-70"
                  >
                    <p
                      className={`text-[15px] leading-snug font-semibold ${
                        plan.is_done
                          ? "text-[var(--hig-label-secondary)] line-through"
                          : "text-[var(--hig-label)]"
                      }`}
                    >
                      {plan.title}
                    </p>

                    <div className="mt-1 flex flex-wrap items-center gap-1.5">
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ${tint}`}
                      >
                        <Icon className="h-3 w-3" />
                        {plan.category}
                      </span>

                      {(plan.day_date || plan.time_slot) && (
                        <span className="tabular-nums inline-flex items-center gap-1 text-[11px] font-medium text-[var(--hig-label-secondary)]">
                          <Clock className="h-3 w-3" />
                          {[formatPlanDay(plan.day_date), plan.time_slot]
                            .filter(Boolean)
                            .join(" · ")}
                        </span>
                      )}
                    </div>

                    {plan.location_name && (
                      <p className="mt-1 flex items-center gap-1 truncate text-[12px] text-[var(--hig-label-secondary)]">
                        <MapPin className="h-3 w-3 shrink-0 text-[var(--hig-accent)]" />
                        <span className="truncate">{plan.location_name}</span>
                      </p>
                    )}

                    {plan.notes && (
                      <p className="mt-1 line-clamp-2 text-[12px] leading-snug text-[var(--hig-label-tertiary)]">
                        {plan.notes}
                      </p>
                    )}
                  </button>

                  <div className="flex shrink-0 items-center gap-0.5">
                    {mapsHref && (
                      <a
                        href={mapsHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label={`Abrir ${plan.location_name} en Mapas`}
                        className="flex h-10 w-9 items-center justify-center rounded-xl text-[var(--hig-accent)] active:bg-[var(--hig-accent-soft)]"
                      >
                        <ExternalLink className="h-[17px] w-[17px]" />
                      </a>
                    )}
                    <button
                      type="button"
                      onClick={() => setDeletingPlan(plan)}
                      aria-label={`Eliminar ${plan.title}`}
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

      {/* 3. Notas del viaje (`trips.notes`) */}
      <section className="hig-card flex flex-col gap-3 p-4">
        <div className="flex items-center gap-2">
          <NotebookPen className="h-4 w-4 text-[var(--hig-accent)]" />
          <h2 className="text-[15px] font-bold text-[var(--hig-label)]">
            Notas del viaje
          </h2>
        </div>

        <textarea
          rows={4}
          value={notesDraft}
          onChange={(e) => setNotesDraft(e.target.value)}
          placeholder="Direcciones, teléfonos, apuntes de transporte, consejos…"
          className="w-full resize-y rounded-[12px] border border-[var(--hig-border)] bg-[var(--hig-fill-subtle)] px-3.5 py-3 text-base leading-relaxed text-[var(--hig-label)] placeholder:text-[var(--hig-label-tertiary)]"
        />

        <button
          type="button"
          disabled={isUpdatingTrip || notesDraft === trip.notes}
          onClick={handleSaveNotes}
          className="min-h-[44px] w-full rounded-[12px] bg-[var(--hig-accent)] px-4 text-[14px] font-semibold text-white transition active:scale-[0.985] disabled:opacity-45"
        >
          {isUpdatingTrip ? "Guardando…" : "Guardar notas"}
        </button>
      </section>

      {/* Drawer Crear / Editar Plan */}
      <HigDrawer
        open={drawerOpen}
        onOpenChange={(open) => {
          if (!open) closePlanDrawer();
        }}
        title={editingPlan ? "Editar plan" : "Nuevo plan"}
        description="Añade un lugar, restaurante o actividad al itinerario"
        footer={
          <button
            type="submit"
            form="trip-plan-form"
            disabled={isSavingPlan}
            className="min-h-[50px] w-full rounded-[14px] bg-[var(--hig-accent)] px-4 text-[16px] font-semibold text-white transition active:scale-[0.985] disabled:opacity-60"
          >
            {isSavingPlan
              ? "Guardando…"
              : editingPlan
              ? "Guardar cambios"
              : "Añadir plan"}
          </button>
        }
      >
        <form
          id="trip-plan-form"
          onSubmit={handleSubmitPlan}
          className="flex flex-col gap-4"
        >
          <div className="flex flex-col gap-1.5">
            <label
              htmlFor="plan-title"
              className="text-[13px] font-semibold text-[var(--hig-label-secondary)]"
            >
              Nombre
            </label>
            <input
              id="plan-title"
              type="text"
              value={planTitle}
              onChange={(e) => setPlanTitle(e.target.value)}
              placeholder="Ej. Therme Bucarest, Caru' cu Bere…"
              className="min-h-[48px] w-full rounded-[12px] border border-[var(--hig-border)] bg-[var(--hig-fill-subtle)] px-3.5 text-base text-[var(--hig-label)] placeholder:text-[var(--hig-label-tertiary)]"
            />
          </div>

          <div className="flex flex-col gap-2">
            <span className="text-[13px] font-semibold text-[var(--hig-label-secondary)]">
              Categoría
            </span>
            <div className="grid grid-cols-2 gap-2">
              {PLAN_CATEGORIES.map((cat) => {
                const { Icon } = PLAN_CAT_META[cat];
                const selected = planCategory === cat;
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setPlanCategory(cat)}
                    className={`flex min-h-[44px] items-center gap-2 rounded-[12px] border px-3 text-[13px] font-semibold transition ${
                      selected
                        ? "border-[var(--hig-accent)] bg-[var(--hig-accent-soft)] text-[var(--hig-accent)]"
                        : "border-[var(--hig-border)] bg-[var(--hig-fill-subtle)] text-[var(--hig-label)]"
                    }`}
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    <span className="truncate">{cat}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="plan-date"
                className="text-[13px] font-semibold text-[var(--hig-label-secondary)]"
              >
                Día (opcional)
              </label>
              <input
                id="plan-date"
                type="date"
                value={planDate}
                onChange={(e) => setPlanDate(e.target.value)}
                className="tabular-nums min-h-[48px] w-full rounded-[12px] border border-[var(--hig-border)] bg-[var(--hig-fill-subtle)] px-3 text-base text-[var(--hig-label)]"
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="plan-time"
                className="text-[13px] font-semibold text-[var(--hig-label-secondary)]"
              >
                Hora / franja
              </label>
              <input
                id="plan-time"
                type="text"
                value={planTime}
                onChange={(e) => setPlanTime(e.target.value)}
                placeholder="Ej. 11:00 o Tarde"
                className="min-h-[48px] w-full rounded-[12px] border border-[var(--hig-border)] bg-[var(--hig-fill-subtle)] px-3 text-base text-[var(--hig-label)] placeholder:text-[var(--hig-label-tertiary)]"
              />
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <label
              htmlFor="plan-loc"
              className="text-[13px] font-semibold text-[var(--hig-label-secondary)]"
            >
              Ubicación para Apple Maps (opcional)
            </label>
            <input
              id="plan-loc"
              type="text"
              value={planLocation}
              onChange={(e) => setPlanLocation(e.target.value)}
              placeholder="Ej. Therme Bucuresti, Romania"
              className="min-h-[48px] w-full rounded-[12px] border border-[var(--hig-border)] bg-[var(--hig-fill-subtle)] px-3.5 text-base text-[var(--hig-label)] placeholder:text-[var(--hig-label-tertiary)]"
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <label
              htmlFor="plan-notes"
              className="text-[13px] font-semibold text-[var(--hig-label-secondary)]"
            >
              Notas (opcional)
            </label>
            <textarea
              id="plan-notes"
              rows={2}
              value={planNotes}
              onChange={(e) => setPlanNotes(e.target.value)}
              placeholder="Entradas, horarios, consejos…"
              className="w-full resize-none rounded-[12px] border border-[var(--hig-border)] bg-[var(--hig-fill-subtle)] px-3.5 py-3 text-base text-[var(--hig-label)] placeholder:text-[var(--hig-label-tertiary)]"
            />
          </div>
        </form>
      </HigDrawer>

      {/* Confirmación de borrado */}
      <ConfirmDrawer
        open={Boolean(deletingPlan)}
        onOpenChange={(open) => {
          if (!open) setDeletingPlan(null);
        }}
        title="Eliminar plan"
        description={`¿Seguro que quieres eliminar "${deletingPlan?.title ?? ""}"?`}
        confirmLabel="Eliminar plan"
        loading={isDeletingPlan}
        onConfirm={async () => {
          if (!deletingPlan) return;
          try {
            await deletePlan(deletingPlan.id);
            setDeletingPlan(null);
            toast.success("Plan eliminado");
          } catch {
            toast.error("No se pudo eliminar el plan");
          }
        }}
      />
    </div>
  );
}

import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import {
  Briefcase,
  ChevronRight,
  EyeOff,
  Images,
  MapPin,
  Plane,
  Ticket,
} from "lucide-react";
import { toast } from "sonner";
import { useAppSettings } from "../../hooks/useAppSettings";
import { useTripPasses } from "../../hooks/useTripPasses";
import {
  formatTripDateRange,
  getTripCountdownBadge,
  useTrips,
} from "../../hooks/useTrips";
import { supabase } from "../../lib/supabase";
import { HigDrawer } from "../HigDrawer";

interface ViajesTabProps {
  addOpen: boolean;
  onAddOpenChange: (open: boolean) => void;
}

async function fetchTripSummaryCounts(): Promise<{
  photosByTrip: Record<string, number>;
  packingByTrip: Record<string, { packed: number; total: number }>;
}> {
  const [mediaRes, packingRes] = await Promise.all([
    supabase
      .from("media_galeria")
      .select("trip_id")
      .not("trip_id", "is", null),
    supabase.from("trip_packing_items").select("trip_id, is_packed"),
  ]);

  const photosByTrip: Record<string, number> = {};
  for (const row of (mediaRes.data ?? []) as Array<{ trip_id?: string | null }>) {
    if (!row.trip_id) continue;
    photosByTrip[row.trip_id] = (photosByTrip[row.trip_id] ?? 0) + 1;
  }

  const packingByTrip: Record<string, { packed: number; total: number }> = {};
  for (const row of (packingRes.data ?? []) as Array<{
    trip_id?: string | null;
    is_packed?: boolean;
  }>) {
    if (!row.trip_id) continue;
    const entry = packingByTrip[row.trip_id] ?? { packed: 0, total: 0 };
    entry.total += 1;
    if (row.is_packed) entry.packed += 1;
    packingByTrip[row.trip_id] = entry;
  }

  return { photosByTrip, packingByTrip };
}

export function ViajesTab({ addOpen, onAddOpenChange }: ViajesTabProps) {
  const navigate = useNavigate();
  const { settings } = useAppSettings();
  const { visibleTrips, isAngel, isLoading, createTrip, isCreatingTrip } =
    useTrips();
  const { allPasses } = useTripPasses();

  const { data: counts } = useQuery({
    queryKey: ["trip_summary_counts"],
    queryFn: fetchTripSummaryCounts,
    staleTime: 30_000,
  });

  // Formulario nuevo viaje (solo Angel)
  const [title, setTitle] = useState("");
  const [destination, setDestination] = useState("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");

  const handleCreateTrip = async (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      toast.error("Escribe un nombre para el viaje");
      return;
    }
    try {
      await createTrip({
        title,
        destination,
        start_date: startDate,
        end_date: endDate,
      });
      setTitle("");
      setDestination("");
      setStartDate("");
      setEndDate("");
      onAddOpenChange(false);
      toast.success("Viaje creado");
    } catch {
      toast.error("No se pudo crear el viaje");
    }
  };

  if (isLoading) {
    return (
      <div className="flex flex-col gap-3">
        <div className="hig-card h-40 animate-pulse bg-[var(--hig-fill-subtle)]" />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3.5">
      {visibleTrips.length === 0 ? (
        <section className="hig-card flex flex-col items-center gap-2.5 px-5 py-10 text-center">
          <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--hig-accent-soft)] text-[var(--hig-accent)]">
            <Plane className="h-6 w-6" />
          </span>
          <h3 className="text-[17px] font-bold text-[var(--hig-label)]">
            Aún no hay viajes activos
          </h3>
          <p className="max-w-[260px] text-[14px] text-[var(--hig-label-secondary)]">
            Aquí aparecerán vuestras escapadas con billetes, fotos, maleta y planes.
          </p>
        </section>
      ) : (
        visibleTrips.map((trip) => {
          const badge = getTripCountdownBadge(trip.start_date, trip.end_date);
          const isHiddenFromLily =
            isAngel && trip.requires_gift_claim && !settings.gift_claimed;
          const passCount = allPasses.filter((p) => p.trip_id === trip.id).length;
          const photoCount = counts?.photosByTrip[trip.id] ?? 0;
          const pack = counts?.packingByTrip[trip.id] ?? { packed: 0, total: 0 };

          const badgeClass =
            badge.status === "ongoing"
              ? "bg-[var(--hig-green)]/15 text-[#248A3D] dark:text-[#30D158]"
              : badge.status === "completed"
              ? "bg-[var(--hig-fill)] text-[var(--hig-label-secondary)]"
              : "bg-[var(--hig-accent-soft)] text-[var(--hig-accent)]";

          return (
            <button
              key={trip.id}
              type="button"
              onClick={() => navigate(`/viajes/${trip.id}`)}
              className="hig-card relative flex w-full flex-col gap-3.5 overflow-hidden p-4 text-left transition active:scale-[0.985]"
              style={{
                backgroundImage:
                  trip.id === "rumania-2027"
                    ? "radial-gradient(circle at 92% 10%, rgba(200, 30, 43, 0.12), transparent 52%), radial-gradient(circle at 8% 92%, rgba(212, 175, 55, 0.14), transparent 54%)"
                    : "radial-gradient(circle at 92% 10%, var(--hig-accent-soft), transparent 55%)",
              }}
            >
              {/* Fila superior: icono + badges */}
              <div className="flex items-start justify-between gap-2">
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[13px] bg-[var(--hig-surface)]/90 text-[var(--hig-accent)] shadow-xs">
                  <Plane className="h-5 w-5" />
                </span>

                <div className="flex flex-wrap items-center justify-end gap-1.5">
                  {isHiddenFromLily && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-[var(--hig-orange)]/16 px-2.5 py-0.5 text-[11px] font-bold text-[#C93400] dark:text-[#FF9F0A]">
                      <EyeOff className="h-3 w-3" />
                      <span>Oculto para Lily</span>
                    </span>
                  )}
                  <span
                    className={`tabular-nums rounded-full px-2.5 py-0.5 text-[11px] font-bold ${badgeClass}`}
                  >
                    {badge.label}
                  </span>
                </div>
              </div>

              {/* Título, destino y fechas */}
              <div className="flex items-end justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <h2 className="truncate text-[20px] leading-tight font-bold tracking-tight text-[var(--hig-label)]">
                    {trip.title}
                  </h2>
                  {trip.destination && (
                    <p className="mt-0.5 flex items-center gap-1 truncate text-[13px] text-[var(--hig-label-secondary)]">
                      <MapPin className="h-3.5 w-3.5 shrink-0" />
                      <span className="truncate">{trip.destination}</span>
                    </p>
                  )}
                  <p className="tabular-nums mt-1 text-[12px] font-semibold text-[var(--hig-label-tertiary)]">
                    {formatTripDateRange(trip.start_date, trip.end_date)}
                  </p>
                </div>
                <ChevronRight className="h-5 w-5 shrink-0 text-[var(--hig-label-tertiary)]" />
              </div>

              {/* Resumen rápido: billetes / fotos / maleta */}
              <div className="grid grid-cols-3 gap-2 border-t border-[var(--hig-separator)] pt-3">
                <div className="flex items-center gap-1.5 text-[12px] font-semibold text-[var(--hig-label-secondary)]">
                  <Ticket className="h-3.5 w-3.5 shrink-0 text-[var(--hig-accent)]" />
                  <span className="tabular-nums truncate">
                    {passCount} {passCount === 1 ? "billete" : "billetes"}
                  </span>
                </div>
                <div className="flex items-center gap-1.5 text-[12px] font-semibold text-[var(--hig-label-secondary)]">
                  <Images className="h-3.5 w-3.5 shrink-0 text-[var(--hig-pink)]" />
                  <span className="tabular-nums truncate">
                    {photoCount} {photoCount === 1 ? "foto" : "fotos"}
                  </span>
                </div>
                <div className="flex items-center gap-1.5 text-[12px] font-semibold text-[var(--hig-label-secondary)]">
                  <Briefcase className="h-3.5 w-3.5 shrink-0 text-[var(--hig-green)]" />
                  <span className="tabular-nums truncate">
                    {pack.packed}/{pack.total} maleta
                  </span>
                </div>
              </div>
            </button>
          );
        })
      )}

      {/* Drawer crear nuevo viaje (solo Angel) */}
      {isAngel && (
        <HigDrawer
          open={addOpen}
          onOpenChange={onAddOpenChange}
          title="Nuevo viaje"
          description="Crea una nueva escapada o viaje en pareja"
          footer={
            <button
              type="submit"
              form="trip-create-form"
              disabled={isCreatingTrip}
              className="min-h-[50px] w-full rounded-[14px] bg-[var(--hig-accent)] px-4 text-[16px] font-semibold text-white transition active:scale-[0.985] disabled:opacity-60"
            >
              {isCreatingTrip ? "Creando…" : "Crear viaje"}
            </button>
          }
        >
          <form
            id="trip-create-form"
            onSubmit={handleCreateTrip}
            className="flex flex-col gap-4"
          >
            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="trip-title"
                className="text-[13px] font-semibold text-[var(--hig-label-secondary)]"
              >
                Nombre del viaje
              </label>
              <input
                id="trip-title"
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Ej. Escapada a Roma"
                className="min-h-[48px] w-full rounded-[12px] border border-[var(--hig-border)] bg-[var(--hig-fill-subtle)] px-3.5 text-base text-[var(--hig-label)] placeholder:text-[var(--hig-label-tertiary)]"
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="trip-dest"
                className="text-[13px] font-semibold text-[var(--hig-label-secondary)]"
              >
                Destino
              </label>
              <input
                id="trip-dest"
                type="text"
                value={destination}
                onChange={(e) => setDestination(e.target.value)}
                placeholder="Ej. Roma · Trastevere"
                className="min-h-[48px] w-full rounded-[12px] border border-[var(--hig-border)] bg-[var(--hig-fill-subtle)] px-3.5 text-base text-[var(--hig-label)] placeholder:text-[var(--hig-label-tertiary)]"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="trip-start"
                  className="text-[13px] font-semibold text-[var(--hig-label-secondary)]"
                >
                  Inicio
                </label>
                <input
                  id="trip-start"
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="tabular-nums min-h-[48px] w-full rounded-[12px] border border-[var(--hig-border)] bg-[var(--hig-fill-subtle)] px-3 text-base text-[var(--hig-label)]"
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="trip-end"
                  className="text-[13px] font-semibold text-[var(--hig-label-secondary)]"
                >
                  Vuelta
                </label>
                <input
                  id="trip-end"
                  type="date"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  className="tabular-nums min-h-[48px] w-full rounded-[12px] border border-[var(--hig-border)] bg-[var(--hig-fill-subtle)] px-3 text-base text-[var(--hig-label)]"
                />
              </div>
            </div>
          </form>
        </HigDrawer>
      )}
    </div>
  );
}

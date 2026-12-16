import { useEffect, useMemo, useState } from "react";
import { CheckCircle2, Plane, Sparkles, TrainFront } from "lucide-react";
import { getTripShortLabel, type Trip } from "../../hooks/useTrips";
import { useTripPasses, type TripPass } from "../../hooks/useTripPasses";
import {
  pad2,
  splitCountdownDuration,
} from "../nosotros/nosotrosTypes";

interface TripCountdownCardProps {
  trip: Trip;
}

const SPANISH_MONTHS: Record<string, number> = {
  ene: 0,
  enero: 0,
  feb: 1,
  febrero: 1,
  mar: 2,
  marzo: 2,
  abr: 3,
  abril: 3,
  may: 4,
  mayo: 4,
  jun: 5,
  junio: 5,
  jul: 6,
  julio: 6,
  ago: 7,
  agosto: 7,
  sep: 8,
  sept: 8,
  septiembre: 8,
  oct: 9,
  octubre: 9,
  nov: 10,
  noviembre: 10,
  dic: 11,
  diciembre: 11,
};

function parseTimeParts(timeStr?: string | null): {
  hours: number;
  minutes: number;
  hasTime: boolean;
} {
  if (!timeStr) return { hours: 0, minutes: 0, hasTime: false };
  const match = timeStr.trim().match(/(\d{1,2})\s*:\s*(\d{2})/);
  if (!match) return { hours: 0, minutes: 0, hasTime: false };
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (
    !Number.isFinite(hours) ||
    !Number.isFinite(minutes) ||
    hours < 0 ||
    hours > 23 ||
    minutes < 0 ||
    minutes > 59
  ) {
    return { hours: 0, minutes: 0, hasTime: false };
  }
  return { hours, minutes, hasTime: true };
}

function parseIsoDateLocal(
  iso: string | null | undefined,
  endOfDay = false
): Date | null {
  if (!iso) return null;
  const match = iso.trim().match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (!match) return null;
  const y = Number(match[1]);
  const m = Number(match[2]) - 1;
  const d = Number(match[3]);
  const date = endOfDay
    ? new Date(y, m, d, 23, 59, 59, 999)
    : new Date(y, m, d, 0, 0, 0, 0);
  return Number.isNaN(date.getTime()) ? null : date;
}

/**
 * Parsea fechas de `trip_passes` en formato ISO (`2027-01-01`), europeo (`01/01/2027`)
 * o español legible (`1 ene 2027`, `28 dic 2026`, `1 de enero de 2027`) aplicando la hora local.
 */
function parsePassDateTime(
  dateStr: string | null | undefined,
  timeStr?: string | null,
  fallbackYear?: number
): { date: Date; hasTime: boolean } | null {
  if (!dateStr || !dateStr.trim()) return null;
  const raw = dateStr.trim();
  const { hours, minutes, hasTime } = parseTimeParts(timeStr);

  // 1. ISO YYYY-MM-DD
  const isoMatch = raw.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (isoMatch) {
    const d = new Date(
      Number(isoMatch[1]),
      Number(isoMatch[2]) - 1,
      Number(isoMatch[3]),
      hours,
      minutes,
      0,
      0
    );
    return Number.isNaN(d.getTime()) ? null : { date: d, hasTime };
  }

  // 2. DD/MM/YYYY o DD-MM-YYYY
  const euMatch = raw.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})/);
  if (euMatch) {
    const d = new Date(
      Number(euMatch[3]),
      Number(euMatch[2]) - 1,
      Number(euMatch[1]),
      hours,
      minutes,
      0,
      0
    );
    return Number.isNaN(d.getTime()) ? null : { date: d, hasTime };
  }

  // 3. Texto español: "1 ene 2027", "28 dic 2026", "1 de enero de 2027"
  const normalized = raw
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\./g, "");
  const esMatch = normalized.match(
    /(\d{1,2})\s+(?:de\s+)?([a-z]+)(?:\s+(?:de\s+)?(\d{4}))?/
  );
  if (esMatch) {
    const day = Number(esMatch[1]);
    const monthKey = esMatch[2];
    const monthIndex = SPANISH_MONTHS[monthKey];
    const year = esMatch[3]
      ? Number(esMatch[3])
      : fallbackYear ?? new Date().getFullYear();

    if (
      monthIndex !== undefined &&
      Number.isFinite(day) &&
      day >= 1 &&
      day <= 31 &&
      Number.isFinite(year)
    ) {
      const d = new Date(year, monthIndex, day, hours, minutes, 0, 0);
      return Number.isNaN(d.getTime()) ? null : { date: d, hasTime };
    }
  }

  return null;
}

function formatDayMonth(date: Date): string {
  return date
    .toLocaleDateString("es-ES", { day: "numeric", month: "short" })
    .replace(/\./g, "");
}

function formatDayMonthYear(date: Date): string {
  return date
    .toLocaleDateString("es-ES", {
      day: "numeric",
      month: "short",
      year: "numeric",
    })
    .replace(/\./g, "");
}

function diffCalendarDays(fromDate: Date, toDate: Date): number {
  const fromMid = new Date(
    fromDate.getFullYear(),
    fromDate.getMonth(),
    fromDate.getDate()
  ).getTime();
  const toMid = new Date(
    toDate.getFullYear(),
    toDate.getMonth(),
    toDate.getDate()
  ).getTime();
  return Math.round((toMid - fromMid) / 86_400_000);
}

export function TripCountdownCard({ trip }: TripCountdownCardProps) {
  const { passes } = useTripPasses(trip.id);
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  const schedule = useMemo(() => {
    const tripStartDate = parseIsoDateLocal(trip.start_date, false);
    const tripEndDate = parseIsoDateLocal(trip.end_date, true);
    const fallbackYear =
      tripStartDate?.getFullYear() ?? new Date().getFullYear();

    // 1. Buscar vuelo de ida en `trip_passes` (ej. MAD -> OTP)
    const outboundFlight: TripPass | undefined =
      passes.find((p) => p.legKey === "vuelo_ida") ??
      passes.find((p) => p.transportType === "flight");

    const parsedFlight = outboundFlight
      ? parsePassDateTime(
          outboundFlight.departure_date,
          outboundFlight.departure_time,
          tripEndDate?.getFullYear() ?? fallbackYear
        )
      : null;

    const targetDate = parsedFlight?.date ?? tripStartDate;
    if (!targetDate) return null;

    const hasTime = Boolean(parsedFlight?.hasTime);
    const destinationName =
      outboundFlight?.destinationCity?.trim() || getTripShortLabel(trip);

    const targetMeta = hasTime
      ? `${formatDayMonthYear(targetDate)} · ${pad2(
          targetDate.getHours()
        )}:${pad2(targetDate.getMinutes())}`
      : formatDayMonthYear(targetDate);

    // 2. Buscar tramo previo antes del vuelo (ej. Iryo ZAZ -> MAD el 28 dic 2026)
    let priorLeg: {
      date: Date;
      destinationCity: string;
      transportType: "train" | "flight";
    } | null = null;

    for (const pass of passes) {
      if (outboundFlight && String(pass.id) === String(outboundFlight.id)) {
        continue;
      }
      const parsed = parsePassDateTime(
        pass.departure_date,
        pass.departure_time,
        fallbackYear
      );
      if (!parsed) continue;
      if (parsed.date.getTime() < targetDate.getTime()) {
        if (!priorLeg || parsed.date.getTime() < priorLeg.date.getTime()) {
          priorLeg = {
            date: parsed.date,
            destinationCity: pass.destinationCity || pass.destinationCode,
            transportType: pass.transportType,
          };
        }
      }
    }

    return {
      targetDate,
      targetMs: targetDate.getTime(),
      destinationName,
      targetMeta,
      tripStartDate,
      tripEndDate,
      priorLeg,
    };
  }, [passes, trip]);

  if (!schedule) return null;

  const nowDate = new Date(nowMs);
  const {
    targetDate,
    targetMs,
    destinationName,
    targetMeta,
    tripStartDate,
    tripEndDate,
    priorLeg,
  } = schedule;

  const isBeforeTarget = nowMs < targetMs;
  const isDuringTrip =
    !isBeforeTarget &&
    tripEndDate !== null &&
    nowMs <= tripEndDate.getTime();

  // Estado 1: Cuenta atrás activa
  if (isBeforeTarget) {
    const { days, hours, minutes, seconds } = splitCountdownDuration(
      targetMs - nowMs
    );

    const showPriorLeg =
      priorLeg !== null && priorLeg.date.getTime() > nowMs;
    const priorDays = showPriorLeg
      ? diffCalendarDays(nowDate, priorLeg.date)
      : 0;
    const priorLabel = showPriorLeg
      ? priorDays <= 0
        ? `Salida a ${priorLeg.destinationCity} hoy (${formatDayMonth(
            priorLeg.date
          )})`
        : priorDays === 1
        ? `Salida a ${priorLeg.destinationCity} mañana (${formatDayMonth(
            priorLeg.date
          )})`
        : `Salida a ${priorLeg.destinationCity} en ${priorDays} días (${formatDayMonth(
            priorLeg.date
          )})`
      : null;

    const units = [
      { value: String(days), label: "Días" },
      { value: pad2(hours), label: "Horas" },
      { value: pad2(minutes), label: "Min" },
      { value: pad2(seconds), label: "Seg" },
    ] as const;

    return (
      <section
        aria-label={`Cuenta atrás hacia ${destinationName}`}
        className="rounded-3xl border border-black/[0.06] bg-white p-4 shadow-[0_2px_12px_rgba(0,0,0,0.03)] dark:border-white/10 dark:bg-[#1C1C1E] dark:shadow-none"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[var(--hig-accent-soft)] text-[var(--hig-accent)]">
              <Plane className="h-3.5 w-3.5" />
            </span>
            <p className="truncate text-[13px] font-semibold text-[var(--hig-label)]">
              Cuenta atrás · {destinationName}
            </p>
          </div>
          <span className="tabular-nums shrink-0 rounded-full bg-[var(--hig-fill-subtle)] px-2.5 py-1 text-[11px] font-semibold text-[var(--hig-label-secondary)]">
            {targetMeta}
          </span>
        </div>

        <div className="mt-3 grid grid-cols-4 gap-2">
          {units.map((u) => (
            <div
              key={u.label}
              className="flex flex-col items-center justify-center rounded-2xl bg-[#F2F2F7] px-1 py-2.5 text-center dark:bg-white/[0.06]"
            >
              <span className="tabular-nums text-[23px] leading-none font-bold tracking-tight text-[var(--hig-label)] sm:text-[26px]">
                {u.value}
              </span>
              <span className="mt-1 text-[10px] font-semibold tracking-wider text-[var(--hig-label-secondary)] uppercase">
                {u.label}
              </span>
            </div>
          ))}
        </div>

        {priorLabel && priorLeg && (
          <div className="mt-3 flex items-center gap-1.5 border-t border-black/[0.06] pt-2.5 text-[12px] font-medium text-[var(--hig-label-secondary)] dark:border-white/[0.08]">
            {priorLeg.transportType === "train" ? (
              <TrainFront className="h-3.5 w-3.5 shrink-0 text-[var(--hig-accent)]" />
            ) : (
              <Plane className="h-3.5 w-3.5 shrink-0 text-[var(--hig-accent)]" />
            )}
            <span className="tabular-nums truncate">{priorLabel}</span>
          </div>
        )}
      </section>
    );
  }

  // Estado 2: Durante el viaje
  if (isDuringTrip && tripEndDate) {
    const startRef = tripStartDate ?? targetDate;
    const totalDays = Math.max(1, diffCalendarDays(startRef, tripEndDate) + 1);
    const currentDay = Math.min(
      totalDays,
      Math.max(1, diffCalendarDays(startRef, nowDate) + 1)
    );
    const progressPct = Math.round((currentDay / totalDays) * 100);

    return (
      <section
        aria-label={`En viaje a ${destinationName}`}
        className="rounded-3xl border border-black/[0.06] bg-white p-4 shadow-[0_2px_12px_rgba(0,0,0,0.03)] dark:border-white/10 dark:bg-[#1C1C1E] dark:shadow-none"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--hig-green)]/15 text-[var(--hig-green)]">
              <Sparkles className="h-4 w-4" />
            </span>
            <div className="min-w-0">
              <span className="inline-flex items-center rounded-full bg-[var(--hig-green)]/15 px-2 py-0.5 text-[11px] font-bold text-[#248A3D] dark:text-[#30D158]">
                ¡En viaje!
              </span>
              <p className="mt-0.5 truncate text-[15px] font-bold text-[var(--hig-label)]">
                Disfrutando de {destinationName}
              </p>
            </div>
          </div>
          <span className="tabular-nums shrink-0 text-[13px] font-bold text-[var(--hig-label)]">
            Día {currentDay} de {totalDays}
          </span>
        </div>

        <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-[#F2F2F7] dark:bg-white/[0.08]">
          <div
            className="h-full rounded-full bg-[var(--hig-green)] transition-all duration-500"
            style={{ width: `${progressPct}%` }}
          />
        </div>
      </section>
    );
  }

  // Estado 3: Viaje completado
  const startRef = tripStartDate ?? targetDate;
  const livedDays =
    tripEndDate !== null
      ? Math.max(1, diffCalendarDays(startRef, tripEndDate) + 1)
      : null;

  return (
    <section
      aria-label={`Viaje completado: ${destinationName}`}
      className="rounded-3xl border border-black/[0.06] bg-white p-4 shadow-[0_2px_12px_rgba(0,0,0,0.03)] dark:border-white/10 dark:bg-[#1C1C1E] dark:shadow-none"
    >
      <div className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--hig-accent-soft)] text-[var(--hig-accent)]">
            <CheckCircle2 className="h-4.5 w-4.5" />
          </span>
          <div className="min-w-0">
            <p className="text-[15px] font-bold text-[var(--hig-label)]">
              Viaje completado
            </p>
            <p className="tabular-nums text-[12px] text-[var(--hig-label-secondary)]">
              {livedDays !== null
                ? `${livedDays} ${
                    livedDays === 1 ? "día vivido" : "días vividos"
                  } juntos en ${destinationName}`
                : `Recuerdos guardados de ${destinationName}`}
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}

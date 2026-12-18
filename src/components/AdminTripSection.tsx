import { useEffect, useState, type ChangeEvent, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import {
  CheckCircle2,
  ChevronDown,
  FileUp,
  Gift,
  Loader2,
  Lock,
  Plane,
  QrCode,
  RotateCcw,
  Sparkles,
  TrainFront,
  Unlock,
  Wallet,
} from "lucide-react";
import { toast } from "sonner";
import { useAppSettings } from "../hooks/useAppSettings";
import { useTripPasses, type TripPass } from "../hooks/useTripPasses";

interface AdminTripSectionProps {
  onCloseDrawer: () => void;
}

function getErrorMessage(err: unknown, fallback: string): string {
  if (err && typeof err === "object" && "message" in err) {
    const msg = String((err as { message?: unknown }).message || "").trim();
    if (msg) return msg;
  }
  return fallback;
}

interface TripLegAccordionRowProps {
  pass: TripPass;
  isOpen: boolean;
  onToggleOpen: () => void;
}

function TripLegAccordionRow({
  pass,
  isOpen,
  onToggleOpen,
}: TripLegAccordionRowProps) {
  const { updatePass, uploadDocument, uploadPkpass } = useTripPasses();

  const [busyAction, setBusyAction] = useState<string | null>(null);

  const [departureDate, setDepartureDate] = useState(pass.departure_date);
  const [departureTime, setDepartureTime] = useState(pass.departure_time);
  const [arrivalTime, setArrivalTime] = useState(pass.arrival_time);
  const [refCode, setRefCode] = useState(pass.ref_code);
  const [details, setDetails] = useState(pass.details);
  const [unlockNote, setUnlockNote] = useState(pass.unlockNote);

  // Sincroniza inputs locales cada vez que llegan datos frescos de `trip_passes`
  useEffect(() => {
    setDepartureDate(pass.departure_date);
    setDepartureTime(pass.departure_time);
    setArrivalTime(pass.arrival_time);
    setRefCode(pass.ref_code);
    setDetails(pass.details);
    setUnlockNote(pass.unlockNote);
  }, [
    pass.departure_date,
    pass.departure_time,
    pass.arrival_time,
    pass.ref_code,
    pass.details,
    pass.unlockNote,
  ]);

  const isTrain = pass.transportType === "train";

  const handleToggleLock = async () => {
    setBusyAction("lock");
    try {
      await updatePass({ pass, input: { is_locked: !pass.isLocked } });
      toast.success(
        !pass.isLocked
          ? `${pass.title} bloqueado (aviso 24h)`
          : `${pass.title} desbloqueado`
      );
    } catch (err) {
      toast.error(getErrorMessage(err, "No se pudo cambiar el estado"));
    } finally {
      setBusyAction(null);
    }
  };

  const handleUploadDoc = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    setBusyAction("doc");
    try {
      await uploadDocument({ pass, file });
      toast.success(`Billete de ${pass.title} subido`);
    } catch (err) {
      console.error("Error subiendo billete:", err);
      toast.error(getErrorMessage(err, "No se pudo subir el archivo"));
    } finally {
      setBusyAction(null);
    }
  };

  const handleUploadPkpass = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    // Validación por extensión en lugar de atributo `accept` (evita archivos atenuados en iOS Safari)
    if (!file.name.toLowerCase().endsWith(".pkpass")) {
      toast.error("Selecciona un archivo con extensión .pkpass de Apple Wallet");
      return;
    }

    setBusyAction("pkpass");
    try {
      await uploadPkpass({ pass, file });
      toast.success(`Apple Wallet (.pkpass) de ${pass.title} listo`);
    } catch (err) {
      console.error("Error subiendo .pkpass:", err);
      toast.error(getErrorMessage(err, "No se pudo subir el .pkpass"));
    } finally {
      setBusyAction(null);
    }
  };

  const handleSaveMeta = async (e: FormEvent) => {
    e.preventDefault();
    setBusyAction("meta");
    try {
      await updatePass({
        pass,
        input: {
          departure_date: departureDate,
          departure_time: departureTime,
          arrival_time: arrivalTime,
          ref_code: refCode.trim().toUpperCase(),
          details,
          unlock_note: unlockNote,
        },
      });
      toast.success(`Datos de ${pass.title} guardados`);
      onToggleOpen();
    } catch (err) {
      console.error("Error guardando tramo:", err);
      toast.error(getErrorMessage(err, "No se pudieron guardar los datos"));
    } finally {
      setBusyAction(null);
    }
  };

  const compactSubline = [
    pass.departure_date,
    pass.departure_time,
    pass.ref_code,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <div className="w-full min-w-0">
      {/* Fila compacta del acordeón */}
      <button
        type="button"
        onClick={onToggleOpen}
        aria-expanded={isOpen}
        className="flex min-h-[58px] w-full min-w-0 items-center gap-2.5 px-3.5 py-2.5 text-left transition active:bg-[var(--hig-fill)]"
      >
        <span
          className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] ${
            isTrain
              ? "bg-[#C81E2B]/15 text-[#C81E2B] dark:text-[#FF5E57]"
              : "bg-[#AF52DE]/15 text-[#8944AB] dark:text-[#BF5AF2]"
          }`}
        >
          {isTrain ? (
            <TrainFront className="h-4 w-4" />
          ) : (
            <Plane className="h-4 w-4" />
          )}
        </span>

        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <span className="tabular-nums truncate text-[14px] font-bold text-[var(--hig-label)]">
              {pass.originCode} → {pass.destinationCode}
            </span>
            <span className="truncate text-[12px] font-medium text-[var(--hig-label-tertiary)]">
              {pass.carrier}
            </span>
          </div>
          <p className="tabular-nums truncate text-[11.5px] text-[var(--hig-label-secondary)]">
            {compactSubline || pass.title}
          </p>
        </div>

        <span
          className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[10.5px] font-bold ${
            pass.isLocked
              ? "bg-[var(--hig-orange)]/16 text-[#C93400] dark:text-[#FF9F0A]"
              : "bg-[var(--hig-green)]/15 text-[#248A3D] dark:text-[#30D158]"
          }`}
        >
          {pass.isLocked ? (
            <>
              <Lock className="h-2.5 w-2.5" />
              <span>Bloqueado</span>
            </>
          ) : (
            <>
              <Unlock className="h-2.5 w-2.5" />
              <span>Abierto</span>
            </>
          )}
        </span>

        <ChevronDown
          className={`h-4 w-4 shrink-0 text-[var(--hig-label-tertiary)] transition-transform ${
            isOpen ? "rotate-180" : "rotate-0"
          }`}
        />
      </button>

      {/* Panel desplegado del tramo (solo 1 abierto a la vez) */}
      {isOpen && (
        <div className="flex flex-col gap-2.5 border-t border-[var(--hig-separator)] bg-[var(--hig-surface)]/55 px-3.5 pt-3 pb-3.5">
          {/* Toggle rápido Bloqueado / Abierto */}
          <div className="flex items-center justify-between gap-2">
            <span className="text-[12px] font-semibold text-[var(--hig-label-secondary)]">
              Estado del billete
            </span>
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={handleToggleLock}
              className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-full px-3 text-[12px] font-bold transition active:scale-95 disabled:opacity-50 ${
                pass.isLocked
                  ? "bg-[var(--hig-orange)]/16 text-[#C93400] dark:text-[#FF9F0A]"
                  : "bg-[var(--hig-green)]/15 text-[#248A3D] dark:text-[#30D158]"
              }`}
            >
              {busyAction === "lock" ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : pass.isLocked ? (
                <Lock className="h-3.5 w-3.5" />
              ) : (
                <Unlock className="h-3.5 w-3.5" />
              )}
              <span>
                {pass.isLocked ? "Desbloquear tramo" : "Bloquear (aviso 24h)"}
              </span>
            </button>
          </div>

          {/* Botones de subida Billete (PDF/img) + Apple Wallet (.pkpass sin atributo accept) */}
          <div className="grid grid-cols-2 gap-2">
            <label className="flex min-h-[42px] cursor-pointer items-center justify-center gap-1.5 rounded-[10px] border border-[var(--hig-border)] bg-[var(--hig-surface)] px-2.5 text-[12px] font-semibold text-[var(--hig-label)] transition active:scale-[0.98]">
              <input
                type="file"
                accept=".pdf,image/*"
                onChange={handleUploadDoc}
                disabled={busyAction !== null}
                className="sr-only"
              />
              {busyAction === "doc" ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin text-[var(--hig-accent)]" />
              ) : pass.documentUrl ? (
                <CheckCircle2 className="h-3.5 w-3.5 text-[var(--hig-green)]" />
              ) : (
                <FileUp className="h-3.5 w-3.5 text-[var(--hig-accent)]" />
              )}
              <span className="truncate">
                {pass.documentUrl ? "Cambiar billete" : "Subir billete"}
              </span>
            </label>

            <label className="flex min-h-[42px] cursor-pointer items-center justify-center gap-1.5 rounded-[10px] border border-[var(--hig-border)] bg-[var(--hig-surface)] px-2.5 text-[12px] font-semibold text-[var(--hig-label)] transition active:scale-[0.98]">
              <input
                type="file"
                onChange={handleUploadPkpass}
                disabled={busyAction !== null}
                className="sr-only"
              />
              {busyAction === "pkpass" ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin text-[var(--hig-accent)]" />
              ) : pass.pkpassUrl ? (
                <CheckCircle2 className="h-3.5 w-3.5 text-[var(--hig-green)]" />
              ) : (
                <Wallet className="h-3.5 w-3.5 text-[var(--hig-accent)]" />
              )}
              <span className="truncate">
                {pass.pkpassUrl ? "Cambiar .pkpass" : "Subir .pkpass"}
              </span>
            </label>
          </div>

          {/* Formulario de horario, localizador y detalles */}
          <form onSubmit={handleSaveMeta} className="flex flex-col gap-2">
            <input
              type="text"
              value={departureDate}
              onChange={(e) => setDepartureDate(e.target.value)}
              placeholder="Fecha (ej. 28 dic 2026)"
              className="min-h-[44px] w-full min-w-0 rounded-[10px] border border-[var(--hig-border)] bg-[var(--hig-surface)] px-3 text-base text-[var(--hig-label)] placeholder:text-[var(--hig-label-tertiary)]"
            />

            <div className="grid grid-cols-2 gap-2">
              <input
                type="text"
                value={departureTime}
                onChange={(e) => setDepartureTime(e.target.value)}
                placeholder="Salida (ej. 09:15)"
                className="min-h-[44px] w-full min-w-0 rounded-[10px] border border-[var(--hig-border)] bg-[var(--hig-surface)] px-3 text-base text-[var(--hig-label)] placeholder:text-[var(--hig-label-tertiary)]"
              />
              <input
                type="text"
                value={arrivalTime}
                onChange={(e) => setArrivalTime(e.target.value)}
                placeholder="Llegada (ej. 10:35)"
                className="min-h-[44px] w-full min-w-0 rounded-[10px] border border-[var(--hig-border)] bg-[var(--hig-surface)] px-3 text-base text-[var(--hig-label)] placeholder:text-[var(--hig-label-tertiary)]"
              />
            </div>

            <input
              type="text"
              value={refCode}
              onChange={(e) => setRefCode(e.target.value.toUpperCase())}
              placeholder="Localizador (ej. ABC123)"
              autoCapitalize="characters"
              autoCorrect="off"
              spellCheck={false}
              className="min-h-[44px] w-full min-w-0 rounded-[10px] border border-[var(--hig-border)] bg-[var(--hig-surface)] px-3 font-mono text-base uppercase text-[var(--hig-label)] placeholder:font-sans placeholder:normal-case placeholder:text-[var(--hig-label-tertiary)]"
            />

            <textarea
              rows={2}
              value={details}
              onChange={(e) => setDetails(e.target.value)}
              placeholder="Detalles (coche, asiento, terminal, equipaje…)"
              className="w-full min-w-0 resize-none rounded-[10px] border border-[var(--hig-border)] bg-[var(--hig-surface)] px-3 py-2.5 text-base leading-snug text-[var(--hig-label)] placeholder:text-[var(--hig-label-tertiary)]"
            />

            <input
              type="text"
              value={unlockNote}
              onChange={(e) => setUnlockNote(e.target.value)}
              placeholder="Aviso cuando está bloqueado"
              className="min-h-[44px] w-full min-w-0 rounded-[10px] border border-[var(--hig-border)] bg-[var(--hig-surface)] px-3 text-base text-[var(--hig-label)] placeholder:text-[var(--hig-label-tertiary)]"
            />

            <button
              type="submit"
              disabled={busyAction === "meta"}
              className="min-h-[44px] w-full rounded-[10px] bg-[var(--hig-accent)] px-3 text-[14px] font-semibold text-white active:scale-[0.98] disabled:opacity-55"
            >
              {busyAction === "meta" ? "Guardando…" : "Guardar tramo"}
            </button>
          </form>
        </div>
      )}
    </div>
  );
}

export function AdminTripSection({ onCloseDrawer }: AdminTripSectionProps) {
  const navigate = useNavigate();
  const { settings, updateSettings, isUpdating } = useAppSettings();
  const { passes, isLoading } = useTripPasses();
  const [openPassId, setOpenPassId] = useState<string | null>(null);

  const handleToggleTripWidget = async (visible: boolean) => {
    try {
      await updateSettings({ trip_widget_visible: visible });
      toast.success(
        visible
          ? "Tarjeta del viaje visible en Hoy"
          : "Tarjeta del viaje oculta en Hoy"
      );
    } catch {
      toast.error("No se pudo actualizar la visibilidad");
    }
  };

  const handleResetSurprise = async () => {
    try {
      await updateSettings({
        gift_unlocked: false,
        gift_claimed: false,
        gift_claimed_at: null,
        trip_widget_visible: false,
      });
      toast.success("Sorpresa reseteada (sin escanear)");
    } catch {
      toast.error("No se pudo resetear la sorpresa");
    }
  };

  const giftPhase: "locked" | "unlocked" | "claimed" = settings.gift_claimed
    ? "claimed"
    : settings.gift_unlocked
    ? "unlocked"
    : "locked";

  const giftPhaseLabel =
    giftPhase === "claimed"
      ? "Canjeado"
      : giftPhase === "unlocked"
      ? "Pendiente de abrir"
      : "Sin escanear";

  const giftPhaseClasses =
    giftPhase === "claimed"
      ? "bg-[var(--hig-green)]/15 text-[#248A3D] dark:text-[#30D158]"
      : giftPhase === "unlocked"
      ? "bg-[var(--hig-accent-soft)] text-[var(--hig-accent)]"
      : "bg-[var(--hig-fill)] text-[var(--hig-label-secondary)]";

  const claimedDateText = settings.gift_claimed_at
    ? new Date(settings.gift_claimed_at).toLocaleDateString("es-ES", {
        day: "numeric",
        month: "short",
        hour: "2-digit",
        minute: "2-digit",
      })
    : null;

  return (
    <div className="flex w-full max-w-full min-w-0 flex-col gap-3.5">
      {/* Estado del regalo en 3 pasos */}
      <div className="flex flex-col gap-2">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-[12px] font-semibold tracking-wider text-[var(--hig-label-secondary)] uppercase">
            Estado del regalo
          </h3>
          <span
            className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${giftPhaseClasses}`}
          >
            <Gift className="h-3 w-3" />
            <span>{giftPhaseLabel}</span>
          </span>
        </div>

        <div className="grid grid-cols-3 gap-1.5 text-center">
          {(
            [
              { id: "locked", label: "1. Sin escanear" },
              { id: "unlocked", label: "2. Desbloqueado" },
              { id: "claimed", label: "3. Canjeado" },
            ] as const
          ).map((phase) => {
            const active = giftPhase === phase.id;
            return (
              <div
                key={phase.id}
                className={`rounded-[10px] border px-2 py-1.5 text-[11px] font-semibold ${
                  active
                    ? "border-[var(--hig-accent)] bg-[var(--hig-accent-soft)] text-[var(--hig-accent)]"
                    : "border-[var(--hig-border)] bg-[var(--hig-fill-subtle)] text-[var(--hig-label-tertiary)]"
                }`}
              >
                {phase.label}
              </div>
            );
          })}
        </div>
      </div>

      {/* Toggle mostrar tarjeta del viaje en Hoy */}
      <label className="flex min-h-[54px] cursor-pointer items-center justify-between gap-3 rounded-[14px] border border-[var(--hig-border)] bg-[var(--hig-fill-subtle)] px-3.5 py-2.5">
        <div className="min-w-0">
          <p className="text-[15px] font-semibold text-[var(--hig-label)]">
            Mostrar tarjeta del viaje en Hoy
          </p>
          <p className="text-[12px] text-[var(--hig-label-secondary)]">
            {claimedDateText
              ? `Canjeado el ${claimedDateText}`
              : "Actívalo para mostrar el acceso rápido"}
          </p>
        </div>
        <input
          type="checkbox"
          checked={settings.trip_widget_visible}
          onChange={(e) => handleToggleTripWidget(e.target.checked)}
          className="sr-only"
        />
        <span
          aria-hidden="true"
          className={`relative inline-flex h-[31px] w-[51px] shrink-0 items-center rounded-full transition-colors ${
            settings.trip_widget_visible
              ? "bg-[var(--hig-green)]"
              : "bg-[var(--hig-fill-strong)]"
          }`}
        >
          <span
            className={`inline-block h-[27px] w-[27px] rounded-full bg-white shadow transition-transform ${
              settings.trip_widget_visible
                ? "translate-x-[22px]"
                : "translate-x-[2px]"
            }`}
          />
        </span>
      </label>

      {/* Accesos rápidos */}
      <div className="flex flex-col gap-2">
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => {
              onCloseDrawer();
              navigate("/sorpresa");
            }}
            className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-[12px] bg-[var(--hig-accent-soft)] px-2.5 text-[12px] font-semibold text-[var(--hig-accent)] transition active:scale-[0.98]"
          >
            <QrCode className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">Ver #/sorpresa</span>
          </button>

          <button
            type="button"
            onClick={() => {
              onCloseDrawer();
              navigate("/abrir-regalo");
            }}
            className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-[12px] bg-[var(--hig-accent-soft)] px-2.5 text-[12px] font-semibold text-[var(--hig-accent)] transition active:scale-[0.98]"
          >
            <Sparkles className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">Probar #/abrir-regalo</span>
          </button>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => {
              onCloseDrawer();
              navigate("/viaje");
            }}
            className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-[12px] border border-[var(--hig-border)] bg-[var(--hig-surface)] px-2.5 text-[12px] font-semibold text-[var(--hig-label)] active:scale-[0.98]"
          >
            <Wallet className="h-3.5 w-3.5 shrink-0 text-[var(--hig-accent)]" />
            <span className="truncate">Abrir Cartera</span>
          </button>

          <button
            type="button"
            disabled={isUpdating}
            onClick={handleResetSurprise}
            className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-[12px] border border-[var(--hig-red)]/25 bg-[var(--hig-red)]/10 px-2.5 text-[12px] font-semibold text-[var(--hig-red)] transition active:scale-[0.98] disabled:opacity-50"
          >
            <RotateCcw className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">Resetear regalo</span>
          </button>
        </div>
      </div>

      {/* Acordeón compacto de los 4 tramos (máx. 1 abierto a la vez) */}
      <div className="flex flex-col gap-2 border-t border-[var(--hig-separator)] pt-3.5">
        <span className="text-[12px] font-semibold tracking-wider text-[var(--hig-label-secondary)] uppercase">
          Billetes y Apple Wallet (.pkpass)
        </span>
        {isLoading ? (
          <div className="h-28 animate-pulse rounded-2xl bg-[var(--hig-fill-subtle)]" />
        ) : passes.length === 0 ? (
          <p className="rounded-2xl bg-[var(--hig-fill-subtle)] p-3 text-[13px] text-[var(--hig-label-secondary)]">
            No se encontraron filas en <code>trip_passes</code>.
          </p>
        ) : (
          <div className="divide-y divide-[var(--hig-separator)] overflow-hidden rounded-2xl border border-[var(--hig-border)] bg-[var(--hig-fill-subtle)]">
            {passes.map((pass) => {
              const idKey = String(pass.id);
              const isOpen = openPassId === idKey;
              return (
                <TripLegAccordionRow
                  key={idKey}
                  pass={pass}
                  isOpen={isOpen}
                  onToggleOpen={() =>
                    setOpenPassId((prev) => (prev === idKey ? null : idKey))
                  }
                />
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

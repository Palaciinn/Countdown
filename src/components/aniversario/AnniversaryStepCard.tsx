import { useRef, useState, type ChangeEvent } from "react";
import {
  Camera,
  Check,
  CheckCircle2,
  ChevronDown,
  Clock,
  ExternalLink,
  Eye,
  Gift,
  Heart,
  ImagePlus,
  Loader2,
  Lock,
  MapPin,
  Navigation,
  Plane,
  ScanLine,
  ShieldAlert,
  Sparkles,
  Star,
  Store,
  Ticket,
  Unlock,
} from "lucide-react";
import { toast } from "sonner";
import {
  FALLBACK_STEP3_PLACES,
  formatLiveCountdown,
  formatShortHour,
  type AnniversaryStep,
  type EvaluatedStep,
} from "../../hooks/useAnniversary";
import { sanitizeHttpUrl } from "../nosotros/nosotrosTypes";

export type Step8ScanPhase = "idle" | "analyzing" | "scanning" | "detected";

interface AnniversaryStepCardProps {
  evaluated: EvaluatedStep;
  nowMs: number;
  isAngel: boolean;
  archiveMode?: boolean;
  isLast: boolean;
  hideBottomRail?: boolean;
  isNextLocked: boolean;
  isFarLocked: boolean;
  canCollapse: boolean;
  isCollapsed: boolean;
  onToggleCollapse?: () => void;
  step8ScanPhase?: Step8ScanPhase;
  step8CelebrationFlash?: boolean;
  onReveal: (stepNumber: number) => Promise<void>;
  onManualUnlock: (stepNumber: number) => Promise<void>;
  onToggleSkipPhoto: (stepNumber: number, nextSkip: boolean) => Promise<void>;
  onUploadCover: (step: AnniversaryStep, file: File) => Promise<void>;
  onUploadTicket: (step: AnniversaryStep, file: File) => Promise<void>;
  onUploadExtraPlaceImage: (
    step: AnniversaryStep,
    placeIndex: number,
    file: File
  ) => Promise<void>;
  onSelectMemoryFile: (step: AnniversaryStep, file: File) => void;
  onOpenFullscreenImage: (
    url: string,
    title: string,
    downloadable?: boolean
  ) => void;
  onOpenGrandGift?: () => void;
  onOpenRomaniaTrip?: () => void;
}

const PHOTO_ELIGIBLE_STEPS = new Set([4, 6, 7]);
const GAME_GRANCASA_FALLBACK_MAPS =
  "https://www.google.com/maps/search/?api=1&query=GAME+GranCasa+Zaragoza";

export function AnniversaryStepCard({
  evaluated,
  nowMs,
  isAngel,
  archiveMode = false,
  isLast,
  hideBottomRail = false,
  isNextLocked,
  isFarLocked,
  canCollapse,
  isCollapsed,
  onToggleCollapse,
  step8ScanPhase = "idle",
  step8CelebrationFlash = false,
  onReveal,
  onManualUnlock,
  onToggleSkipPhoto,
  onUploadCover,
  onUploadTicket,
  onUploadExtraPlaceImage,
  onSelectMemoryFile,
  onOpenFullscreenImage,
  onOpenGrandGift,
  onOpenRomaniaTrip,
}: AnniversaryStepCardProps) {
  const {
    step,
    prevStep,
    unlockAtMs,
    isBeforeScheduledTime,
    prevRevealed,
    prevPhotoSatisfied,
    state: rawState,
  } = evaluated;

  // En modo Archivo (Recuerdo), todos los regalos se muestran revelados y en lectura limpia
  const state = archiveMode ? "revealed" : rawState;

  const coverInputRef = useRef<HTMLInputElement>(null);
  const ticketInputRef = useRef<HTMLInputElement>(null);
  const placeInputRef = useRef<HTMLInputElement>(null);
  const placeIndexTargetRef = useRef<number>(0);
  const memoryInputRef = useRef<HTMLInputElement>(null);
  const prevMemoryInputRef = useRef<HTMLInputElement>(null);

  const [busyAction, setBusyAction] = useState<string | null>(null);

  // Simetría: Regalo 1 siempre muestra el badge "09:00" (hora de desbloqueo del día)
  const hourLabel =
    step.step_number === 1 ? "09:00" : formatShortHour(step.unlock_at);
  const safeMapsUrl = sanitizeHttpUrl(step.maps_url);
  const isFinalGift = step.step_number === 8;
  const isStep3 = step.step_number === 3;
  const isStep6 = step.step_number === 6;

  // Controles de Angel: ocultos por completo en modo Archivo o si no hay botones útiles
  const canUploadTicketAndCover = !archiveMode && step.asset_is_ticket;
  const canUploadLocationPhoto =
    !archiveMode && !step.asset_is_ticket && PHOTO_ELIGIBLE_STEPS.has(step.step_number);
  const canManualUnlockOverride =
    !archiveMode && !step.is_revealed && state === "waiting_time";
  const canToggleSkipPhoto =
    !archiveMode &&
    !step.is_revealed &&
    step.step_number > 1 &&
    step.requires_prev_photo &&
    (!prevPhotoSatisfied || step.skip_photo_gate);

  const hasAdminControls =
    canUploadTicketAndCover ||
    canUploadLocationPhoto ||
    canManualUnlockOverride ||
    canToggleSkipPhoto;

  const handleRevealClick = async () => {
    setBusyAction("reveal");
    try {
      await onReveal(step.step_number);
      try {
        navigator.vibrate?.([20, 30, 45]);
      } catch {}
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "No se pudo descubrir el regalo"
      );
    } finally {
      setBusyAction(null);
    }
  };

  const handleManualUnlockClick = async () => {
    setBusyAction("unlock");
    try {
      await onManualUnlock(step.step_number);
      toast.success(`Regalo ${step.step_number} desbloqueado`);
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "No se pudo desbloquear"
      );
    } finally {
      setBusyAction(null);
    }
  };

  const handleToggleSkipClick = async () => {
    setBusyAction("skip");
    try {
      await onToggleSkipPhoto(step.step_number, !step.skip_photo_gate);
      toast.success(
        !step.skip_photo_gate
          ? "Requisito de foto saltado en este regalo"
          : "Requisito de foto restaurado"
      );
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "No se pudo actualizar el ajuste"
      );
    } finally {
      setBusyAction(null);
    }
  };

  const handleCoverFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setBusyAction("cover");
    try {
      await onUploadCover(step, file);
      toast.success(
        step.asset_is_ticket ? "Portada subida" : "Foto del regalo subida"
      );
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "No se pudo subir la foto"
      );
    } finally {
      setBusyAction(null);
    }
  };

  const handleTicketFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setBusyAction("ticket");
    try {
      await onUploadTicket(step, file);
      toast.success("Entrada PNG subida con nitidez completa");
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "No se pudo subir la entrada"
      );
    } finally {
      setBusyAction(null);
    }
  };

  const handlePlaceFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    const idx = placeIndexTargetRef.current;
    setBusyAction(`place-${idx}`);
    try {
      await onUploadExtraPlaceImage(step, idx, file);
      toast.success("Foto del sitio actualizada");
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "No se pudo subir la foto"
      );
    } finally {
      setBusyAction(null);
    }
  };

  const handleMemoryPicked = (
    e: ChangeEvent<HTMLInputElement>,
    targetStep: AnniversaryStep
  ) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    onSelectMemoryFile(targetStep, file);
  };

  const step3Places =
    step.extra_places.length > 0 ? step.extra_places : FALLBACK_STEP3_PLACES;

  const displayMessage =
    step.message.trim() ||
    (step.step_number === 1
      ? "Empezamos despacio, necesito que estés lista para las 10:45 ¡Nos vamos!"
      : isFinalGift
      ? "Creo que Angel tiene algo que darte"
      : "");

  const displayTitle =
    step.title.trim() ||
    (isFinalGift ? "¡El gran regalo!" : `Regalo ${step.step_number}`);

  const displayPhotoPrompt =
    step.photo_prompt.trim() ||
    (isFinalGift ? "Sube una foto del regalo para desbloquearlo" : "");

  const isScanningStep8 = isFinalGift && step8ScanPhase !== "idle";
  const showScheduledCountdown =
    !step.is_revealed && isBeforeScheduledTime && unlockAtMs !== null;

  // Títulos coherentes al estar bloqueados (Regalos 1..7)
  const lockedHeading = isFinalGift
    ? "El gran final de la noche"
    : isNextLocked
    ? "Próximo regalo"
    : "Regalo bloqueado";

  // URL para el botón derecho de Regalo 6 ("Ver GAME") manteniendo simetría 50/50
  const gameUrl =
    sanitizeHttpUrl(step.extra_places[0]?.maps_url) ??
    GAME_GRANCASA_FALLBACK_MAPS;

  // Nodo de la línea temporal
  const isCompletedRegular =
    !isFinalGift && state === "revealed" && Boolean(step.memory_photo_url);

  const nodeClass = isFinalGift
    ? "h-10 w-10 border-transparent bg-gradient-to-br from-[#D4AF37] via-[#E11D48] to-[#FF375F] text-white shadow-[0_0_20px_rgba(212,175,55,0.42)]"
    : isCompletedRegular
    ? "h-8 w-8 border-transparent bg-[var(--hig-green)] text-white shadow-xs"
    : state === "revealed"
    ? "h-8 w-8 border-transparent bg-[var(--hig-accent)] text-white shadow-xs"
    : state === "ready_to_reveal" || state === "manual_early_ready"
    ? "h-8 w-8 border-[var(--hig-accent)] bg-[var(--hig-accent-soft)] text-[var(--hig-accent)]"
    : state === "needs_prev_photo"
    ? "h-8 w-8 border-[#FF9500]/50 bg-[#FF9500]/15 text-[#C93400] dark:text-[#FF9F0A]"
    : "h-8 w-8 border-[var(--hig-border)] bg-[var(--hig-surface)] text-[var(--hig-label-tertiary)]";

  // Superficie de la tarjeta
  const isCompactFarLocked = isFarLocked && !isFinalGift && state !== "revealed";
  const isCompactCollapsed = canCollapse && isCollapsed;

  const cardSurfaceClass = isFinalGift
    ? state === "revealed"
      ? "relative rounded-3xl border border-[#D4AF37]/40 bg-white p-6 shadow-[0_14px_40px_rgba(225,29,72,0.12)] dark:border-[#D4AF37]/35 dark:bg-[#1C1C1E] dark:shadow-[0_14px_42px_rgba(212,175,55,0.10)]"
      : "grand-final-shimmer relative rounded-3xl border border-[#D4AF37]/45 bg-white p-5 shadow-[0_12px_34px_rgba(212,175,55,0.12)] dark:border-[#D4AF37]/35 dark:bg-[#1C1C1E] dark:shadow-[0_12px_36px_rgba(212,175,55,0.09)]"
    : isCompactCollapsed
    ? "rounded-2xl border border-black/[0.06] bg-white px-3.5 py-2.5 shadow-[0_1px_6px_rgba(0,0,0,0.02)] dark:border-white/10 dark:bg-[#1C1C1E] dark:shadow-none"
    : isCompactFarLocked
    ? "rounded-2xl border border-black/[0.05] bg-white/85 px-3.5 py-3 dark:border-white/[0.08] dark:bg-[#1C1C1E]/80"
    : state === "ready_to_reveal" || state === "manual_early_ready"
    ? "rounded-3xl border border-[var(--hig-accent)]/35 bg-white p-4 shadow-[0_6px_22px_rgba(0,122,255,0.08)] dark:bg-[#1C1C1E]"
    : "rounded-3xl border border-black/[0.06] bg-white p-4 shadow-[0_2px_10px_rgba(0,0,0,0.03)] dark:border-white/10 dark:bg-[#1C1C1E] dark:shadow-none";

  const grandFinalBgStyle = isFinalGift
    ? {
        backgroundImage:
          "radial-gradient(circle at 90% 8%, rgba(212, 175, 55, 0.16), transparent 52%), radial-gradient(circle at 10% 94%, rgba(225, 29, 72, 0.13), transparent 54%)",
      }
    : undefined;

  return (
    <div className="relative flex w-full max-w-full min-w-0 gap-3">
      {/* Rail vertical del Timeline */}
      <div className="flex w-10 shrink-0 flex-col items-center">
        <div className="relative flex items-center justify-center">
          {isFinalGift && (
            <span
              aria-hidden="true"
              className="gift-halo-breathe pointer-events-none absolute -inset-2 rounded-full bg-gradient-to-br from-[#D4AF37]/35 to-[#FF2D55]/30 blur-md"
            />
          )}
          <div
            className={`relative flex shrink-0 items-center justify-center rounded-full border text-[13px] font-bold tabular-nums transition ${nodeClass}`}
          >
            {isFinalGift ? (
              <Gift className="h-5 w-5" />
            ) : state === "revealed" ? (
              step.memory_photo_url ? (
                <Check className="h-4 w-4 stroke-[2.75]" />
              ) : (
                step.step_number
              )
            ) : state === "ready_to_reveal" || state === "manual_early_ready" ? (
              <Gift className="h-4 w-4" />
            ) : state === "needs_prev_photo" ? (
              <Camera className="h-3.5 w-3.5" />
            ) : (
              <Lock className="h-3.5 w-3.5" />
            )}
          </div>
        </div>

        {!isLast && !hideBottomRail && (
          <div
            aria-hidden="true"
            className={`my-1 w-[2px] flex-1 rounded-full ${
              isCompletedRegular
                ? "bg-[var(--hig-green)]/40"
                : state === "revealed"
                ? "bg-[var(--hig-accent)]/35"
                : "bg-[var(--hig-separator)]"
            }`}
          />
        )}
      </div>

      {/* Tarjeta del regalo */}
      <article
        className={`mb-3.5 min-w-0 flex-1 overflow-hidden ${cardSurfaceClass}`}
        style={grandFinalBgStyle}
      >
        {/* Inputs ocultos de archivos */}
        <input
          ref={coverInputRef}
          type="file"
          accept="image/*"
          onChange={handleCoverFileChange}
          className="sr-only"
        />
        <input
          ref={ticketInputRef}
          type="file"
          accept="image/*"
          onChange={handleTicketFileChange}
          className="sr-only"
        />
        <input
          ref={placeInputRef}
          type="file"
          accept="image/*"
          onChange={handlePlaceFileChange}
          className="sr-only"
        />
        <input
          ref={memoryInputRef}
          type="file"
          accept="image/*"
          onChange={(e) => handleMemoryPicked(e, step)}
          className="sr-only"
        />
        {prevStep && (
          <input
            ref={prevMemoryInputRef}
            type="file"
            accept="image/*"
            onChange={(e) => handleMemoryPicked(e, prevStep)}
            className="sr-only"
          />
        )}

        {/* ============================================================
            VISTA PLEGADA PARA REGALOS COMPLETADOS (1..7)
            ============================================================ */}
        {isCompactCollapsed ? (
          <button
            type="button"
            onClick={onToggleCollapse}
            className="flex w-full min-w-0 items-center gap-3 text-left transition active:opacity-75"
          >
            {step.memory_photo_url && (
              <img
                src={step.memory_photo_url}
                alt={`Recuerdo de ${displayTitle}`}
                className="h-10 w-10 shrink-0 rounded-xl border border-black/10 object-cover dark:border-white/10"
              />
            )}

            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5">
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[#248A3D] dark:text-[#30D158]" />
                <span className="tabular-nums text-[10.5px] font-bold tracking-wider text-[var(--hig-label-secondary)] uppercase">
                  Regalo {step.step_number} de 8
                </span>
                {hourLabel && (
                  <span className="tabular-nums text-[10.5px] font-medium text-[var(--hig-label-tertiary)]">
                    · {hourLabel}
                  </span>
                )}
              </div>
              <p className="mt-0.5 truncate text-[15px] font-bold text-[var(--hig-label)]">
                {displayTitle}
              </p>
            </div>

            <ChevronDown className="h-4 w-4 shrink-0 text-[var(--hig-label-tertiary)]" />
          </button>
        ) : isCompactFarLocked ? (
          /* ============================================================
             VISTA COMPACTA PARA REGALOS BLOQUEADOS LEJANOS (entre próximo y 7)
             ============================================================ */
          <div>
            <div className="flex items-center justify-between gap-2">
              <span className="tabular-nums text-[10.5px] font-bold tracking-wider text-[var(--hig-label-tertiary)] uppercase">
                Regalo {step.step_number} de 8
              </span>
              {hourLabel && (
                <span className="tabular-nums inline-flex items-center gap-1 rounded-full bg-[var(--hig-fill-subtle)] px-2 py-0.5 text-[11px] font-semibold text-[var(--hig-label-secondary)]">
                  <Clock className="h-3 w-3" />
                  <span>{hourLabel}</span>
                </span>
              )}
            </div>

            <div className="mt-1.5 flex items-center justify-between gap-2">
              <span className="inline-flex min-w-0 items-center gap-1.5 text-[14px] font-semibold text-[var(--hig-label-secondary)]">
                <Lock className="h-3.5 w-3.5 shrink-0 text-[var(--hig-label-tertiary)]" />
                <span className="truncate">{lockedHeading}</span>
              </span>
              {showScheduledCountdown && unlockAtMs !== null && (
                <span className="tabular-nums shrink-0 rounded-full bg-[#F2F2F7] px-2.5 py-0.5 text-[12px] font-bold text-[var(--hig-label)] dark:bg-white/[0.06]">
                  {formatLiveCountdown(unlockAtMs - nowMs)}
                </span>
              )}
            </div>
          </div>
        ) : (
          /* ============================================================
             VISTA COMPLETA (Próximo regalo, Regalo 8 Hero, o Regalo revelado)
             ============================================================ */
          <>
            {/* Cabecera superior de la tarjeta */}
            <div className="flex items-center justify-between gap-2">
              {isFinalGift ? (
                <span className="inline-flex items-center gap-1 rounded-full border border-[#D4AF37]/40 bg-[#D4AF37]/15 px-2.5 py-0.5 text-[10.5px] font-extrabold tracking-wider text-[#9A7400] uppercase dark:border-[#D4AF37]/35 dark:bg-[#D4AF37]/20 dark:text-[#F5D061]">
                  <Star className="h-3 w-3 fill-current" />
                  <span>Gran Final</span>
                </span>
              ) : (
                <span className="tabular-nums text-[11px] font-bold tracking-wider text-[var(--hig-label-secondary)] uppercase">
                  Regalo {step.step_number} de 8
                </span>
              )}

              <div className="flex shrink-0 items-center gap-1.5">
                {hourLabel && (
                  <span className="tabular-nums inline-flex items-center gap-1 rounded-full bg-[var(--hig-fill-subtle)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--hig-label-secondary)]">
                    <Clock className="h-3 w-3" />
                    <span>{hourLabel}</span>
                  </span>
                )}
                {canCollapse && onToggleCollapse && (
                  <button
                    type="button"
                    onClick={onToggleCollapse}
                    aria-label="Plegar regalo completado"
                    className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-[var(--hig-fill-subtle)] text-[var(--hig-label-secondary)] transition active:scale-90"
                  >
                    <ChevronDown className="h-4 w-4 rotate-180" />
                  </button>
                )}
              </div>
            </div>

            {/* ============================================================
                ESTADO A: Esperando hora (`waiting_time`)
                ============================================================ */}
            {state === "waiting_time" && (
              <div className="mt-2.5 flex flex-col gap-2.5">
                <div>
                  <h2
                    className={`font-bold tracking-tight text-[var(--hig-label)] ${
                      isFinalGift ? "text-[21px]" : "text-[17px]"
                    }`}
                  >
                    {lockedHeading}
                  </h2>
                  {isFinalGift && (
                    <p className="mt-0.5 text-[13.5px] italic text-[var(--hig-label-secondary)]">
                      Todo el día nos ha traído hasta aquí...
                    </p>
                  )}
                </div>

                {showScheduledCountdown && unlockAtMs !== null && (
                  <div
                    className={`flex items-center justify-between gap-2 rounded-2xl px-3.5 ${
                      isFinalGift
                        ? "border border-[#D4AF37]/25 bg-[#D4AF37]/[0.08] py-3.5 dark:border-[#D4AF37]/20 dark:bg-white/[0.06]"
                        : "bg-[#F2F2F7] py-2.5 dark:bg-white/[0.06]"
                    }`}
                  >
                    <span className="text-[12px] font-semibold text-[var(--hig-label-secondary)]">
                      Se desbloquea en
                    </span>
                    <span
                      className={`tabular-nums font-bold tracking-tight text-[var(--hig-label)] ${
                        isFinalGift ? "text-[22px]" : "text-[17px]"
                      }`}
                    >
                      {formatLiveCountdown(unlockAtMs - nowMs)}
                    </span>
                  </div>
                )}

                {prevRevealed && !prevPhotoSatisfied && prevStep && (
                  <div className="rounded-2xl border border-[#FF9500]/25 bg-[#FF9500]/10 p-3">
                    <p className="text-[12.5px] leading-snug font-semibold text-[#B25000] dark:text-[#FFD60A]">
                      Sube una foto del regalo anterior para desbloquear este regalo
                    </p>
                    <button
                      type="button"
                      disabled={busyAction !== null}
                      onClick={() => prevMemoryInputRef.current?.click()}
                      className="mt-2.5 inline-flex min-h-[40px] w-full items-center justify-center gap-2 rounded-xl bg-[var(--hig-surface)] px-3.5 text-[13px] font-semibold text-[var(--hig-accent)] shadow-xs transition active:scale-[0.98] disabled:opacity-55"
                    >
                      <Camera className="h-4 w-4" />
                      <span>Subir foto del regalo {prevStep.step_number}</span>
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* ============================================================
                ESTADO B: Esperando a que se descubra el regalo anterior
                ============================================================ */}
            {state === "waiting_prev_step" && (
              <div className="mt-2.5 flex flex-col gap-2.5">
                <div>
                  <h2
                    className={`font-bold tracking-tight text-[var(--hig-label)] ${
                      isFinalGift ? "text-[21px]" : "text-[17px]"
                    }`}
                  >
                    {lockedHeading}
                  </h2>
                  {isFinalGift && (
                    <p className="mt-0.5 text-[13.5px] italic text-[var(--hig-label-secondary)]">
                      Todo el día nos ha traído hasta aquí...
                    </p>
                  )}
                </div>

                {showScheduledCountdown && unlockAtMs !== null && (
                  <div
                    className={`flex items-center justify-between gap-2 rounded-2xl px-3.5 ${
                      isFinalGift
                        ? "border border-[#D4AF37]/25 bg-[#D4AF37]/[0.08] py-3.5 dark:border-[#D4AF37]/20 dark:bg-white/[0.06]"
                        : "bg-[#F2F2F7] py-2.5 dark:bg-white/[0.06]"
                    }`}
                  >
                    <span className="text-[12px] font-semibold text-[var(--hig-label-secondary)]">
                      Se desbloquea en
                    </span>
                    <span
                      className={`tabular-nums font-bold tracking-tight text-[var(--hig-label)] ${
                        isFinalGift ? "text-[22px]" : "text-[17px]"
                      }`}
                    >
                      {formatLiveCountdown(unlockAtMs - nowMs)}
                    </span>
                  </div>
                )}

                <div className="inline-flex items-center gap-2 rounded-2xl bg-[#F2F2F7] px-3.5 py-2.5 text-[13px] font-medium text-[var(--hig-label-secondary)] dark:bg-white/[0.06]">
                  <Lock className="h-3.5 w-3.5 shrink-0 text-[var(--hig-label-tertiary)]" />
                  <span>
                    Completa el regalo {step.step_number - 1} para desbloquear este regalo
                  </span>
                </div>
              </div>
            )}

            {/* ============================================================
                ESTADO C: Falta foto del regalo anterior (`needs_prev_photo`)
                ============================================================ */}
            {state === "needs_prev_photo" && (
              <div className="mt-2.5 flex flex-col gap-3">
                <div>
                  <h2
                    className={`font-bold tracking-tight text-[var(--hig-label)] ${
                      isFinalGift ? "text-[21px]" : "text-[17px]"
                    }`}
                  >
                    {isFinalGift ? "El gran final de la noche" : "Próximo regalo"}
                  </h2>
                  {isFinalGift && (
                    <p className="mt-0.5 text-[13.5px] italic text-[var(--hig-label-secondary)]">
                      Todo el día nos ha traído hasta aquí...
                    </p>
                  )}
                </div>

                {showScheduledCountdown && unlockAtMs !== null && (
                  <div
                    className={`flex items-center justify-between gap-2 rounded-2xl px-3.5 ${
                      isFinalGift
                        ? "border border-[#D4AF37]/25 bg-[#D4AF37]/[0.08] py-3.5 dark:border-[#D4AF37]/20 dark:bg-white/[0.06]"
                        : "bg-[#F2F2F7] py-2.5 dark:bg-white/[0.06]"
                    }`}
                  >
                    <span className="text-[12px] font-semibold text-[var(--hig-label-secondary)]">
                      Se desbloquea en
                    </span>
                    <span
                      className={`tabular-nums font-bold tracking-tight text-[var(--hig-label)] ${
                        isFinalGift ? "text-[22px]" : "text-[17px]"
                      }`}
                    >
                      {formatLiveCountdown(unlockAtMs - nowMs)}
                    </span>
                  </div>
                )}

                <div className="rounded-2xl border border-[#FF9500]/25 bg-[#FF9500]/10 p-3.5">
                  <p className="text-[13px] leading-snug font-semibold text-[#B25000] dark:text-[#FFD60A]">
                    Sube una foto del regalo anterior para desbloquear este regalo
                  </p>
                  {prevStep?.photo_prompt && (
                    <p className="mt-1 text-[12px] text-[var(--hig-label-secondary)]">
                      {prevStep.photo_prompt}
                    </p>
                  )}
                  {prevStep && (
                    <button
                      type="button"
                      disabled={busyAction !== null}
                      onClick={() => prevMemoryInputRef.current?.click()}
                      className="mt-3 inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-[var(--hig-accent)] px-4 text-[14px] font-semibold text-white transition active:scale-[0.98] disabled:opacity-55"
                    >
                      <Camera className="h-4 w-4" />
                      <span>Subir foto del regalo {prevStep.step_number}</span>
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* ============================================================
                ESTADO D1: Regalos 3, 4 y 8 (`manual`) listos antes de hora
                ============================================================ */}
            {state === "manual_early_ready" && (
              <div className="mt-2.5 flex flex-col gap-3">
                <div>
                  <h2
                    className={`font-bold tracking-tight text-[var(--hig-label)] ${
                      isFinalGift ? "text-[21px]" : "text-[18px]"
                    }`}
                  >
                    {isFinalGift
                      ? "El gran final de la noche"
                      : "Próximo regalo"}
                  </h2>
                  {isFinalGift && (
                    <p className="mt-0.5 text-[13.5px] italic text-[var(--hig-label-secondary)]">
                      Todo el día nos ha traído hasta aquí...
                    </p>
                  )}
                </div>

                {showScheduledCountdown && unlockAtMs !== null && (
                  <div
                    className={`flex items-center justify-between gap-2 rounded-2xl px-3.5 ${
                      isFinalGift
                        ? "border border-[#D4AF37]/25 bg-[#D4AF37]/[0.08] py-3.5 dark:border-[#D4AF37]/20 dark:bg-white/[0.06]"
                        : "bg-[#F2F2F7] py-2.5 dark:bg-white/[0.06]"
                    }`}
                  >
                    <span className="text-[12px] font-semibold text-[var(--hig-label-secondary)]">
                      Se desbloquea en
                    </span>
                    <span
                      className={`tabular-nums font-bold tracking-tight text-[var(--hig-label)] ${
                        isFinalGift ? "text-[22px]" : "text-[17px]"
                      }`}
                    >
                      {formatLiveCountdown(unlockAtMs - nowMs)}
                    </span>
                  </div>
                )}

                <button
                  type="button"
                  disabled={busyAction !== null}
                  onClick={handleRevealClick}
                  className={`inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl px-4 text-[15px] font-semibold text-white shadow-sm transition active:scale-[0.98] disabled:opacity-55 ${
                    isFinalGift
                      ? "bg-gradient-to-r from-[#E11D48] via-[#F43F5E] to-[#D4AF37]"
                      : "bg-[var(--hig-accent)]"
                  }`}
                >
                  {busyAction === "reveal" ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Unlock className="h-4 w-4" />
                  )}
                  <span>Desbloquear ahora</span>
                </button>
              </div>
            )}

            {/* ============================================================
                ESTADO D2: Lista para revelar (`ready_to_reveal`)
                ============================================================ */}
            {state === "ready_to_reveal" && (
              <div className="mt-2.5 flex flex-col gap-3">
                <div>
                  <h2
                    className={`font-bold tracking-tight text-[var(--hig-label)] ${
                      isFinalGift ? "text-[22px]" : "text-[18px]"
                    }`}
                  >
                    {isFinalGift
                      ? "El gran final de la noche"
                      : "¡Tu próximo regalo está listo!"}
                  </h2>
                  <p className="mt-0.5 text-[13.5px] text-[var(--hig-label-secondary)]">
                    {isFinalGift
                      ? "Todo el día nos ha traído hasta aquí..."
                      : "Toca el botón para revelar la sorpresa."}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={busyAction !== null}
                  onClick={handleRevealClick}
                  className={`inline-flex min-h-[50px] w-full items-center justify-center gap-2 rounded-2xl px-4 text-[15px] font-semibold text-white shadow-sm transition active:scale-[0.98] disabled:opacity-55 ${
                    isFinalGift
                      ? "bg-gradient-to-r from-[#E11D48] via-[#F43F5E] to-[#D4AF37]"
                      : "bg-[var(--hig-accent)]"
                  }`}
                >
                  {busyAction === "reveal" ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Gift className="h-4 w-4" />
                  )}
                  <span>Descubrir regalo</span>
                </button>
              </div>
            )}

            {/* ============================================================
                ESTADO E: Revelada (`revealed`)
                ============================================================ */}
            {state === "revealed" && (
              <div className="animate-gift-reveal mt-3 flex flex-col gap-3.5">
                {/* Título + Ubicación + Mensaje */}
                {isFinalGift ? (
                  <div className="flex flex-col items-center py-3 text-center">
                    <div className="relative flex items-center justify-center">
                      <span
                        aria-hidden="true"
                        className="gift-halo-breathe pointer-events-none absolute -inset-4 rounded-full bg-gradient-to-br from-[#D4AF37]/30 via-[#FF2D55]/25 to-transparent blur-xl"
                      />
                      <span className="relative flex h-16 w-16 items-center justify-center rounded-[20px] border border-[#D4AF37]/35 bg-gradient-to-br from-[#FF2D55]/15 to-[#D4AF37]/25 text-[#E11D48] shadow-sm dark:text-[#FF375F]">
                        <Gift className="h-8 w-8 stroke-[1.7]" />
                      </span>
                    </div>
                    <h2 className="mt-4 text-[26px] leading-tight font-bold tracking-tight text-[var(--hig-label)]">
                      {displayTitle}
                    </h2>
                    {displayMessage && (
                      <p className="mt-1.5 max-w-[290px] text-[15.5px] leading-relaxed font-medium text-[var(--hig-label-secondary)]">
                        {displayMessage}
                      </p>
                    )}
                  </div>
                ) : (
                  <div>
                    <h2 className="text-[20px] leading-snug font-bold tracking-tight text-[var(--hig-label)]">
                      {displayTitle}
                    </h2>
                    {step.location_name && (
                      <p className="mt-0.5 inline-flex items-center gap-1 text-[12px] font-semibold text-[var(--hig-accent)]">
                        <MapPin className="h-3.5 w-3.5 shrink-0" />
                        <span>{step.location_name}</span>
                      </p>
                    )}
                    {displayMessage && (
                      <p className="mt-1.5 text-[14px] leading-relaxed text-[var(--hig-label-secondary)]">
                        {displayMessage}
                      </p>
                    )}
                  </div>
                )}

                {/* Regalos 2 y 5: Portada (`asset_url`) + Botón "Ver entrada" (`ticket_url`) + Maps */}
                {step.asset_is_ticket && (
                  <div className="flex flex-col gap-2.5">
                    {step.asset_url && (
                      <button
                        type="button"
                        onClick={() =>
                          onOpenFullscreenImage(
                            step.asset_url,
                            displayTitle,
                            false
                          )
                        }
                        className="group block h-auto w-full overflow-hidden rounded-2xl border border-black/[0.06] dark:border-white/10"
                      >
                        <img
                          src={step.asset_url}
                          alt={displayTitle}
                          className="block h-auto max-h-[280px] w-full object-cover transition duration-200 group-active:scale-[0.985]"
                        />
                      </button>
                    )}

                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      {step.ticket_url ? (
                        <button
                          type="button"
                          onClick={() =>
                            onOpenFullscreenImage(
                              step.ticket_url,
                              `Entrada · ${displayTitle}`,
                              true
                            )
                          }
                          className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-[var(--hig-accent)] px-3.5 text-[14px] font-semibold text-white transition active:scale-[0.98]"
                        >
                          <Eye className="h-4 w-4" />
                          <span>Ver entrada</span>
                        </button>
                      ) : (
                        <div className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-dashed border-[var(--hig-border)] bg-[var(--hig-fill-subtle)] px-3.5 text-[13px] font-medium text-[var(--hig-label-secondary)]">
                          <Ticket className="h-4 w-4 text-[var(--hig-label-tertiary)]" />
                          <span>Entrada pendiente</span>
                        </div>
                      )}

                      {safeMapsUrl && (
                        <a
                          href={safeMapsUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-[var(--hig-border)] bg-[var(--hig-fill-subtle)] px-3.5 text-[14px] font-semibold text-[var(--hig-label)] transition active:scale-[0.98]"
                        >
                          <Navigation className="h-4 w-4 text-[var(--hig-accent)]" />
                          <span>Ir con Google Maps</span>
                        </a>
                      )}
                    </div>
                  </div>
                )}

                {/* Regalo 3: Sitios recomendados por mor (layout vertical móvil intacto) */}
                {isStep3 && (
                  <div className="flex flex-col gap-2">
                    <p className="text-[12px] font-semibold tracking-wider text-[var(--hig-label-secondary)] uppercase">
                      Sitios recomendados por mor
                    </p>
                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                      {step3Places.map((place, placeIdx) => {
                        const placeUrl = sanitizeHttpUrl(place.maps_url);
                        const placeBusy = busyAction === `place-${placeIdx}`;
                        return (
                          <div
                            key={place.name}
                            className="flex flex-col justify-between overflow-hidden rounded-2xl border border-black/[0.06] bg-[#F2F2F7]/80 dark:border-white/10 dark:bg-white/[0.05]"
                          >
                            {place.image_url && (
                              <button
                                type="button"
                                onClick={() =>
                                  onOpenFullscreenImage(
                                    place.image_url!,
                                    place.name,
                                    false
                                  )
                                }
                                className="block h-auto w-full overflow-hidden"
                              >
                                <img
                                  src={place.image_url}
                                  alt={place.name}
                                  className="block h-auto max-h-[200px] w-full object-cover"
                                />
                              </button>
                            )}

                            <div className="flex flex-1 flex-col justify-between gap-2.5 p-3.5">
                              <div>
                                <p className="text-[15px] font-bold text-[var(--hig-label)]">
                                  {place.name}
                                </p>
                                {place.subtitle && (
                                  <p className="mt-0.5 text-[13px] leading-snug text-[var(--hig-label-secondary)]">
                                    {place.subtitle}
                                  </p>
                                )}
                              </div>

                              <div className="flex flex-col gap-1.5">
                                {placeUrl && (
                                  <a
                                    href={placeUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl bg-[var(--hig-surface)] px-3 text-[13px] font-semibold text-[var(--hig-accent)] shadow-xs transition active:scale-[0.98]"
                                  >
                                    <MapPin className="h-3.5 w-3.5 shrink-0" />
                                    <span>Google Maps</span>
                                    <ExternalLink className="h-3 w-3 shrink-0 opacity-70" />
                                  </a>
                                )}

                                {isAngel && !archiveMode && (
                                  <button
                                    type="button"
                                    disabled={busyAction !== null}
                                    onClick={() => {
                                      placeIndexTargetRef.current = placeIdx;
                                      placeInputRef.current?.click();
                                    }}
                                    className="inline-flex min-h-[34px] items-center justify-center gap-1.5 rounded-xl bg-[var(--hig-fill)] px-3 text-[12px] font-semibold text-[var(--hig-label-secondary)] transition active:scale-95 disabled:opacity-55"
                                  >
                                    {placeBusy ? (
                                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                    ) : (
                                      <ImagePlus className="h-3.5 w-3.5 text-[var(--hig-accent)]" />
                                    )}
                                    <span>
                                      {place.image_url
                                        ? "Cambiar foto"
                                        : "Subir foto"}
                                    </span>
                                  </button>
                                )}
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Regalo 6: GranCasa / Tienda recomendada GAME (botones simétricos 50/50) */}
                {isStep6 && (
                  <div className="flex flex-col gap-2.5">
                    <div className="overflow-hidden rounded-2xl border border-black/[0.06] bg-[#F2F2F7]/75 dark:border-white/10 dark:bg-white/[0.05]">
                      <div className="flex items-center gap-2 px-3.5 pt-3 pb-2">
                        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[var(--hig-accent-soft)] text-[var(--hig-accent)]">
                          <Store className="h-3.5 w-3.5" />
                        </span>
                        <div className="min-w-0">
                          <p className="text-[11px] font-semibold tracking-wider text-[var(--hig-label-secondary)] uppercase">
                            Tienda recomendada
                          </p>
                          <p className="text-[15px] font-bold text-[var(--hig-label)]">
                            GAME
                          </p>
                        </div>
                      </div>
                      {step.asset_url && (
                        <button
                          type="button"
                          onClick={() =>
                            onOpenFullscreenImage(
                              step.asset_url,
                              "GAME · GranCasa",
                              false
                            )
                          }
                          className="block h-auto w-full overflow-hidden"
                        >
                          <img
                            src={step.asset_url}
                            alt="Tienda recomendada GAME"
                            className="block h-auto max-h-[280px] w-full object-cover"
                          />
                        </button>
                      )}
                    </div>

                    <div className="grid grid-cols-2 gap-2.5">
                      {safeMapsUrl ? (
                        <a
                          href={safeMapsUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex min-h-[44px] min-w-0 items-center justify-center gap-1.5 rounded-xl border border-[var(--hig-border)] bg-[var(--hig-fill-subtle)] px-3 text-[13.5px] font-semibold text-[var(--hig-label)] transition active:scale-[0.98]"
                        >
                          <Navigation className="h-4 w-4 shrink-0 text-[var(--hig-accent)]" />
                          <span className="truncate">Ir a GranCasa</span>
                        </a>
                      ) : (
                        <span />
                      )}

                      <a
                        href={gameUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex min-h-[44px] min-w-0 items-center justify-center gap-1.5 rounded-xl bg-[var(--hig-accent-soft)] px-3 text-[13.5px] font-semibold text-[var(--hig-accent)] transition active:scale-[0.98]"
                      >
                        <Store className="h-4 w-4 shrink-0" />
                        <span className="truncate">Ver GAME</span>
                      </a>
                    </div>
                  </div>
                )}

                {/* Regalos 4 y 7 (foto horizontal auto-altura sin bandas negras + Maps) */}
                {!step.asset_is_ticket &&
                  !isStep3 &&
                  !isStep6 &&
                  !isFinalGift && (
                    <div className="flex flex-col gap-2.5">
                      {step.asset_url && (
                        <button
                          type="button"
                          onClick={() =>
                            onOpenFullscreenImage(
                              step.asset_url,
                              displayTitle,
                              false
                            )
                          }
                          className="group block h-auto w-full overflow-hidden rounded-2xl border border-black/[0.06] dark:border-white/10"
                        >
                          <img
                            src={step.asset_url}
                            alt={displayTitle}
                            className="block h-auto max-h-[280px] w-full object-cover transition duration-200 group-active:scale-[0.985]"
                          />
                        </button>
                      )}

                      {safeMapsUrl && (
                        <a
                          href={safeMapsUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl border border-[var(--hig-border)] bg-[var(--hig-fill-subtle)] px-3.5 text-[14px] font-semibold text-[var(--hig-label)] transition active:scale-[0.98]"
                        >
                          <Navigation className="h-4 w-4 text-[var(--hig-accent)]" />
                          <span>Ir con Google Maps</span>
                        </a>
                      )}
                    </div>
                  )}

                {/* Foto recuerdo: en modo Archivo se muestra en grande y sin botones de subida */}
                {archiveMode ? (
                  step.memory_photo_url ? (
                    <div className="flex flex-col gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          onOpenFullscreenImage(
                            step.memory_photo_url,
                            `Recuerdo · ${displayTitle}`,
                            false
                          )
                        }
                        className="group relative block h-auto w-full overflow-hidden rounded-2xl border border-black/[0.08] dark:border-white/12"
                      >
                        <img
                          src={step.memory_photo_url}
                          alt={`Recuerdo de ${displayTitle}`}
                          className="block h-auto max-h-[340px] w-full object-cover transition duration-200 group-active:scale-[0.985]"
                        />
                        <span className="absolute top-2.5 left-2.5 inline-flex items-center gap-1 rounded-full bg-[#FF2D55]/85 px-2.5 py-1 text-[11px] font-bold text-white shadow-xs backdrop-blur-sm">
                          <Heart className="h-3 w-3 fill-white" />
                          <span>Vuestro recuerdo</span>
                        </span>
                      </button>
                    </div>
                  ) : null
                ) : isScanningStep8 && step.memory_photo_url ? (
                  <div className="relative overflow-hidden rounded-2xl border border-black/10 bg-black dark:border-white/15">
                    <img
                      src={step.memory_photo_url}
                      alt="Escaneando regalo"
                      className="block h-auto max-h-[260px] w-full object-cover opacity-80"
                    />

                    <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-black/25 via-transparent to-black/65" />

                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute top-3 left-3 h-5 w-5 rounded-tl-lg border-t-2 border-l-2 border-white/85"
                    />
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute top-3 right-3 h-5 w-5 rounded-tr-lg border-t-2 border-r-2 border-white/85"
                    />
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute bottom-12 left-3 h-5 w-5 rounded-bl-lg border-b-2 border-l-2 border-white/85"
                    />
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute right-3 bottom-12 h-5 w-5 rounded-br-lg border-r-2 border-b-2 border-white/85"
                    />

                    {step8ScanPhase !== "detected" && (
                      <div
                        aria-hidden="true"
                        className="animate-qr-scan-line pointer-events-none absolute inset-x-3 h-[2px] rounded-full bg-[#30D158] shadow-[0_0_16px_4px_rgba(48,209,88,0.85)]"
                      />
                    )}

                    <div className="absolute inset-x-3 bottom-3 flex justify-center">
                      <div
                        className={`inline-flex items-center gap-2 rounded-full px-3.5 py-1.5 text-[13px] font-semibold backdrop-blur-xl transition-all duration-300 ${
                          step8ScanPhase === "detected"
                            ? "bg-[#30D158] text-black shadow-[0_0_24px_rgba(48,209,88,0.5)]"
                            : "bg-black/72 text-white"
                        }`}
                      >
                        {step8ScanPhase === "detected" ? (
                          <CheckCircle2 className="h-4 w-4 shrink-0" />
                        ) : (
                          <ScanLine className="h-4 w-4 shrink-0 animate-pulse text-[#30D158]" />
                        )}
                        <span>
                          {step8ScanPhase === "analyzing"
                            ? "Analizando imagen..."
                            : step8ScanPhase === "scanning"
                            ? "Escaneando QR del billete..."
                            : "¡Regalo detectado!"}
                        </span>
                      </div>
                    </div>
                  </div>
                ) : (
                  /* Bloque compacto "Recuerdo de este regalo" (todos los regalos 1..8) */
                  <div className="rounded-2xl border border-black/[0.06] bg-[#F2F2F7]/70 p-3 dark:border-white/[0.08] dark:bg-white/[0.04]">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-[12px] font-bold text-[var(--hig-label)]">
                          {isFinalGift
                            ? "Foto del regalo"
                            : "Recuerdo de este regalo"}
                        </p>
                        {displayPhotoPrompt && (
                          <p className="mt-0.5 text-[12px] leading-snug text-[var(--hig-label-secondary)]">
                            {displayPhotoPrompt}
                          </p>
                        )}
                      </div>
                    </div>

                    {step.memory_photo_url ? (
                      <div className="mt-2.5 flex items-center gap-3">
                        <button
                          type="button"
                          onClick={() =>
                            onOpenFullscreenImage(
                              step.memory_photo_url,
                              `Recuerdo · ${displayTitle}`,
                              false
                            )
                          }
                          className="h-14 w-14 shrink-0 overflow-hidden rounded-xl border border-black/10 bg-[var(--hig-fill)] dark:border-white/10"
                        >
                          <img
                            src={step.memory_photo_url}
                            alt={`Recuerdo de ${displayTitle}`}
                            className="h-full w-full object-cover"
                          />
                        </button>
                        <div className="min-w-0 flex-1">
                          <span className="inline-flex items-center gap-1 text-[12px] font-semibold text-[#248A3D] dark:text-[#30D158]">
                            <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                            <span>Recuerdo guardado en Galería</span>
                          </span>
                          <button
                            type="button"
                            disabled={busyAction !== null}
                            onClick={() => memoryInputRef.current?.click()}
                            className="mt-1.5 inline-flex min-h-[34px] items-center gap-1.5 rounded-full bg-[var(--hig-surface)] px-3 text-[12px] font-semibold text-[var(--hig-accent)] shadow-xs transition active:scale-95 disabled:opacity-55"
                          >
                            <ImagePlus className="h-3.5 w-3.5" />
                            <span>Subir otra foto</span>
                          </button>
                        </div>
                      </div>
                    ) : (
                      <button
                        type="button"
                        disabled={busyAction !== null}
                        onClick={() => memoryInputRef.current?.click()}
                        className="mt-2.5 inline-flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl bg-[var(--hig-surface)] px-3.5 text-[14px] font-semibold text-[var(--hig-accent)] shadow-xs transition active:scale-[0.98] disabled:opacity-55"
                      >
                        <Camera className="h-4 w-4" />
                        <span>Subir foto</span>
                      </button>
                    )}
                  </div>
                )}

                {/* Regalo 8: En modo Archivo → botones limpios a Rumanía y a la revelación;
                    en modo activo → botón protagonista "Abrir regalo" */}
                {isFinalGift && archiveMode ? (
                  <div className="mt-1 flex flex-col gap-2">
                    {onOpenRomaniaTrip && (
                      <button
                        type="button"
                        onClick={onOpenRomaniaTrip}
                        className="inline-flex min-h-[50px] w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-[#E11D48] via-[#F43F5E] to-[#D4AF37] px-5 text-[15px] font-semibold text-white shadow-sm transition active:scale-[0.98]"
                      >
                        <Plane className="h-4.5 w-4.5" />
                        <span>Ver viaje a Rumanía</span>
                      </button>
                    )}
                    {onOpenGrandGift && (
                      <button
                        type="button"
                        onClick={onOpenGrandGift}
                        className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-2xl border border-[var(--hig-border)] bg-[var(--hig-fill-subtle)] px-4 text-[14px] font-semibold text-[var(--hig-label)] transition active:scale-[0.98]"
                      >
                        <Gift className="h-4 w-4 text-[var(--hig-pink)]" />
                        <span>Volver a ver la revelación</span>
                      </button>
                    )}
                  </div>
                ) : (
                  isFinalGift &&
                  step.memory_photo_url &&
                  !isScanningStep8 &&
                  onOpenGrandGift && (
                    <div className="relative mt-1">
                      {step8CelebrationFlash && (
                        <span
                          aria-hidden="true"
                          className="animate-celebration-ring pointer-events-none absolute -inset-1 rounded-[20px] border-2 border-[#D4AF37]"
                        />
                      )}
                      <button
                        type="button"
                        onClick={onOpenGrandGift}
                        className="animate-gift-reveal animate-grand-cta-pulse inline-flex min-h-[54px] w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-[#E11D48] via-[#F43F5E] to-[#D4AF37] px-5 text-[16px] font-semibold text-white transition active:scale-[0.98]"
                      >
                        <Sparkles className="h-4.5 w-4.5" />
                        <span>Abrir regalo</span>
                        <Gift className="h-4.5 w-4.5" />
                      </button>
                    </div>
                  )
                )}
              </div>
            )}
          </>
        )}

        {/* ============================================================
            CONTROLES EXCLUSIVOS PARA ANGEL (oculto si no hay botones o plegado)
            ============================================================ */}
        {isAngel && hasAdminControls && !isCompactCollapsed && (
          <div className="mt-3.5 flex flex-col gap-2 border-t border-dashed border-[var(--hig-border)] pt-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-bold tracking-wider text-[var(--hig-label-tertiary)] uppercase">
                Control de Angel
              </span>
              {state !== "revealed" && step.title && (
                <span className="truncate text-[11px] font-medium text-[var(--hig-label-secondary)]">
                  {step.title}
                </span>
              )}
            </div>

            <div className="flex flex-wrap gap-1.5">
              {canUploadTicketAndCover && (
                <>
                  <button
                    type="button"
                    disabled={busyAction !== null}
                    onClick={() => coverInputRef.current?.click()}
                    className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl bg-[var(--hig-fill)] px-3 text-[12px] font-semibold text-[var(--hig-label)] transition active:scale-95 disabled:opacity-55"
                  >
                    {busyAction === "cover" ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <ImagePlus className="h-3.5 w-3.5 text-[var(--hig-accent)]" />
                    )}
                    <span>
                      {step.asset_url ? "Cambiar portada" : "Subir portada"}
                    </span>
                  </button>

                  <button
                    type="button"
                    disabled={busyAction !== null}
                    onClick={() => ticketInputRef.current?.click()}
                    className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl bg-[var(--hig-fill)] px-3 text-[12px] font-semibold text-[var(--hig-label)] transition active:scale-95 disabled:opacity-55"
                  >
                    {busyAction === "ticket" ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Ticket className="h-3.5 w-3.5 text-[var(--hig-accent)]" />
                    )}
                    <span>
                      {step.ticket_url ? "Cambiar entrada" : "Subir entrada"}
                    </span>
                  </button>
                </>
              )}

              {canUploadLocationPhoto && (
                <button
                  type="button"
                  disabled={busyAction !== null}
                  onClick={() => coverInputRef.current?.click()}
                  className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl bg-[var(--hig-fill)] px-3 text-[12px] font-semibold text-[var(--hig-label)] transition active:scale-95 disabled:opacity-55"
                >
                  {busyAction === "cover" ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <ImagePlus className="h-3.5 w-3.5 text-[var(--hig-accent)]" />
                  )}
                  <span>{step.asset_url ? "Cambiar foto" : "Subir foto"}</span>
                </button>
              )}

              {canManualUnlockOverride && (
                <button
                  type="button"
                  disabled={busyAction !== null}
                  onClick={handleManualUnlockClick}
                  className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl bg-[var(--hig-accent-soft)] px-3 text-[12px] font-semibold text-[var(--hig-accent)] transition active:scale-95 disabled:opacity-55"
                >
                  {busyAction === "unlock" ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Unlock className="h-3.5 w-3.5" />
                  )}
                  <span>Desbloquear ahora</span>
                </button>
              )}

              {canToggleSkipPhoto && (
                <button
                  type="button"
                  disabled={busyAction !== null}
                  onClick={handleToggleSkipClick}
                  className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-xl px-3 text-[12px] font-semibold transition active:scale-95 disabled:opacity-55 ${
                    step.skip_photo_gate
                      ? "bg-[#FF9500]/18 text-[#C93400] dark:text-[#FF9F0A]"
                      : "bg-[var(--hig-fill)] text-[var(--hig-label-secondary)]"
                  }`}
                >
                  {busyAction === "skip" ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <ShieldAlert className="h-3.5 w-3.5" />
                  )}
                  <span>
                    {step.skip_photo_gate ? "Foto saltada" : "Saltar foto"}
                  </span>
                </button>
              )}
            </div>
          </div>
        )}
      </article>
    </div>
  );
}

import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import Lightbox, { type Slide } from "yet-another-react-lightbox";
import Zoom from "yet-another-react-lightbox/plugins/zoom";
import Captions from "yet-another-react-lightbox/plugins/captions";
import "yet-another-react-lightbox/styles.css";
import "yet-another-react-lightbox/plugins/captions.css";
import {
  ArrowDown,
  ChevronLeft,
  Download,
  EyeOff,
  Heart,
  Images,
  Loader2,
  Sparkles,
} from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "../context/AuthContext";
import { useAppSettings } from "../hooks/useAppSettings";
import {
  evaluateAnniversarySteps,
  useAnniversary,
  useAnniversaryUnlocked,
  type AnniversaryStep,
} from "../hooks/useAnniversary";
import { supabase } from "../lib/supabase";
import {
  MEDIA_GALERIA_BUCKET,
  MEDIA_GALERIA_TABLE,
} from "../lib/mediaUpload";
import {
  formatMediaDate,
  type MediaItem,
} from "../components/nosotros/nosotrosTypes";
import { HigDrawer } from "../components/HigDrawer";
import {
  AnniversaryStepCard,
  type Step8ScanPhase,
} from "../components/aniversario/AnniversaryStepCard";

function runViewTransitionNav(cb: () => void) {
  const reducedMotion = window.matchMedia?.(
    "(prefers-reduced-motion: reduce)"
  ).matches;
  const docWithVT = document as Document & {
    startViewTransition?: (fn: () => void) => unknown;
  };
  if (typeof docWithVT.startViewTransition === "function" && !reducedMotion) {
    try {
      docWithVT.startViewTransition(cb);
      return;
    } catch {}
  }
  cb();
}

async function downloadImageViaBlob(url: string, title: string) {
  const response = await fetch(url);
  if (!response.ok) throw new Error("No se pudo descargar la imagen");
  const blob = await response.blob();
  const mime =
    blob.type && blob.type !== "application/octet-stream"
      ? blob.type
      : "image/png";
  const ext =
    mime === "image/jpeg"
      ? "jpg"
      : mime === "image/webp"
      ? "webp"
      : "png";
  const safeSlug = title
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  const fileName = `${safeSlug || "entrada-aniversario"}.${ext}`;
  const typedBlob =
    blob.type === mime ? blob : new Blob([blob], { type: mime });
  const file = new File([typedBlob], fileName, { type: mime });

  if (
    typeof navigator !== "undefined" &&
    typeof navigator.canShare === "function" &&
    typeof navigator.share === "function" &&
    navigator.canShare({ files: [file] })
  ) {
    try {
      await navigator.share({ files: [file] });
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") return;
      throw err;
    }
    return;
  }

  const objectUrl = URL.createObjectURL(typedBlob);
  const a = document.createElement("a");
  a.href = objectUrl;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(objectUrl), 1500);
  toast.success("Entrada descargada");
}

async function fetchAnniversaryPhotos(): Promise<MediaItem[]> {
  const { data, error } = await supabase
    .from(MEDIA_GALERIA_TABLE)
    .select("*")
    .eq("etiqueta", "Aniversario")
    .order("created_at", { ascending: true });

  if (error) {
    console.error("[DiaEspecialPage] Error cargando fotos del aniversario:", error);
    throw error;
  }

  return ((data ?? []) as Array<Omit<MediaItem, "publicUrl">>).map((item) => {
    const { data: pub } = supabase.storage
      .from(MEDIA_GALERIA_BUCKET)
      .getPublicUrl(item.file_path);
    return {
      ...item,
      publicUrl: pub?.publicUrl || "",
    };
  });
}

interface PendingMemoryDraft {
  step: AnniversaryStep;
  file: File;
  previewUrl: string;
}

export function DiaEspecialPage() {
  const navigate = useNavigate();
  const { playerDbName } = useAuth();
  const { settings } = useAppSettings();
  const {
    steps,
    isLoading,
    revealStep,
    manualUnlockStep,
    toggleSkipPhotoGate,
    uploadStepCover,
    uploadStepTicket,
    uploadExtraPlaceImage,
    uploadStepMemoryPhoto,
    isUploadingMemory,
  } = useAnniversary();

  const isAngel = playerDbName === "Angel";
  const activeAuthor = playerDbName ?? "Angel";
  const isArchived = settings.anniversary_archived;
  const isAnniversaryUnlocked = useAnniversaryUnlocked(
    settings.anniversary_started
  );

  // Galería resumen de todas las fotos del día (solo en modo Archivo)
  const { data: anniversaryGallery = [], isLoading: loadingGallery } = useQuery({
    queryKey: ["media_galeria", "aniversario"],
    queryFn: fetchAnniversaryPhotos,
    enabled: isArchived,
  });

  const [galleryLightboxIndex, setGalleryLightboxIndex] = useState(-1);

  const [nowMs, setNowMs] = useState(() => Date.now());
  const [viewerImage, setViewerImage] = useState<{
    src: string;
    title: string;
    downloadable?: boolean;
  } | null>(null);
  const [isDownloadingTicket, setIsDownloadingTicket] = useState(false);

  // Refs por regalo para el botón rápido "Ir al actual ↓"
  const stepElementRefs = useRef<Record<number, HTMLDivElement | null>>({});

  // Overrides manuales de plegado/desplegado para regalos completados (1..7)
  const [collapseOverrides, setCollapseOverrides] = useState<
    Record<number, boolean>
  >({});

  // Modal rápido de subida de foto recuerdo (miniatura + pill "Aniversario" + pie opcional)
  const [memoryDraft, setMemoryDraft] = useState<PendingMemoryDraft | null>(null);
  const [memoryCaption, setMemoryCaption] = useState("");
  const draftUrlRef = useRef<string | null>(null);

  // Animación cinematográfica de escaneo QR en Regalo 8 (~2.6s) + destello celebratorio
  const [step8ScanPhase, setStep8ScanPhase] = useState<Step8ScanPhase>("idle");
  const [step8CelebrationFlash, setStep8CelebrationFlash] = useState(false);
  const scanTimersRef = useRef<number[]>([]);

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    return () => {
      if (draftUrlRef.current) URL.revokeObjectURL(draftUrlRef.current);
      for (const t of scanTimersRef.current) window.clearTimeout(t);
    };
  }, []);

  const gallerySlides = useMemo<Slide[]>(() => {
    return anniversaryGallery.map((item) => {
      const dateStr = formatMediaDate(item.created_at);
      const loc = item.ubicacion?.trim() || "";
      const titleStr = [dateStr, loc].filter(Boolean).join(" · ");
      const desc = item.description?.trim() || "";
      return {
        src: item.publicUrl,
        alt: desc || "Recuerdo del Primer Aniversario",
        title: titleStr || undefined,
        description: desc || undefined,
      };
    });
  }, [anniversaryGallery]);

  const evaluatedSteps = useMemo(
    () =>
      evaluateAnniversarySteps(
        steps,
        nowMs,
        isAnniversaryUnlocked || isAngel
      ),
    [steps, nowMs, isAnniversaryUnlocked, isAngel]
  );

  const revealedCount = evaluatedSteps.filter(
    (e) => e.state === "revealed"
  ).length;
  const totalCount = evaluatedSteps.length || 8;
  const progressPct = Math.round((revealedCount / totalCount) * 100);

  // Cálculo de jerarquía del timeline:
  // - `highestRevealedStep`: último regalo ya revelado
  // - `nextLockedStepNumber`: primer regalo bloqueado (< 8) -> "Próximo regalo"
  // - `currentStepNumber`: destino del botón "Ir al actual ↓" (y siempre desplegado)
  const { highestRevealedStep, nextLockedStepNumber, currentStepNumber } =
    useMemo(() => {
      let maxRevealed = 0;
      let firstLockedUnder8: number | null = null;
      let firstActionable: number | null = null;
      let firstUnrevealed: number | null = null;

      for (const ev of evaluatedSteps) {
        const n = ev.step.step_number;
        if (ev.state === "revealed") {
          if (n > maxRevealed) maxRevealed = n;
        } else {
          if (firstUnrevealed === null) firstUnrevealed = n;
          if (n < 8 && firstLockedUnder8 === null) firstLockedUnder8 = n;
          if (
            firstActionable === null &&
            (ev.state === "ready_to_reveal" ||
              ev.state === "manual_early_ready" ||
              ev.state === "needs_prev_photo")
          ) {
            firstActionable = n;
          }
        }
      }

      const currentTarget =
        firstActionable ??
        (maxRevealed > 0 ? maxRevealed : firstUnrevealed ?? 1);

      return {
        highestRevealedStep: maxRevealed,
        nextLockedStepNumber: firstLockedUnder8,
        currentStepNumber: currentTarget,
      };
    }, [evaluatedSteps]);

  // Blindaje anti-spoiler estricto: antes de las 09:00 (sin override y sin archivar), Lily es redirigida a `/`
  if (!isAngel && !isAnniversaryUnlocked && !isArchived) {
    return <Navigate to="/" replace />;
  }

  const handleScrollToCurrent = () => {
    const targetEl = stepElementRefs.current[currentStepNumber];
    if (!targetEl) return;
    targetEl.scrollIntoView({ behavior: "smooth", block: "center" });
  };

  const clearMemoryDraft = () => {
    if (draftUrlRef.current) {
      URL.revokeObjectURL(draftUrlRef.current);
      draftUrlRef.current = null;
    }
    setMemoryDraft(null);
    setMemoryCaption("");
  };

  const handleSelectMemoryFile = (step: AnniversaryStep, file: File) => {
    if (draftUrlRef.current) URL.revokeObjectURL(draftUrlRef.current);
    const previewUrl = URL.createObjectURL(file);
    draftUrlRef.current = previewUrl;
    setMemoryCaption("");
    setMemoryDraft({ step, file, previewUrl });
  };

  const triggerStep8ScanAnimation = () => {
    for (const t of scanTimersRef.current) window.clearTimeout(t);
    scanTimersRef.current = [];

    setStep8CelebrationFlash(false);
    setStep8ScanPhase("analyzing");
    const t1 = window.setTimeout(() => {
      setStep8ScanPhase("scanning");
    }, 900);
    const t2 = window.setTimeout(() => {
      setStep8ScanPhase("detected");
      try {
        navigator.vibrate?.([20, 40, 30]);
      } catch {}
    }, 1850);
    const t3 = window.setTimeout(() => {
      setStep8ScanPhase("idle");
      setStep8CelebrationFlash(true);
    }, 2650);
    const t4 = window.setTimeout(() => {
      setStep8CelebrationFlash(false);
    }, 3900);

    scanTimersRef.current = [t1, t2, t3, t4];
  };

  const handleConfirmMemoryUpload = async (e: FormEvent) => {
    e.preventDefault();
    if (!memoryDraft || isUploadingMemory) return;

    const targetStep = memoryDraft.step;
    const file = memoryDraft.file;
    const caption = memoryCaption.trim();

    try {
      await uploadStepMemoryPhoto({
        step: targetStep,
        file,
        author: activeAuthor,
        caption,
      });
      clearMemoryDraft();

      if (targetStep.step_number === 8) {
        triggerStep8ScanAnimation();
      } else {
        toast.success("Recuerdo guardado en vuestra galería");
      }
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "No se pudo subir la foto"
      );
    }
  };

  const handleLightboxDownload = async () => {
    if (!viewerImage || isDownloadingTicket) return;
    setIsDownloadingTicket(true);
    try {
      await downloadImageViaBlob(viewerImage.src, viewerImage.title);
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "No se pudo descargar la imagen"
      );
    } finally {
      setIsDownloadingTicket(false);
    }
  };

  return (
    <div className="flex flex-col gap-4">
      {/* Cabecera estilo iOS */}
      <header className="flex flex-col gap-2 pt-1">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() =>
              runViewTransitionNav(() =>
                navigate(isArchived ? "/nosotros?tab=fechas" : "/")
              )
            }
            className="inline-flex min-h-[38px] items-center gap-0.5 rounded-full bg-[var(--hig-fill)] pr-3 pl-2 text-[14px] font-semibold text-[var(--hig-accent)] active:scale-95"
          >
            <ChevronLeft className="h-4 w-4 stroke-[2.5]" />
            <span>{isArchived ? "Nosotros" : "Hoy"}</span>
          </button>

          {!isArchived && isAngel && !isAnniversaryUnlocked && (
            <span className="inline-flex items-center gap-1 rounded-full bg-[#FF9500]/16 px-2.5 py-1 text-[11px] font-bold text-[#C93400] dark:text-[#FF9F0A]">
              <EyeOff className="h-3.5 w-3.5" />
              <span>Oculto para Lily</span>
            </span>
          )}
        </div>

        <div>
          <p className="inline-flex items-center gap-1.5 text-[12px] font-semibold tracking-wider text-[var(--hig-pink)] uppercase">
            <Heart className="h-3.5 w-3.5 fill-current" />
            <span>
              {isArchived
                ? "19 de diciembre de 2026 · Recuerdo"
                : "Sábado 19 de diciembre · Aniversario"}
            </span>
          </p>
          <h1 className="mt-0.5 text-[30px] leading-tight font-bold tracking-tight text-[var(--hig-label)]">
            {isArchived ? "Primer Aniversario" : "Nuestro Día Especial"}
          </h1>
        </div>
      </header>

      {/* Tarjeta resumen de progreso + botón rápido "Ir al actual ↓" (oculta en modo Archivo) */}
      {!isArchived && (
        <section className="rounded-3xl border border-black/[0.06] bg-white p-4 shadow-[0_2px_12px_rgba(0,0,0,0.03)] dark:border-white/10 dark:bg-[#1C1C1E] dark:shadow-none">
          <div className="flex items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2.5">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--hig-pink-soft)] text-[var(--hig-pink)]">
                <Sparkles className="h-4 w-4" />
              </span>
              <div className="min-w-0">
                <p className="text-[14px] font-bold text-[var(--hig-label)]">
                  Progreso del día
                </p>
                <p className="tabular-nums truncate text-[12px] text-[var(--hig-label-secondary)]">
                  {revealedCount} de {totalCount} regalos descubiertos
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={handleScrollToCurrent}
              className="inline-flex min-h-[34px] shrink-0 items-center gap-1 rounded-full bg-[var(--hig-accent-soft)] px-3 text-[12px] font-semibold text-[var(--hig-accent)] transition active:scale-95"
            >
              <span>Ir al actual</span>
              <ArrowDown className="h-3.5 w-3.5 stroke-[2.4]" />
            </button>
          </div>

          <div className="mt-3 flex items-center gap-2.5">
            <div className="h-2 flex-1 overflow-hidden rounded-full bg-[#F2F2F7] dark:bg-white/[0.08]">
              <div
                className="h-full rounded-full bg-[var(--hig-accent)] transition-all duration-500"
                style={{
                  width: `${Math.max(revealedCount > 0 ? 8 : 0, progressPct)}%`,
                }}
              />
            </div>
            <span className="tabular-nums text-[11.5px] font-bold text-[var(--hig-label-secondary)]">
              {progressPct}%
            </span>
          </div>
        </section>
      )}

      {/* Timeline vertical de los 8 regalos */}
      {isLoading ? (
        <div className="flex flex-col gap-3">
          {Array.from({ length: 4 }).map((_, i) => (
            <div
              key={i}
              className="h-32 w-full animate-pulse rounded-3xl bg-[var(--hig-fill)]"
            />
          ))}
        </div>
      ) : (
        <section
          aria-label="Recorrido del Día Especial"
          className="flex flex-col"
        >
          {evaluatedSteps.map((evaluated, idx) => {
            const n = evaluated.step.step_number;
            const isFinalGift = n === 8;
            const isNextLocked =
              !isFinalGift &&
              evaluated.state !== "revealed" &&
              nextLockedStepNumber === n;
            const isFarLocked =
              !isFinalGift &&
              evaluated.state !== "revealed" &&
              nextLockedStepNumber !== null &&
              n > nextLockedStepNumber;

            // En modo Archivo: todos los regalos 1..7 son plegables manualmente y empiezan desplegados
            const canCollapse = isArchived
              ? !isFinalGift
              : !isFinalGift &&
                evaluated.state === "revealed" &&
                Boolean(evaluated.step.memory_photo_url);

            // Auto-plegado inicial solo en modo en vivo
            const defaultCollapsed =
              !isArchived &&
              canCollapse &&
              highestRevealedStep > n &&
              currentStepNumber !== n;

            const isCollapsed = canCollapse
              ? (collapseOverrides[n] ?? defaultCollapsed)
              : false;

            return (
              <div
                key={n}
                ref={(el) => {
                  stepElementRefs.current[n] = el;
                }}
              >
                {/* Ruptura visual elegante justo encima del Regalo 8 (El Gran Final) */}
                {isFinalGift && (
                  <div className="mt-2 mb-4 flex flex-col items-center">
                    <div className="flex w-full items-center gap-3">
                      <span className="h-px flex-1 bg-gradient-to-r from-transparent via-[#D4AF37]/45 to-[#D4AF37]/60" />
                      <span className="tabular-nums text-[11px] font-extrabold tracking-[0.16em] text-[#9A7400] uppercase dark:text-[#F5D061]">
                        ✦ EL GRAN FINAL · 21:30 ✦
                      </span>
                      <span className="h-px flex-1 bg-gradient-to-l from-transparent via-[#D4AF37]/45 to-[#D4AF37]/60" />
                    </div>
                    {/* Tramo degradado dorado/acento conectando hacia el nodo del Regalo 8 */}
                    <div className="flex w-full">
                      <div className="flex w-10 justify-center">
                        <span
                          aria-hidden="true"
                          className="mt-2 h-5 w-[2px] rounded-full bg-gradient-to-b from-[#D4AF37]/25 via-[#D4AF37] to-[#E11D48]"
                        />
                      </div>
                    </div>
                  </div>
                )}

                <AnniversaryStepCard
                  evaluated={evaluated}
                  nowMs={nowMs}
                  isAngel={isAngel}
                  archiveMode={isArchived}
                  isLast={idx === evaluatedSteps.length - 1}
                  hideBottomRail={n === 7}
                  isNextLocked={!isArchived && isNextLocked}
                  isFarLocked={!isArchived && isFarLocked}
                  canCollapse={canCollapse}
                  isCollapsed={isCollapsed}
                  onToggleCollapse={() =>
                    setCollapseOverrides((prev) => ({
                      ...prev,
                      [n]: !isCollapsed,
                    }))
                  }
                  step8ScanPhase={isFinalGift ? step8ScanPhase : "idle"}
                  step8CelebrationFlash={
                    isFinalGift ? step8CelebrationFlash : false
                  }
                  onReveal={(num) => revealStep(num)}
                  onManualUnlock={(num) => manualUnlockStep(num)}
                  onToggleSkipPhoto={(num, skip) =>
                    toggleSkipPhotoGate({ stepNumber: num, skip })
                  }
                  onUploadCover={async (step, file) => {
                    await uploadStepCover({ step, file });
                  }}
                  onUploadTicket={async (step, file) => {
                    await uploadStepTicket({ step, file });
                  }}
                  onUploadExtraPlaceImage={async (step, placeIndex, file) => {
                    await uploadExtraPlaceImage({ step, placeIndex, file });
                  }}
                  onSelectMemoryFile={handleSelectMemoryFile}
                  onOpenFullscreenImage={(src, title, downloadable = false) =>
                    setViewerImage({ src, title, downloadable })
                  }
                  onOpenGrandGift={
                    isFinalGift
                      ? () =>
                          runViewTransitionNav(() => navigate("/abrir-regalo"))
                      : undefined
                  }
                  onOpenRomaniaTrip={
                    isFinalGift
                      ? () =>
                          runViewTransitionNav(() =>
                            navigate("/viajes/rumania-2027")
                          )
                      : undefined
                  }
                />
              </div>
            );
          })}
        </section>
      )}

      {/* Galería resumen al final (solo en modo Archivo): todas las fotos con etiqueta "Aniversario" */}
      {isArchived && (loadingGallery || anniversaryGallery.length > 0) && (
        <section
          aria-label="Todas las fotos del día"
          className="mt-2 flex flex-col gap-3 border-t border-black/[0.06] pt-5 dark:border-white/[0.08]"
        >
          <div className="flex items-center justify-between gap-2 px-1">
            <div className="flex items-center gap-2">
              <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[var(--hig-pink-soft)] text-[var(--hig-pink)]">
                <Images className="h-4 w-4" />
              </span>
              <h2 className="text-[17px] font-bold tracking-tight text-[var(--hig-label)]">
                Todas las fotos del día
              </h2>
            </div>
            {!loadingGallery && (
              <span className="tabular-nums rounded-full bg-[var(--hig-fill)] px-2.5 py-0.5 text-[12px] font-semibold text-[var(--hig-label-secondary)]">
                {anniversaryGallery.length}{" "}
                {anniversaryGallery.length === 1 ? "foto" : "fotos"}
              </span>
            )}
          </div>

          {loadingGallery ? (
            <div className="grid grid-cols-3 gap-1.5">
              {Array.from({ length: 6 }).map((_, idx) => (
                <div
                  key={idx}
                  className="aspect-square animate-pulse rounded-[10px] bg-[var(--hig-fill)]"
                />
              ))}
            </div>
          ) : (
            <div className="grid grid-cols-3 gap-1.5">
              {anniversaryGallery.map((item, idx) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setGalleryLightboxIndex(idx)}
                  aria-label={
                    item.description?.trim()
                      ? `Ver foto: ${item.description.trim()}`
                      : `Ver foto ${idx + 1} del aniversario`
                  }
                  className="group relative aspect-square w-full overflow-hidden rounded-[10px] bg-[var(--hig-fill)]"
                >
                  <img
                    src={item.publicUrl}
                    alt={item.description?.trim() || "Foto del Primer Aniversario"}
                    loading="lazy"
                    decoding="async"
                    className="h-full w-full object-cover transition duration-200 group-active:scale-[0.97]"
                  />
                </button>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Lightbox multi-slide para la galería resumen "Todas las fotos del día" */}
      <Lightbox
        open={galleryLightboxIndex >= 0}
        close={() => setGalleryLightboxIndex(-1)}
        index={galleryLightboxIndex}
        slides={gallerySlides}
        plugins={[Zoom, Captions]}
        styles={{
          root: { "--yarl__portal_zindex": 900 },
          container: { backgroundColor: "rgba(0, 0, 0, 0.96)" },
        }}
        zoom={{
          maxZoomPixelRatio: 4,
          scrollToZoom: true,
          doubleTapDelay: 300,
          doubleClickDelay: 300,
          doubleClickMaxStops: 1,
        }}
        captions={{
          showToggle: false,
          descriptionTextAlign: "center",
          descriptionMaxLines: 4,
        }}
        on={{
          view: ({ index }) => setGalleryLightboxIndex(index),
        }}
      />

      {/* Drawer rápido: confirmar foto recuerdo con pill "Aniversario" y pie opcional */}
      <HigDrawer
        open={Boolean(memoryDraft)}
        onOpenChange={(open) => {
          if (!open && !isUploadingMemory) clearMemoryDraft();
        }}
        title={
          memoryDraft?.step.step_number === 8
            ? "Foto del gran regalo"
            : `Recuerdo · Regalo ${memoryDraft?.step.step_number ?? ""}`
        }
        description="Añade un pie de foto opcional antes de guardarlo en vuestros Recuerdos"
        footer={
          <button
            type="submit"
            form="anniversary-memory-form"
            disabled={isUploadingMemory}
            className="inline-flex min-h-[50px] w-full items-center justify-center gap-2 rounded-[14px] bg-[var(--hig-accent)] px-4 text-[16px] font-semibold text-white transition active:scale-[0.985] disabled:opacity-55"
          >
            {isUploadingMemory ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>Guardando recuerdo…</span>
              </>
            ) : memoryDraft?.step.step_number === 8 ? (
              <span>Subir y escanear regalo</span>
            ) : (
              <span>Guardar recuerdo</span>
            )}
          </button>
        }
      >
        {memoryDraft && (
          <form
            id="anniversary-memory-form"
            onSubmit={handleConfirmMemoryUpload}
            className="flex w-full max-w-full min-w-0 flex-col gap-3.5"
          >
            {/* Miniatura auto-altura sin bandas negras */}
            <div className="relative h-auto w-full overflow-hidden rounded-2xl border border-black/[0.06] dark:border-white/10">
              <img
                src={memoryDraft.previewUrl}
                alt="Vista previa del recuerdo"
                className="block h-auto max-h-[260px] w-full object-contain"
              />
              <span className="absolute top-2.5 left-2.5 inline-flex items-center gap-1 rounded-full bg-[#FF2D55]/90 px-2.5 py-1 text-[11px] font-bold text-white shadow-xs backdrop-blur-sm">
                <Heart className="h-3 w-3 fill-white" />
                <span>Aniversario</span>
              </span>
            </div>

            <div className="flex min-w-0 flex-col gap-1.5">
              <label
                htmlFor="anniversary-memory-caption"
                className="text-[13px] font-semibold text-[var(--hig-label-secondary)]"
              >
                Pie de foto (opcional)
              </label>
              <input
                id="anniversary-memory-caption"
                type="text"
                value={memoryCaption}
                onChange={(e) => setMemoryCaption(e.target.value)}
                disabled={isUploadingMemory}
                placeholder="Añadir un pie de foto (opcional)..."
                className="min-h-[48px] w-full min-w-0 rounded-[12px] border border-[var(--hig-border)] bg-[var(--hig-fill-subtle)] px-3.5 text-base text-[var(--hig-label)] placeholder:text-[var(--hig-label-tertiary)] outline-none focus:outline-none"
              />
            </div>
          </form>
        )}
      </HigDrawer>

      {/* Visor a pantalla completa con zoom para entradas PNG y fotos */}
      <Lightbox
        open={Boolean(viewerImage)}
        close={() => setViewerImage(null)}
        slides={
          viewerImage
            ? [{ src: viewerImage.src, title: viewerImage.title }]
            : []
        }
        plugins={[Zoom, Captions]}
        styles={{
          root: { "--yarl__portal_zindex": 900 },
          container: { backgroundColor: "rgba(0, 0, 0, 0.96)" },
        }}
        zoom={{
          maxZoomPixelRatio: 4,
          scrollToZoom: true,
          doubleTapDelay: 300,
          doubleClickDelay: 300,
          doubleClickMaxStops: 1,
        }}
        captions={{
          showToggle: false,
          descriptionTextAlign: "center",
        }}
        render={{
          buttonPrev: () => null,
          buttonNext: () => null,
        }}
        toolbar={{
          buttons: [
            viewerImage?.downloadable ? (
              <button
                key="download-ticket"
                type="button"
                disabled={isDownloadingTicket}
                aria-label="Descargar entrada"
                onClick={handleLightboxDownload}
                className="yarl__button inline-flex h-10 w-10 items-center justify-center rounded-full bg-white/12 text-white backdrop-blur-md transition active:scale-95 disabled:opacity-60"
                style={{ color: "#FFFFFF", padding: "8px" }}
              >
                {isDownloadingTicket ? (
                  <Loader2 className="h-5 w-5 animate-spin" />
                ) : (
                  <Download className="h-5 w-5" />
                )}
              </button>
            ) : null,
            "close",
          ],
        }}
      />
    </div>
  );
}

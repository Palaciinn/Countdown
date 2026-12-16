import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
} from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  AlertCircle,
  Calendar,
  CheckCircle2,
  Loader2,
  MapPin,
  Plus,
  Star,
  Upload,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "../context/AuthContext";
import { HigDrawer } from "./HigDrawer";
import {
  extractPhotoDate,
  extractSupabaseErrorMessage,
  formatShortPhotoDate,
  runWithConcurrency,
  uploadPhotoToGaleria,
} from "../lib/mediaUpload";

export interface PhotoUploadDrawerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  tripId?: string | null;
  locationSuggestions?: readonly string[];
  title?: string;
}

type DraftStatus = "idle" | "uploading" | "done" | "error";

interface DraftPhotoItem {
  id: string;
  file: File;
  previewUrl: string;
  takenAt: Date;
  caption: string;
  favorita: boolean;
  status: DraftStatus;
  errorMessage?: string;
}

const UPLOAD_CONCURRENCY = 3;

export function PhotoUploadDrawer({
  open,
  onOpenChange,
  tripId = null,
  locationSuggestions,
  title,
}: PhotoUploadDrawerProps) {
  const queryClient = useQueryClient();
  const { playerDbName } = useAuth();
  const activeAuthor = playerDbName ?? "Angel";

  const fileInputRef = useRef<HTMLInputElement>(null);
  const itemsRef = useRef<DraftPhotoItem[]>([]);

  const [items, setItems] = useState<DraftPhotoItem[]>([]);
  const [batchLocation, setBatchLocation] = useState("");
  const [isReadingExif, setIsReadingExif] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadTotal, setUploadTotal] = useState(0);
  const [uploadDone, setUploadDone] = useState(0);

  itemsRef.current = items;

  // Limpieza garantizada de ObjectURLs al desmontar
  useEffect(() => {
    return () => {
      for (const item of itemsRef.current) {
        URL.revokeObjectURL(item.previewUrl);
      }
    };
  }, []);

  const clearBatch = () => {
    for (const item of itemsRef.current) {
      URL.revokeObjectURL(item.previewUrl);
    }
    setItems([]);
    setBatchLocation("");
    setUploadTotal(0);
    setUploadDone(0);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const handleOpenChange = (nextOpen: boolean) => {
    if (!nextOpen && isUploading) return;
    if (!nextOpen) clearBatch();
    onOpenChange(nextOpen);
  };

  const handleFilesSelected = async (e: ChangeEvent<HTMLInputElement>) => {
    const fileList = e.target.files;
    if (!fileList || fileList.length === 0) return;

    const files = Array.from(fileList).filter(
      (f) =>
        f.type.startsWith("image/") ||
        /\.(jpe?g|png|webp|gif|heic|heif|avif|bmp)$/i.test(f.name)
    );

    // Permitir volver a elegir archivos inmediatamente después
    e.target.value = "";

    if (files.length === 0) {
      toast.error("Selecciona al menos una imagen válida");
      return;
    }

    setIsReadingExif(true);
    try {
      // Leemos EXIF de cada archivo original ANTES de cualquier compresión en canvas
      const newDrafts = await Promise.all(
        files.map(async (file): Promise<DraftPhotoItem> => {
          const { date } = await extractPhotoDate(file);
          return {
            id: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
            file,
            previewUrl: URL.createObjectURL(file),
            takenAt: date,
            caption: "",
            favorita: false,
            status: "idle",
          };
        })
      );

      setItems((prev) => [...prev, ...newDrafts]);
    } catch (err) {
      console.error("[PhotoUploadDrawer] Error preparando fotos:", err);
      toast.error("No se pudieron preparar algunas fotos");
    } finally {
      setIsReadingExif(false);
    }
  };

  const handleRemoveItem = (id: string) => {
    if (isUploading) return;
    setItems((prev) => {
      const target = prev.find((i) => i.id === id);
      if (target) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((i) => i.id !== id);
    });
  };

  const handleCaptionChange = (id: string, caption: string) => {
    setItems((prev) =>
      prev.map((item) => (item.id === id ? { ...item, caption } : item))
    );
  };

  const handleToggleFavorite = (id: string) => {
    if (isUploading) return;
    setItems((prev) =>
      prev.map((item) =>
        item.id === id ? { ...item, favorita: !item.favorita } : item
      )
    );
  };

  const handleUploadBatch = async () => {
    const pending = items.filter((i) => i.status !== "done");
    if (pending.length === 0 || isUploading) return;

    setIsUploading(true);
    setUploadTotal(pending.length);
    setUploadDone(0);

    // Reiniciamos errores previos antes de subir
    setItems((prev) =>
      prev.map((i) =>
        i.status === "error"
          ? { ...i, status: "idle", errorMessage: undefined }
          : i
      )
    );

    const trimmedLocation = batchLocation.trim() || null;
    const succeededIds = new Set<string>();
    const errorMessages: string[] = [];

    await runWithConcurrency(pending, UPLOAD_CONCURRENCY, async (draft) => {
      setItems((prev) =>
        prev.map((i) =>
          i.id === draft.id
            ? { ...i, status: "uploading", errorMessage: undefined }
            : i
        )
      );

      try {
        await uploadPhotoToGaleria({
          file: draft.file,
          author: activeAuthor,
          takenAt: draft.takenAt,
          description: draft.caption,
          tripId,
          ubicacion: trimmedLocation,
          favorita: draft.favorita,
        });
        succeededIds.add(draft.id);
        setItems((prev) =>
          prev.map((i) => (i.id === draft.id ? { ...i, status: "done" } : i))
        );
      } catch (err) {
        const msg = extractSupabaseErrorMessage(err);
        console.error(
          `[PhotoUploadDrawer] Error subiendo "${draft.file.name}":`,
          err
        );
        errorMessages.push(msg);
        setItems((prev) =>
          prev.map((i) =>
            i.id === draft.id
              ? { ...i, status: "error", errorMessage: msg }
              : i
          )
        );
      } finally {
        setUploadDone((count) => count + 1);
      }
    });

    const succeededCount = succeededIds.size;
    const failedCount = pending.length - succeededCount;

    if (succeededCount > 0) {
      const invalidations: Array<Promise<unknown>> = [
        queryClient.invalidateQueries({ queryKey: ["media_galeria"] }),
        queryClient.invalidateQueries({ queryKey: ["recuerdo_hoy"] }),
        queryClient.invalidateQueries({ queryKey: ["trip_summary_counts"] }),
      ];
      if (tripId) {
        invalidations.push(
          queryClient.invalidateQueries({
            queryKey: ["media_galeria", "trip", tripId],
          })
        );
      }
      await Promise.all(invalidations);
    }

    setIsUploading(false);

    if (failedCount === 0) {
      clearBatch();
      onOpenChange(false);
      toast.success(
        succeededCount === 1
          ? tripId
            ? "Foto añadida al álbum del viaje"
            : "Foto añadida a Recuerdos"
          : tripId
          ? `${succeededCount} fotos añadidas al álbum del viaje`
          : `${succeededCount} fotos añadidas a Recuerdos`
      );
      return;
    }

    // Si hubo fallos parciales, quitamos las ya subidas para que no se dupliquen al reintentar
    if (succeededCount > 0) {
      setItems((prev) => {
        const next: DraftPhotoItem[] = [];
        for (const item of prev) {
          if (succeededIds.has(item.id)) {
            URL.revokeObjectURL(item.previewUrl);
          } else {
            next.push(item);
          }
        }
        return next;
      });
    }

    const firstErr = errorMessages[0] || "Error desconocido";
    toast.error(
      succeededCount > 0
        ? `Subidas ${succeededCount}, fallaron ${failedCount}: ${firstErr}`
        : `No se pudo subir: ${firstErr}`
    );
  };

  const drawerTitle =
    title ?? (tripId ? "Añadir fotos al viaje" : "Añadir fotos");

  const activeUploadIndex = Math.min(uploadDone + 1, Math.max(1, uploadTotal));
  const uploadPct =
    uploadTotal > 0 ? Math.round((uploadDone / uploadTotal) * 100) : 0;

  const pendingCount = items.filter((i) => i.status !== "done").length;

  return (
    <HigDrawer
      open={open}
      onOpenChange={handleOpenChange}
      title={drawerTitle}
      description="Selecciona una o varias fotos; la fecha se detecta automáticamente desde EXIF"
      footer={
        <div className="flex w-full max-w-full min-w-0 flex-col gap-2.5">
          {isUploading && (
            <div className="flex w-full min-w-0 flex-col gap-1.5">
              <div className="flex items-center justify-between gap-2 text-[12px] font-medium text-[var(--hig-label-secondary)]">
                <span className="truncate">
                  Subiendo {activeUploadIndex} de {uploadTotal}…
                </span>
                <span className="tabular-nums shrink-0">{uploadPct}%</span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--hig-fill)]">
                <div
                  className="h-full rounded-full bg-[var(--hig-accent)] transition-all duration-300"
                  style={{ width: `${Math.max(6, uploadPct)}%` }}
                />
              </div>
            </div>
          )}

          <button
            type="button"
            onClick={handleUploadBatch}
            disabled={isUploading || isReadingExif || pendingCount === 0}
            className="inline-flex min-h-[50px] w-full items-center justify-center gap-2 rounded-[14px] bg-[var(--hig-accent)] px-4 text-[16px] font-semibold text-white transition active:scale-[0.985] disabled:opacity-50"
          >
            {isUploading ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span className="tabular-nums">
                  Subiendo {activeUploadIndex} de {uploadTotal}…
                </span>
              </>
            ) : (
              <span>
                {pendingCount <= 1
                  ? "Subir foto"
                  : `Subir ${pendingCount} fotos`}
              </span>
            )}
          </button>
        </div>
      }
    >
      <div className="flex w-full max-w-full min-w-0 flex-col gap-4 overflow-x-hidden">
        {/* Input múltiple oculto compartido para selección inicial y "+ Añadir más" */}
        <input
          ref={fileInputRef}
          id={tripId ? `photo-upload-input-${tripId}` : "photo-upload-input"}
          type="file"
          accept="image/*"
          multiple
          onChange={handleFilesSelected}
          disabled={isUploading}
          className="sr-only"
        />

        {items.length === 0 ? (
          /* Estado vacío: selector múltiple principal */
          <label
            htmlFor={
              tripId ? `photo-upload-input-${tripId}` : "photo-upload-input"
            }
            className="flex w-full max-w-full min-w-0 cursor-pointer flex-col items-center justify-center gap-2.5 rounded-[18px] border border-dashed border-[var(--hig-border)] bg-[var(--hig-fill-subtle)] px-5 py-9 text-center transition active:scale-[0.99]"
          >
            <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--hig-accent-soft)] text-[var(--hig-accent)]">
              {isReadingExif ? (
                <Loader2 className="h-5 w-5 animate-spin" />
              ) : (
                <Upload className="h-5 w-5" />
              )}
            </span>
            <div className="min-w-0">
              <p className="text-[16px] font-semibold text-[var(--hig-label)]">
                {isReadingExif
                  ? "Leyendo fechas de las fotos…"
                  : "Elegir una o varias fotos"}
              </p>
              <p className="mt-1 text-[13px] leading-snug text-[var(--hig-label-secondary)]">
                La fecha se detecta sola desde tus fotos y se optimizan a WebP automáticamente.
              </p>
            </div>
          </label>
        ) : (
          /* Vista resumen del lote */
          <>
            {/* Barra superior: contador + botón compacto "+ Añadir más" */}
            <div className="flex w-full max-w-full min-w-0 items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-2">
                <span className="tabular-nums truncate text-[14px] font-semibold text-[var(--hig-label)]">
                  {items.length}{" "}
                  {items.length === 1
                    ? "foto seleccionada"
                    : "fotos seleccionadas"}
                </span>
                {isReadingExif && (
                  <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-[var(--hig-accent)]" />
                )}
              </div>

              <button
                type="button"
                disabled={isUploading}
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex min-h-[36px] shrink-0 items-center gap-1 rounded-full bg-[var(--hig-accent-soft)] px-3 text-[13px] font-semibold text-[var(--hig-accent)] transition active:scale-95 disabled:opacity-50"
              >
                <Plus className="h-3.5 w-3.5 stroke-[2.5]" />
                <span>Añadir más</span>
              </button>
            </div>

            {/* Ubicación para el lote (píldoras de viaje + campo opcional) */}
            <div className="flex w-full max-w-full min-w-0 flex-col gap-2">
              <label
                htmlFor="batch-photo-location"
                className="flex items-center gap-1.5 text-[13px] font-semibold text-[var(--hig-label-secondary)]"
              >
                <MapPin className="h-3.5 w-3.5 shrink-0" />
                <span>
                  {items.length > 1
                    ? "Ubicación para el lote (opcional)"
                    : "Ubicación (opcional)"}
                </span>
              </label>

              {locationSuggestions && locationSuggestions.length > 0 && (
                <div className="flex w-full max-w-full flex-wrap gap-1.5">
                  {locationSuggestions.map((city) => {
                    const selected = batchLocation.trim() === city;
                    return (
                      <button
                        key={city}
                        type="button"
                        disabled={isUploading}
                        onClick={() =>
                          setBatchLocation(selected ? "" : city)
                        }
                        className={`min-h-[34px] rounded-full border px-3 text-[12px] font-semibold transition active:scale-95 disabled:opacity-50 ${
                          selected
                            ? "border-[var(--hig-accent)] bg-[var(--hig-accent-soft)] text-[var(--hig-accent)]"
                            : "border-[var(--hig-border)] bg-[var(--hig-fill-subtle)] text-[var(--hig-label)]"
                        }`}
                      >
                        {city}
                      </button>
                    );
                  })}
                </div>
              )}

              <input
                id="batch-photo-location"
                type="text"
                value={batchLocation}
                onChange={(e) => setBatchLocation(e.target.value)}
                disabled={isUploading}
                placeholder={
                  locationSuggestions && locationSuggestions.length > 0
                    ? `Ej. ${locationSuggestions.join(", ")}…`
                    : "Ej. Madrid, playa, cena especial…"
                }
                className="min-h-[44px] w-full min-w-0 rounded-[12px] border border-[var(--hig-border)] bg-[var(--hig-fill-subtle)] px-3.5 text-base text-[var(--hig-label)] placeholder:text-[var(--hig-label-tertiary)] outline-none focus:outline-none"
              />
            </div>

            {/* Lista vertical limpia estilo Apple HIG */}
            <div className="flex w-full max-w-full min-w-0 flex-col divide-y divide-[var(--hig-separator)] overflow-hidden rounded-[16px] border border-[var(--hig-border)] bg-[var(--hig-fill-subtle)]">
              {items.map((item) => (
                <div
                  key={item.id}
                  className="flex w-full max-w-full min-w-0 items-start gap-3 p-3"
                >
                  {/* Miniatura cuadrada redondeada */}
                  <div className="relative h-16 w-16 shrink-0 overflow-hidden rounded-[12px] bg-[var(--hig-fill)]">
                    <img
                      src={item.previewUrl}
                      alt={item.file.name}
                      className="h-full w-full object-cover"
                    />
                    {item.status === "uploading" && (
                      <div className="absolute inset-0 flex items-center justify-center bg-black/45">
                        <Loader2 className="h-5 w-5 animate-spin text-white" />
                      </div>
                    )}
                    {item.status === "done" && (
                      <div className="absolute inset-0 flex items-center justify-center bg-black/45">
                        <CheckCircle2 className="h-5 w-5 text-[#30D158]" />
                      </div>
                    )}
                    {item.status === "error" && (
                      <div className="absolute inset-0 flex items-center justify-center bg-black/55">
                        <AlertCircle className="h-5 w-5 text-[#FF453A]" />
                      </div>
                    )}
                  </div>

                  {/* Columna derecha: fecha EXIF + acciones + pie de foto opcional */}
                  <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                    <div className="flex min-w-0 items-center justify-between gap-1.5">
                      <span className="tabular-nums inline-flex min-w-0 items-center gap-1 rounded-full bg-[var(--hig-surface)] px-2 py-0.5 text-[11px] font-semibold text-[var(--hig-label-secondary)]">
                        <Calendar className="h-3 w-3 shrink-0 text-[var(--hig-accent)]" />
                        <span className="truncate">
                          {formatShortPhotoDate(item.takenAt)}
                        </span>
                      </span>

                      <div className="flex shrink-0 items-center gap-1">
                        <button
                          type="button"
                          disabled={isUploading}
                          onClick={() => handleToggleFavorite(item.id)}
                          aria-label={
                            item.favorita
                              ? "Quitar de favoritas"
                              : "Marcar como favorita"
                          }
                          aria-pressed={item.favorita}
                          className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-[var(--hig-surface)] transition active:scale-90 disabled:opacity-50"
                        >
                          <Star
                            className={`h-4 w-4 ${
                              item.favorita
                                ? "fill-[#FFCC00] text-[#FFCC00]"
                                : "text-[var(--hig-label-tertiary)]"
                            }`}
                          />
                        </button>

                        <button
                          type="button"
                          disabled={isUploading}
                          onClick={() => handleRemoveItem(item.id)}
                          aria-label="Quitar foto del lote"
                          className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-[var(--hig-surface)] text-[var(--hig-label-secondary)] transition active:scale-90 disabled:opacity-50"
                        >
                          <X className="h-4 w-4" />
                        </button>
                      </div>
                    </div>

                    <input
                      type="text"
                      value={item.caption}
                      onChange={(e) =>
                        handleCaptionChange(item.id, e.target.value)
                      }
                      disabled={isUploading || item.status === "done"}
                      placeholder="Pie de foto (opcional)…"
                      className="min-h-[38px] w-full min-w-0 rounded-[10px] border border-[var(--hig-border)] bg-[var(--hig-surface)] px-3 text-base text-[var(--hig-label)] placeholder:text-[var(--hig-label-tertiary)] outline-none focus:outline-none disabled:opacity-60"
                    />

                    {item.status === "error" && item.errorMessage && (
                      <p className="break-words text-[11px] font-medium text-[var(--hig-red)]">
                        {item.errorMessage}
                      </p>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </div>
    </HigDrawer>
  );
}

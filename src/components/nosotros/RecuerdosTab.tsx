import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Lightbox, { type Slide } from "yet-another-react-lightbox";
import Zoom from "yet-another-react-lightbox/plugins/zoom";
import Video from "yet-another-react-lightbox/plugins/video";
import Captions from "yet-another-react-lightbox/plugins/captions";
import "yet-another-react-lightbox/styles.css";
import "yet-another-react-lightbox/plugins/captions.css";
import { Download, ImagePlus, Images, Loader2, Plane, Play, Star, Trash2, Upload } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "../../context/AuthContext";
import { useTrips, getTripShortLabel } from "../../hooks/useTrips";
import { supabase } from "../../lib/supabase";
import { HigDrawer } from "../HigDrawer";
import { ConfirmDrawer } from "../ConfirmDrawer";
import {
  compressImageToWebP,
  formatBytes,
  formatMediaDate,
  type MediaItem,
} from "./nosotrosTypes";

interface RecuerdosTabProps {
  addOpen: boolean;
  onAddOpenChange: (open: boolean) => void;
  deepLinkRecuerdoId: string | null;
  onConsumeDeepLink: () => void;
}

async function fetchMediaGaleria(): Promise<MediaItem[]> {
  const { data, error } = await supabase
    .from("media_galeria")
    .select("*")
    .order("created_at", { ascending: false });

  if (error) throw error;

  return ((data ?? []) as Array<Omit<MediaItem, "publicUrl">>).map((item) => {
    const { data: pub } = supabase.storage
      .from("galeria")
      .getPublicUrl(item.file_path);
    return {
      ...item,
      publicUrl: pub?.publicUrl || "",
    };
  });
}

function inferMediaMimeAndExt(
  filePath: string,
  fileType: string,
  blobType: string
): { ext: string; mime: string } {
  const pathExt = filePath.split(".").pop()?.toLowerCase().replace(/[^a-z0-9]/g, "") || "";
  if (blobType && blobType !== "application/octet-stream") {
    const extMap: Record<string, string> = {
      "image/webp": "webp",
      "image/jpeg": "jpg",
      "image/png": "png",
      "image/heic": "heic",
      "video/mp4": "mp4",
      "video/quicktime": "mov",
      "video/webm": "webm",
    };
    return {
      ext: extMap[blobType] || pathExt || (fileType === "video" ? "mp4" : "jpg"),
      mime: blobType,
    };
  }
  const byExt: Record<string, string> = {
    webp: "image/webp",
    jpg: "image/jpeg",
    jpeg: "image/jpeg",
    png: "image/png",
    heic: "image/heic",
    mp4: "video/mp4",
    m4v: "video/mp4",
    mov: "video/quicktime",
    webm: "video/webm",
  };
  if (pathExt && byExt[pathExt]) {
    return { ext: pathExt === "jpeg" ? "jpg" : pathExt, mime: byExt[pathExt] };
  }
  return fileType === "video"
    ? { ext: "mp4", mime: "video/mp4" }
    : { ext: "jpg", mime: "image/jpeg" };
}

export function RecuerdosTab({
  addOpen,
  onAddOpenChange,
  deepLinkRecuerdoId,
  onConsumeDeepLink,
}: RecuerdosTabProps) {
  const queryClient = useQueryClient();
  const { playerDbName } = useAuth();
  const activeAuthor = playerDbName ?? "Angel";

  const { data: rawItems = [], isLoading, isFetched } = useQuery({
    queryKey: ["media_galeria"],
    queryFn: fetchMediaGaleria,
  });

  const { trips, lockedTripIds } = useTrips();

  // Blindaje anti-spoiler: oculta para Lily cualquier recuerdo de un viaje bloqueado
  const items = useMemo(
    () =>
      rawItems.filter((item) => {
        if (!item.trip_id) return true;
        return !lockedTripIds.has(item.trip_id);
      }),
    [rawItems, lockedTripIds]
  );

  const tripLabelById = useMemo(() => {
    const map = new Map<string, string>();
    for (const t of trips) {
      map.set(t.id, getTripShortLabel(t));
    }
    return map;
  }, [trips]);

  // Visor Lightbox
  const [lightboxIndex, setLightboxIndex] = useState(-1);
  const [deletingItem, setDeletingItem] = useState<MediaItem | null>(null);
  const [isDownloading, setIsDownloading] = useState(false);
  const consumedDeepLinkRef = useRef<string | null>(null);

  // Deep-link desde HoyPage (`?recuerdo=<id>`)
  useEffect(() => {
    if (!deepLinkRecuerdoId) return;
    if (consumedDeepLinkRef.current === deepLinkRecuerdoId) return;
    if (!isFetched) return;

    const idx = items.findIndex(
      (m) => String(m.id) === String(deepLinkRecuerdoId)
    );
    consumedDeepLinkRef.current = deepLinkRecuerdoId;
    if (idx >= 0) {
      setLightboxIndex(idx);
    }
    onConsumeDeepLink();
  }, [deepLinkRecuerdoId, isFetched, items, onConsumeDeepLink]);

  // Slides para yet-another-react-lightbox (Zoom + Video + Captions)
  const slides = useMemo<Slide[]>(() => {
    return items.map((item) => {
      const dateStr = formatMediaDate(item.created_at);
      const tripLabel = item.trip_id ? tripLabelById.get(item.trip_id) : null;
      const loc = item.ubicacion?.trim() || "";
      const titleParts = [
        dateStr,
        loc || (tripLabel ? `Viaje a ${tripLabel}` : ""),
      ].filter(Boolean);
      const titleStr = titleParts.join(" · ");
      const desc = item.description?.trim() || "";
      if (item.file_type === "video") {
        return {
          type: "video" as const,
          sources: [
            {
              src: item.publicUrl,
              type: inferMediaMimeAndExt(item.file_path, "video", "").mime,
            },
          ],
          title: titleStr || undefined,
          description: desc || undefined,
        };
      }
      return {
        src: item.publicUrl,
        alt: desc || "Recuerdo",
        title: titleStr || undefined,
        description: desc || undefined,
      };
    });
  }, [items, tripLabelById]);

  // Estado formulario subida de recuerdo
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [description, setDescription] = useState("");
  const [uploadPct, setUploadPct] = useState(0);
  const [uploadStage, setUploadStage] = useState("");
  const [isUploading, setIsUploading] = useState(false);

  // Limpieza del ObjectURL de preview
  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const resetUploadForm = () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setSelectedFile(null);
    setPreviewUrl(null);
    setDescription("");
    setUploadPct(0);
    setUploadStage("");
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const handleDrawerOpenChange = (open: boolean) => {
    if (!open && isUploading) return;
    if (!open) resetUploadForm();
    onAddOpenChange(open);
  };

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] ?? null;
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setSelectedFile(file);
    if (file) {
      setPreviewUrl(URL.createObjectURL(file));
    } else {
      setPreviewUrl(null);
    }
  };

  const handleUploadSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedFile || isUploading) {
      toast.error("Elige primero una foto o vídeo");
      return;
    }

    const isImage = selectedFile.type.startsWith("image/");
    const isVideo = selectedFile.type.startsWith("video/");
    if (!isImage && !isVideo) {
      toast.error("Solo se admiten imágenes o vídeos");
      return;
    }

    setIsUploading(true);
    let progressTimer: ReturnType<typeof setInterval> | null = null;

    try {
      let uploadPayload: Blob | File = selectedFile;
      let ext =
        selectedFile.name.split(".").pop()?.toLowerCase().replace(/[^a-z0-9]/g, "") ||
        (isVideo ? "mp4" : "jpg");
      let contentType =
        selectedFile.type || (isVideo ? "video/mp4" : "image/jpeg");
      const fileType: "image" | "video" = isVideo ? "video" : "image";

      if (isImage) {
        setUploadPct(25);
        setUploadStage("Comprimiendo foto a WebP…");
        const compressed = await compressImageToWebP(selectedFile, {
          maxWidth: 1600,
          quality: 0.82,
        });
        uploadPayload = compressed.blob;
        ext = compressed.ext;
        contentType = compressed.mime;
        setUploadPct(58);
        setUploadStage(
          `Subiendo ${ext.toUpperCase()} (${formatBytes(uploadPayload.size)})…`
        );
      } else {
        let pct = 18;
        setUploadPct(pct);
        setUploadStage(`Subiendo vídeo (${formatBytes(selectedFile.size)})…`);
        progressTimer = setInterval(() => {
          pct = Math.min(88, pct + 7);
          setUploadPct(pct);
        }, 450);
      }

      // Ruta exacta compatible con v1 y HoyPage: `${who}/${YYYY-MM-DD}/${ts}-${rand}.${ext}`
      const carpeta = new Date().toISOString().slice(0, 10);
      const filePath = `${activeAuthor}/${carpeta}/${Date.now()}-${Math.random()
        .toString(36)
        .slice(2)}.${ext}`;

      const { error: storageErr } = await supabase.storage
        .from("galeria")
        .upload(filePath, uploadPayload, { contentType });

      if (progressTimer) clearInterval(progressTimer);
      if (storageErr) throw storageErr;

      setUploadPct(92);
      setUploadStage("Guardando recuerdo…");

      const { error: dbErr } = await supabase.from("media_galeria").insert({
        file_path: filePath,
        file_type: fileType,
        description: description.trim() || null,
      });

      if (dbErr) throw dbErr;

      setUploadPct(100);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["media_galeria"] }),
        queryClient.invalidateQueries({ queryKey: ["recuerdo_hoy"] }),
      ]);

      resetUploadForm();
      onAddOpenChange(false);
      toast.success("Recuerdo añadido a la galería");
    } catch (err) {
      if (progressTimer) clearInterval(progressTimer);
      console.error("Error subiendo recuerdo:", err);
      toast.error("No se pudo subir el recuerdo");
    } finally {
      setIsUploading(false);
    }
  };

  // Mutación borrar recuerdo (Storage + media_galeria)
  const deleteMediaMutation = useMutation({
    mutationFn: async (item: MediaItem) => {
      const { error: stErr } = await supabase.storage
        .from("galeria")
        .remove([item.file_path]);
      if (stErr) throw stErr;

      const { error: dbErr } = await supabase
        .from("media_galeria")
        .delete()
        .eq("id", item.id);
      if (dbErr) throw dbErr;
      return item;
    },
    onSuccess: (deleted) => {
      const remaining = items.filter((m) => String(m.id) !== String(deleted.id));
      queryClient.setQueryData<MediaItem[]>(["media_galeria"], remaining);
      queryClient.invalidateQueries({ queryKey: ["media_galeria"] });
      queryClient.invalidateQueries({ queryKey: ["recuerdo_hoy"] });

      setDeletingItem(null);
      if (remaining.length === 0) {
        setLightboxIndex(-1);
      } else if (lightboxIndex >= remaining.length) {
        setLightboxIndex(remaining.length - 1);
      }
      toast.success("Recuerdo eliminado");
    },
    onError: () => {
      toast.error("No se pudo eliminar el recuerdo");
    },
  });

  const handleSaveRecuerdo = async (item: MediaItem) => {
    if (isDownloading) return;
    setIsDownloading(true);
    try {
      const response = await fetch(item.publicUrl);
      if (!response.ok) throw new Error("Error al descargar el archivo");
      const rawBlob = await response.blob();
      const { ext, mime } = inferMediaMimeAndExt(
        item.file_path,
        item.file_type,
        rawBlob.type
      );

      const datePart = item.created_at
        ? new Date(item.created_at).toISOString().slice(0, 10)
        : new Date().toISOString().slice(0, 10);
      const fileName = `recuerdo-${datePart}.${ext}`;
      const typedBlob =
        rawBlob.type === mime ? rawBlob : new Blob([rawBlob], { type: mime });
      const file = new File([typedBlob], fileName, { type: mime });

      // iOS / navegadores con Web Share Level 2 → hoja nativa "Guardar imagen / Guardar vídeo"
      if (
        typeof navigator !== "undefined" &&
        typeof navigator.canShare === "function" &&
        typeof navigator.share === "function" &&
        navigator.canShare({ files: [file] })
      ) {
        try {
          await navigator.share({ files: [file] });
        } catch (err) {
          if (err instanceof DOMException && err.name === "AbortError") {
            return;
          }
          throw err;
        }
        return;
      }

      // Fallback escritorio: descarga directa
      const url = URL.createObjectURL(typedBlob);
      const a = document.createElement("a");
      a.href = url;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1500);
      toast.success("Recuerdo descargado");
    } catch (err) {
      console.error("Error guardando recuerdo:", err);
      toast.error("No se pudo guardar el recuerdo");
    } finally {
      setIsDownloading(false);
    }
  };

  const currentLightboxItem =
    lightboxIndex >= 0 && lightboxIndex < items.length
      ? items[lightboxIndex]
      : null;

  return (
    <div className="flex flex-col gap-3">
      {/* Contador sutil */}
      {!isLoading && items.length > 0 && (
        <div className="flex items-center justify-between px-1">
          <span className="tabular-nums text-[12px] font-semibold tracking-wider text-[var(--hig-label-secondary)] uppercase">
            {items.length} {items.length === 1 ? "recuerdo" : "recuerdos"}
          </span>
          <span className="text-[12px] text-[var(--hig-label-tertiary)]">
            Toca para ampliar
          </span>
        </div>
      )}

      {/* Cuadrícula estilo Apple Photos (3 columnas) */}
      {isLoading ? (
        <div className="grid grid-cols-3 gap-1">
          {Array.from({ length: 9 }).map((_, idx) => (
            <div
              key={idx}
              className="aspect-square animate-pulse rounded-[8px] bg-[var(--hig-fill)]"
            />
          ))}
        </div>
      ) : items.length === 0 ? (
        <section className="hig-card flex flex-col items-center gap-2.5 px-5 py-10 text-center">
          <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--hig-pink-soft)] text-[var(--hig-pink)]">
            <Images className="h-6 w-6" />
          </span>
          <h3 className="text-[17px] font-bold text-[var(--hig-label)]">
            Vuestra galería está vacía
          </h3>
          <p className="max-w-[260px] text-[14px] text-[var(--hig-label-secondary)]">
            Sube fotos o vídeos para guardar vuestros momentos. Las fotos se optimizan automáticamente a WebP.
          </p>
          <button
            type="button"
            onClick={() => onAddOpenChange(true)}
            className="mt-1 inline-flex min-h-[42px] items-center gap-1.5 rounded-full bg-[var(--hig-accent)] px-4 text-[14px] font-semibold text-white active:scale-[0.97]"
          >
            <ImagePlus className="h-4 w-4" />
            <span>Subir recuerdo</span>
          </button>
        </section>
      ) : (
        <div className="-mx-2 grid grid-cols-3 gap-[3px] sm:mx-0 sm:gap-1.5">
          {items.map((item, idx) => {
            const isVideo = item.file_type === "video";
            const tripShort = item.trip_id
              ? tripLabelById.get(item.trip_id) || "Viaje"
              : null;
            const locText = item.ubicacion?.trim() || "";
            const badgeText = tripShort
              ? locText
                ? `${tripShort} · ${locText}`
                : tripShort
              : locText || null;

            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setLightboxIndex(idx)}
                aria-label={
                  item.description?.trim()
                    ? `Ver recuerdo: ${item.description.trim()}`
                    : `Ver recuerdo ${idx + 1}`
                }
                className="group relative aspect-square w-full overflow-hidden rounded-[6px] bg-[var(--hig-fill)] sm:rounded-[10px]"
              >
                {isVideo ? (
                  <>
                    <video
                      src={`${item.publicUrl}#t=0.001`}
                      preload="metadata"
                      muted
                      playsInline
                      className="h-full w-full object-cover"
                    />
                    <span
                      aria-hidden="true"
                      className="absolute right-1.5 bottom-1.5 flex h-6 w-6 items-center justify-center rounded-full bg-black/60 text-white backdrop-blur-sm"
                    >
                      <Play className="ml-0.5 h-3 w-3 fill-white" />
                    </span>
                  </>
                ) : (
                  <img
                    src={item.publicUrl}
                    alt={item.description?.trim() || "Recuerdo"}
                    loading="lazy"
                    decoding="async"
                    className="h-full w-full object-cover transition duration-200 group-active:scale-[0.97]"
                  />
                )}

                {/* Etiqueta discreta de viaje / ubicación */}
                {badgeText && (
                  <span
                    aria-hidden="true"
                    className="absolute bottom-1.5 left-1.5 inline-flex max-w-[calc(100%-34px)] items-center gap-1 rounded-full bg-black/58 px-1.5 py-0.5 text-[10px] font-semibold text-white backdrop-blur-sm"
                  >
                    {tripShort && <Plane className="h-2.5 w-2.5 shrink-0" />}
                    <span className="truncate">{badgeText}</span>
                  </span>
                )}

                {/* Estrella discreta si es favorita */}
                {item.favorita && (
                  <span
                    aria-hidden="true"
                    className="absolute top-1.5 right-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-black/50 backdrop-blur-sm"
                  >
                    <Star className="h-3 w-3 fill-[#FFCC00] text-[#FFCC00]" />
                  </span>
                )}
              </button>
            );
          })}
        </div>
      )}

      {/* Visor Lightbox (yet-another-react-lightbox + Zoom + Video + Captions) */}
      <Lightbox
        open={lightboxIndex >= 0}
        close={() => {
          if (deletingItem) return;
          setLightboxIndex(-1);
        }}
        index={lightboxIndex}
        slides={slides}
        plugins={[Zoom, Video, Captions]}
        styles={{
          root: { "--yarl__portal_zindex": 800 },
          container: { backgroundColor: "rgba(0, 0, 0, 0.96)" },
        }}
        zoom={{
          maxZoomPixelRatio: 3,
          scrollToZoom: true,
          doubleTapDelay: 300,
          doubleClickDelay: 300,
          doubleClickMaxStops: 1,
        }}
        video={{
          controls: true,
          playsInline: true,
          autoPlay: false,
        }}
        captions={{
          showToggle: false,
          descriptionTextAlign: "center",
          descriptionMaxLines: 4,
        }}
        controller={{
          closeOnBackdropClick: false,
          closeOnPullDown: !deletingItem,
        }}
        on={{
          view: ({ index }) => setLightboxIndex(index),
        }}
        toolbar={{
          buttons: [
            currentLightboxItem ? (
              <button
                key="download-recuerdo"
                type="button"
                disabled={isDownloading}
                aria-label="Guardar recuerdo"
                onClick={() => handleSaveRecuerdo(currentLightboxItem)}
                className="yarl__button inline-flex h-10 w-10 items-center justify-center rounded-full bg-white/12 text-white backdrop-blur-md transition active:scale-95 disabled:opacity-60"
                style={{ color: "#FFFFFF", padding: "8px" }}
              >
                {isDownloading ? (
                  <Loader2 className="h-5 w-5 animate-spin" />
                ) : (
                  <Download className="h-5 w-5" />
                )}
              </button>
            ) : null,
            currentLightboxItem ? (
              <button
                key="delete-recuerdo"
                type="button"
                aria-label="Eliminar recuerdo"
                onClick={() => setDeletingItem(currentLightboxItem)}
                className="yarl__button inline-flex h-10 w-10 items-center justify-center rounded-full bg-white/12 text-[#FF453A] backdrop-blur-md transition active:scale-95"
                style={{ color: "#FF453A", padding: "8px" }}
              >
                <Trash2 className="h-5 w-5" />
              </button>
            ) : null,
            "close",
          ],
        }}
      />

      {/* Drawer: Subir nuevo recuerdo con compresión WebP */}
      <HigDrawer
        open={addOpen}
        onOpenChange={handleDrawerOpenChange}
        title="Nuevo recuerdo"
        description="Sube una foto o vídeo a la galería compartida"
        footer={
          <button
            type="submit"
            form="recuerdo-upload-form"
            disabled={isUploading || !selectedFile}
            className="min-h-[50px] w-full rounded-[14px] bg-[var(--hig-accent)] px-4 text-[16px] font-semibold text-white transition active:scale-[0.985] disabled:opacity-50"
          >
            {isUploading ? uploadStage || "Subiendo..." : "Guardar recuerdo"}
          </button>
        }
      >
        <form
          id="recuerdo-upload-form"
          onSubmit={handleUploadSubmit}
          className="flex flex-col gap-4"
        >
          {/* Selector de archivo + preview */}
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*,video/*"
            onChange={handleFileChange}
            disabled={isUploading}
            className="sr-only"
            id="recuerdo-file-input"
          />

          <label
            htmlFor="recuerdo-file-input"
            className="flex cursor-pointer flex-col items-center justify-center gap-2 overflow-hidden rounded-[16px] border border-dashed border-[var(--hig-border)] bg-[var(--hig-fill-subtle)] p-4 text-center transition active:scale-[0.99]"
          >
            {previewUrl && selectedFile ? (
              <div className="flex w-full flex-col items-center gap-2.5">
                {selectedFile.type.startsWith("video/") ? (
                  <video
                    src={previewUrl}
                    controls
                    playsInline
                    muted
                    className="max-h-[220px] w-full rounded-[12px] bg-black object-contain"
                  />
                ) : (
                  <img
                    src={previewUrl}
                    alt="Vista previa"
                    className="max-h-[220px] w-full rounded-[12px] object-contain"
                  />
                )}
                <div className="text-[12px] text-[var(--hig-label-secondary)]">
                  <span className="font-semibold text-[var(--hig-label)]">
                    {selectedFile.name}
                  </span>{" "}
                  · {formatBytes(selectedFile.size)}
                  {selectedFile.type.startsWith("image/") && (
                    <span className="block text-[11px] text-[var(--hig-accent)]">
                      Se comprimirá a WebP (máx. 1600px, calidad 82%)
                    </span>
                  )}
                </div>
              </div>
            ) : (
              <>
                <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--hig-accent-soft)] text-[var(--hig-accent)]">
                  <Upload className="h-5 w-5" />
                </span>
                <div>
                  <p className="text-[15px] font-semibold text-[var(--hig-label)]">
                    Elegir foto o vídeo
                  </p>
                  <p className="mt-0.5 text-[12px] text-[var(--hig-label-secondary)]">
                    Las fotos se optimizan automáticamente a WebP
                  </p>
                </div>
              </>
            )}
          </label>

          {/* Barra de progreso */}
          {isUploading && (
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between text-[12px] font-medium text-[var(--hig-label-secondary)]">
                <span>{uploadStage}</span>
                <span className="tabular-nums">{uploadPct}%</span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--hig-fill)]">
                <div
                  className="h-full rounded-full bg-[var(--hig-accent)] transition-all duration-300"
                  style={{ width: `${uploadPct}%` }}
                />
              </div>
            </div>
          )}

          {/* Descripción */}
          <div className="flex flex-col gap-1.5">
            <label
              htmlFor="recuerdo-desc"
              className="text-[13px] font-semibold text-[var(--hig-label-secondary)]"
            >
              Descripción (opcional)
            </label>
            <textarea
              id="recuerdo-desc"
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              disabled={isUploading}
              placeholder="Ej. Cena en la playa, escapada de finde..."
              className="w-full resize-none rounded-[12px] border border-[var(--hig-border)] bg-[var(--hig-fill-subtle)] p-3.5 text-[15px] text-[var(--hig-label)] placeholder:text-[var(--hig-label-tertiary)]"
            />
          </div>
        </form>
      </HigDrawer>

      {/* Confirmación de borrado (z-[1010/1020] > Lightbox z-800) */}
      <ConfirmDrawer
        open={Boolean(deletingItem)}
        onOpenChange={(open) => {
          if (!open) setDeletingItem(null);
        }}
        title="Eliminar recuerdo"
        description="Se borrará permanentemente de vuestra galería compartida."
        confirmLabel="Eliminar recuerdo"
        loading={deleteMediaMutation.isPending}
        onConfirm={() => {
          if (deletingItem) deleteMediaMutation.mutate(deletingItem);
        }}
      />
    </div>
  );
}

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
import {
  Download,
  ImagePlus,
  Images,
  Loader2,
  MapPin,
  Play,
  Star,
  Trash2,
  Upload,
} from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "../../context/AuthContext";
import { supabase } from "../../lib/supabase";
import { HigDrawer } from "../HigDrawer";
import { ConfirmDrawer } from "../ConfirmDrawer";
import {
  compressImageToWebP,
  formatBytes,
  formatMediaDate,
  type MediaItem,
} from "../nosotros/nosotrosTypes";

interface TripPhotosTabProps {
  tripId: string;
  addOpen: boolean;
  onAddOpenChange: (open: boolean) => void;
}

const LOCATION_PRESETS_ROMANIA = ["Bucarest", "Malu Spart", "Madrid"] as const;

async function fetchTripMedia(tripId: string): Promise<MediaItem[]> {
  const { data, error } = await supabase
    .from("media_galeria")
    .select("*")
    .eq("trip_id", tripId)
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
  const pathExt =
    filePath.split(".").pop()?.toLowerCase().replace(/[^a-z0-9]/g, "") || "";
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

function todayIsoDate(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(
    2,
    "0"
  )}-${String(d.getDate()).padStart(2, "0")}`;
}

export function TripPhotosTab({
  tripId,
  addOpen,
  onAddOpenChange,
}: TripPhotosTabProps) {
  const queryClient = useQueryClient();
  const { playerDbName } = useAuth();
  const activeAuthor = playerDbName ?? "Angel";

  const queryKey = ["media_galeria", "trip", tripId] as const;

  const { data: items = [], isLoading } = useQuery({
    queryKey,
    queryFn: () => fetchTripMedia(tripId),
    enabled: Boolean(tripId),
  });

  const [onlyFavorites, setOnlyFavorites] = useState(false);
  const visibleItems = useMemo(
    () => (onlyFavorites ? items.filter((i) => i.favorita) : items),
    [items, onlyFavorites]
  );

  // Lightbox
  const [lightboxIndex, setLightboxIndex] = useState(-1);
  const [deletingItem, setDeletingItem] = useState<MediaItem | null>(null);
  const [isDownloading, setIsDownloading] = useState(false);

  // Formulario subida
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [photoDate, setPhotoDate] = useState(() => todayIsoDate());
  const [ubicacion, setUbicacion] = useState("");
  const [description, setDescription] = useState("");
  const [favorita, setFavorita] = useState(false);
  const [uploadPct, setUploadPct] = useState(0);
  const [uploadStage, setUploadStage] = useState("");
  const [isUploading, setIsUploading] = useState(false);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const resetForm = () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setSelectedFile(null);
    setPreviewUrl(null);
    setPhotoDate(todayIsoDate());
    setUbicacion("");
    setDescription("");
    setFavorita(false);
    setUploadPct(0);
    setUploadStage("");
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const handleDrawerChange = (open: boolean) => {
    if (!open && isUploading) return;
    if (!open) resetForm();
    onAddOpenChange(open);
  };

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] ?? null;
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setSelectedFile(file);
    setPreviewUrl(file ? URL.createObjectURL(file) : null);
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
        selectedFile.name
          .split(".")
          .pop()
          ?.toLowerCase()
          .replace(/[^a-z0-9]/g, "") || (isVideo ? "mp4" : "jpg");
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
        setUploadPct(60);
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

      const folderDate = photoDate || todayIsoDate();
      const filePath = `${activeAuthor}/${folderDate}/${Date.now()}-${Math.random()
        .toString(36)
        .slice(2)}.${ext}`;

      const { error: storageErr } = await supabase.storage
        .from("galeria")
        .upload(filePath, uploadPayload, { contentType });

      if (progressTimer) clearInterval(progressTimer);
      if (storageErr) throw storageErr;

      setUploadPct(92);
      setUploadStage("Guardando en álbum del viaje…");

      // Guardar fecha real elegida (mediodía local para evitar desfases de zona horaria)
      const createdAtIso = photoDate
        ? new Date(`${photoDate}T12:00:00`).toISOString()
        : new Date().toISOString();

      const { error: dbErr } = await supabase.from("media_galeria").insert({
        file_path: filePath,
        file_type: fileType,
        description: description.trim() || null,
        trip_id: tripId,
        ubicacion: ubicacion.trim() || null,
        favorita,
        created_at: createdAtIso,
      });

      if (dbErr) throw dbErr;

      setUploadPct(100);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey }),
        queryClient.invalidateQueries({ queryKey: ["media_galeria"] }),
        queryClient.invalidateQueries({ queryKey: ["recuerdo_hoy"] }),
        queryClient.invalidateQueries({ queryKey: ["trip_summary_counts"] }),
      ]);

      resetForm();
      onAddOpenChange(false);
      toast.success("Foto añadida al álbum del viaje");
    } catch (err) {
      if (progressTimer) clearInterval(progressTimer);
      console.error("Error subiendo foto del viaje:", err);
      toast.error("No se pudo subir la foto");
    } finally {
      setIsUploading(false);
    }
  };

  // Toggle favorita en vivo desde el Lightbox
  const toggleFavoriteMutation = useMutation({
    mutationFn: async ({
      id,
      nextFav,
    }: {
      id: number | string;
      nextFav: boolean;
    }) => {
      const { error } = await supabase
        .from("media_galeria")
        .update({ favorita: nextFav })
        .eq("id", id);
      if (error) throw error;
    },
    onMutate: async ({ id, nextFav }) => {
      await queryClient.cancelQueries({ queryKey });
      const prev = queryClient.getQueryData<MediaItem[]>(queryKey);
      queryClient.setQueryData<MediaItem[]>(queryKey, (old = []) =>
        old.map((m) =>
          String(m.id) === String(id) ? { ...m, favorita: nextFav } : m
        )
      );
      return { prev };
    },
    onError: (_err, _vars, ctx) => {
      if (ctx?.prev) queryClient.setQueryData(queryKey, ctx.prev);
      toast.error("No se pudo actualizar favorita");
    },
    onSuccess: (_d, vars) => {
      toast.success(vars.nextFav ? "Marcada como favorita" : "Quitada de favoritas");
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey });
      queryClient.invalidateQueries({ queryKey: ["media_galeria"] });
    },
  });

  // Borrar foto del viaje
  const deleteMutation = useMutation({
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
      const remaining = visibleItems.filter(
        (m) => String(m.id) !== String(deleted.id)
      );
      queryClient.invalidateQueries({ queryKey });
      queryClient.invalidateQueries({ queryKey: ["media_galeria"] });
      queryClient.invalidateQueries({ queryKey: ["recuerdo_hoy"] });
      queryClient.invalidateQueries({ queryKey: ["trip_summary_counts"] });
      setDeletingItem(null);
      if (remaining.length === 0) setLightboxIndex(-1);
      else if (lightboxIndex >= remaining.length)
        setLightboxIndex(remaining.length - 1);
      toast.success("Foto eliminada");
    },
    onError: () => {
      toast.error("No se pudo eliminar la foto");
    },
  });

  const handleSaveMedia = async (item: MediaItem) => {
    if (isDownloading) return;
    setIsDownloading(true);
    try {
      const response = await fetch(item.publicUrl);
      if (!response.ok) throw new Error("Error al descargar");
      const rawBlob = await response.blob();
      const { ext, mime } = inferMediaMimeAndExt(
        item.file_path,
        item.file_type,
        rawBlob.type
      );
      const datePart = item.created_at
        ? new Date(item.created_at).toISOString().slice(0, 10)
        : todayIsoDate();
      const fileName = `viaje-${datePart}.${ext}`;
      const typedBlob =
        rawBlob.type === mime ? rawBlob : new Blob([rawBlob], { type: mime });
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

      const url = URL.createObjectURL(typedBlob);
      const a = document.createElement("a");
      a.href = url;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1500);
      toast.success("Archivo descargado");
    } catch {
      toast.error("No se pudo guardar el archivo");
    } finally {
      setIsDownloading(false);
    }
  };

  const slides = useMemo<Slide[]>(() => {
    return visibleItems.map((item) => {
      const dateStr = formatMediaDate(item.created_at);
      const loc = item.ubicacion?.trim() || "";
      const titleStr = [dateStr, loc].filter(Boolean).join(" · ");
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
        alt: desc || "Foto del viaje",
        title: titleStr || undefined,
        description: desc || undefined,
      };
    });
  }, [visibleItems]);

  const currentItem =
    lightboxIndex >= 0 && lightboxIndex < visibleItems.length
      ? visibleItems[lightboxIndex]
      : null;

  const favCount = items.filter((i) => i.favorita).length;

  return (
    <div className="flex flex-col gap-3">
      {/* Barra superior: contador + filtro Favoritas */}
      {!isLoading && items.length > 0 && (
        <div className="flex items-center justify-between gap-2 px-1">
          <span className="tabular-nums text-[12px] font-semibold tracking-wider text-[var(--hig-label-secondary)] uppercase">
            {visibleItems.length}{" "}
            {visibleItems.length === 1 ? "recuerdo" : "recuerdos"}
          </span>

          {favCount > 0 && (
            <button
              type="button"
              onClick={() => setOnlyFavorites((v) => !v)}
              className={`inline-flex min-h-[32px] items-center gap-1 rounded-full border px-2.5 text-[12px] font-semibold transition ${
                onlyFavorites
                  ? "border-[#FFCC00] bg-[#FFCC00]/20 text-[#B25000] dark:text-[#FFD60A]"
                  : "border-[var(--hig-border)] bg-[var(--hig-surface)] text-[var(--hig-label-secondary)]"
              }`}
            >
              <Star
                className={`h-3.5 w-3.5 ${
                  onlyFavorites ? "fill-current" : ""
                }`}
              />
              <span className="tabular-nums">Favoritas ({favCount})</span>
            </button>
          )}
        </div>
      )}

      {/* Cuadrícula Apple Photos */}
      {isLoading ? (
        <div className="grid grid-cols-3 gap-1">
          {Array.from({ length: 6 }).map((_, idx) => (
            <div
              key={idx}
              className="aspect-square animate-pulse rounded-[8px] bg-[var(--hig-fill)]"
            />
          ))}
        </div>
      ) : visibleItems.length === 0 ? (
        <section className="hig-card flex flex-col items-center gap-2.5 px-5 py-10 text-center">
          <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--hig-pink-soft)] text-[var(--hig-pink)]">
            <Images className="h-6 w-6" />
          </span>
          <h3 className="text-[17px] font-bold text-[var(--hig-label)]">
            {onlyFavorites
              ? "Sin favoritas en este viaje"
              : "Álbum del viaje vacío"}
          </h3>
          <p className="max-w-[260px] text-[14px] text-[var(--hig-label-secondary)]">
            Sube fotos y vídeos con su fecha y ubicación; quedarán conectados a Recuerdos y listos para el Recap anual.
          </p>
          <button
            type="button"
            onClick={() => onAddOpenChange(true)}
            className="mt-1 inline-flex min-h-[42px] items-center gap-1.5 rounded-full bg-[var(--hig-accent)] px-4 text-[14px] font-semibold text-white active:scale-[0.97]"
          >
            <ImagePlus className="h-4 w-4" />
            <span>Añadir foto al viaje</span>
          </button>
        </section>
      ) : (
        <div className="-mx-2 grid grid-cols-3 gap-[3px] sm:mx-0 sm:gap-1.5">
          {visibleItems.map((item, idx) => {
            const isVideo = item.file_type === "video";
            const loc = item.ubicacion?.trim() || "";
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setLightboxIndex(idx)}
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
                    alt={item.description?.trim() || "Foto del viaje"}
                    loading="lazy"
                    decoding="async"
                    className="h-full w-full object-cover transition duration-200 group-active:scale-[0.97]"
                  />
                )}

                {loc && (
                  <span
                    aria-hidden="true"
                    className="absolute bottom-1.5 left-1.5 inline-flex max-w-[calc(100%-34px)] items-center gap-0.5 rounded-full bg-black/58 px-1.5 py-0.5 text-[10px] font-semibold text-white backdrop-blur-sm"
                  >
                    <MapPin className="h-2.5 w-2.5 shrink-0" />
                    <span className="truncate">{loc}</span>
                  </span>
                )}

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

      {/* Lightbox con Favorita + Guardar + Borrar */}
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
        video={{ controls: true, playsInline: true, autoPlay: false }}
        captions={{
          showToggle: false,
          descriptionTextAlign: "center",
          descriptionMaxLines: 4,
        }}
        controller={{
          closeOnBackdropClick: false,
          closeOnPullDown: !deletingItem,
        }}
        on={{ view: ({ index }) => setLightboxIndex(index) }}
        toolbar={{
          buttons: [
            currentItem ? (
              <button
                key="fav-trip-photo"
                type="button"
                aria-label={
                  currentItem.favorita
                    ? "Quitar de favoritas"
                    : "Marcar como favorita"
                }
                onClick={() =>
                  toggleFavoriteMutation.mutate({
                    id: currentItem.id,
                    nextFav: !currentItem.favorita,
                  })
                }
                className="yarl__button inline-flex h-10 w-10 items-center justify-center rounded-full bg-white/12 backdrop-blur-md transition active:scale-95"
                style={{
                  color: currentItem.favorita ? "#FFCC00" : "#FFFFFF",
                  padding: "8px",
                }}
              >
                <Star
                  className={`h-5 w-5 ${
                    currentItem.favorita ? "fill-[#FFCC00]" : ""
                  }`}
                />
              </button>
            ) : null,
            currentItem ? (
              <button
                key="download-trip-photo"
                type="button"
                disabled={isDownloading}
                aria-label="Guardar foto"
                onClick={() => handleSaveMedia(currentItem)}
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
            currentItem ? (
              <button
                key="delete-trip-photo"
                type="button"
                aria-label="Eliminar foto"
                onClick={() => setDeletingItem(currentItem)}
                className="yarl__button inline-flex h-10 w-10 items-center justify-center rounded-full bg-white/12 backdrop-blur-md transition active:scale-95"
                style={{ color: "#FF453A", padding: "8px" }}
              >
                <Trash2 className="h-5 w-5" />
              </button>
            ) : null,
            "close",
          ],
        }}
      />

      {/* Drawer: Añadir foto al viaje */}
      <HigDrawer
        open={addOpen}
        onOpenChange={handleDrawerChange}
        title="Añadir foto al viaje"
        description="Sube una foto o vídeo vinculada a este viaje"
        footer={
          <button
            type="submit"
            form="trip-photo-upload-form"
            disabled={isUploading || !selectedFile}
            className="min-h-[50px] w-full rounded-[14px] bg-[var(--hig-accent)] px-4 text-[16px] font-semibold text-white transition active:scale-[0.985] disabled:opacity-50"
          >
            {isUploading ? uploadStage || "Subiendo…" : "Guardar en el álbum"}
          </button>
        }
      >
        <form
          id="trip-photo-upload-form"
          onSubmit={handleUploadSubmit}
          className="flex flex-col gap-4"
        >
          <input
            ref={fileInputRef}
            id="trip-photo-file"
            type="file"
            accept="image/*,video/*"
            onChange={handleFileChange}
            disabled={isUploading}
            className="sr-only"
          />

          <label
            htmlFor="trip-photo-file"
            className="flex cursor-pointer flex-col items-center justify-center gap-2 overflow-hidden rounded-[16px] border border-dashed border-[var(--hig-border)] bg-[var(--hig-fill-subtle)] p-4 text-center"
          >
            {previewUrl && selectedFile ? (
              <div className="flex w-full flex-col items-center gap-2">
                {selectedFile.type.startsWith("video/") ? (
                  <video
                    src={previewUrl}
                    controls
                    playsInline
                    muted
                    className="max-h-[200px] w-full rounded-[12px] bg-black object-contain"
                  />
                ) : (
                  <img
                    src={previewUrl}
                    alt="Vista previa"
                    className="max-h-[200px] w-full rounded-[12px] object-contain"
                  />
                )}
                <span className="text-[12px] text-[var(--hig-label-secondary)]">
                  {selectedFile.name} · {formatBytes(selectedFile.size)}
                </span>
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
                    Se optimiza a WebP y aparece en Recuerdos
                  </p>
                </div>
              </>
            )}
          </label>

          {isUploading && (
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between text-[12px] text-[var(--hig-label-secondary)]">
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

          {/* Fecha real de la foto */}
          <div className="flex flex-col gap-1.5">
            <label
              htmlFor="trip-photo-date"
              className="text-[13px] font-semibold text-[var(--hig-label-secondary)]"
            >
              Fecha de la foto
            </label>
            <input
              id="trip-photo-date"
              type="date"
              value={photoDate}
              onChange={(e) => setPhotoDate(e.target.value)}
              disabled={isUploading}
              className="tabular-nums min-h-[48px] w-full rounded-[12px] border border-[var(--hig-border)] bg-[var(--hig-fill-subtle)] px-3.5 text-base text-[var(--hig-label)]"
            />
          </div>

          {/* Ubicación opcional + chips rápidos */}
          <div className="flex flex-col gap-2">
            <label
              htmlFor="trip-photo-loc"
              className="text-[13px] font-semibold text-[var(--hig-label-secondary)]"
            >
              Ubicación (opcional)
            </label>
            {tripId === "rumania-2027" && (
              <div className="flex flex-wrap gap-1.5">
                {LOCATION_PRESETS_ROMANIA.map((city) => (
                  <button
                    key={city}
                    type="button"
                    onClick={() => setUbicacion(city)}
                    className={`min-h-[34px] rounded-full border px-3 text-[12px] font-semibold transition ${
                      ubicacion === city
                        ? "border-[var(--hig-accent)] bg-[var(--hig-accent-soft)] text-[var(--hig-accent)]"
                        : "border-[var(--hig-border)] bg-[var(--hig-fill-subtle)] text-[var(--hig-label)]"
                    }`}
                  >
                    {city}
                  </button>
                ))}
              </div>
            )}
            <input
              id="trip-photo-loc"
              type="text"
              value={ubicacion}
              onChange={(e) => setUbicacion(e.target.value)}
              disabled={isUploading}
              placeholder="Ej. Bucarest, Malu Spart, Madrid…"
              className="min-h-[48px] w-full rounded-[12px] border border-[var(--hig-border)] bg-[var(--hig-fill-subtle)] px-3.5 text-base text-[var(--hig-label)] placeholder:text-[var(--hig-label-tertiary)]"
            />
          </div>

          {/* Descripción */}
          <div className="flex flex-col gap-1.5">
            <label
              htmlFor="trip-photo-desc"
              className="text-[13px] font-semibold text-[var(--hig-label-secondary)]"
            >
              Descripción (opcional)
            </label>
            <textarea
              id="trip-photo-desc"
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              disabled={isUploading}
              placeholder="Un momento bonito de este día…"
              className="w-full resize-none rounded-[12px] border border-[var(--hig-border)] bg-[var(--hig-fill-subtle)] px-3.5 py-3 text-base text-[var(--hig-label)] placeholder:text-[var(--hig-label-tertiary)]"
            />
          </div>

          {/* Toggle Favorita (para Recap anual) */}
          <label className="flex min-h-[54px] cursor-pointer items-center justify-between gap-3 rounded-[14px] border border-[var(--hig-border)] bg-[var(--hig-fill-subtle)] px-3.5 py-2.5">
            <div className="flex min-w-0 items-center gap-2.5">
              <Star
                className={`h-5 w-5 shrink-0 ${
                  favorita
                    ? "fill-[#FFCC00] text-[#FFCC00]"
                    : "text-[var(--hig-label-tertiary)]"
                }`}
              />
              <div className="min-w-0">
                <p className="text-[15px] font-semibold text-[var(--hig-label)]">
                  Marcar como favorita
                </p>
                <p className="text-[12px] text-[var(--hig-label-secondary)]">
                  Destacada para vuestro Recap anual
                </p>
              </div>
            </div>
            <input
              type="checkbox"
              checked={favorita}
              onChange={(e) => setFavorita(e.target.checked)}
              className="sr-only"
            />
            <span
              aria-hidden="true"
              className={`relative inline-flex h-[31px] w-[51px] shrink-0 items-center rounded-full transition-colors ${
                favorita ? "bg-[var(--hig-green)]" : "bg-[var(--hig-fill-strong)]"
              }`}
            >
              <span
                className={`inline-block h-[27px] w-[27px] rounded-full bg-white shadow transition-transform ${
                  favorita ? "translate-x-[22px]" : "translate-x-[2px]"
                }`}
              />
            </span>
          </label>
        </form>
      </HigDrawer>

      {/* Confirmación de borrado */}
      <ConfirmDrawer
        open={Boolean(deletingItem)}
        onOpenChange={(open) => {
          if (!open) setDeletingItem(null);
        }}
        title="Eliminar foto"
        description="Se eliminará del álbum del viaje y de vuestros Recuerdos."
        confirmLabel="Eliminar foto"
        loading={deleteMutation.isPending}
        onConfirm={() => {
          if (deletingItem) deleteMutation.mutate(deletingItem);
        }}
      />
    </div>
  );
}

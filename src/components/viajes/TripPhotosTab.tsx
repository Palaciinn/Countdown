import { useMemo, useState } from "react";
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
} from "lucide-react";
import { toast } from "sonner";
import { supabase } from "../../lib/supabase";
import {
  MEDIA_GALERIA_BUCKET,
  MEDIA_GALERIA_TABLE,
} from "../../lib/mediaUpload";
import { ConfirmDrawer } from "../ConfirmDrawer";
import { PhotoUploadDrawer } from "../PhotoUploadDrawer";
import { formatMediaDate, type MediaItem } from "../nosotros/nosotrosTypes";

interface TripPhotosTabProps {
  tripId: string;
  addOpen: boolean;
  onAddOpenChange: (open: boolean) => void;
}

const LOCATION_PRESETS_ROMANIA = ["Bucarest", "Malu Spart", "Madrid"] as const;

async function fetchTripMedia(tripId: string): Promise<MediaItem[]> {
  const { data, error } = await supabase
    .from(MEDIA_GALERIA_TABLE)
    .select("*")
    .eq("trip_id", tripId)
    .order("created_at", { ascending: false });

  if (error) {
    console.error("[TripPhotosTab] Error cargando fotos del viaje:", error);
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

      {/* Drawer unificado: Subida múltiple con EXIF automático y compresión WebP */}
      <PhotoUploadDrawer
        open={addOpen}
        onOpenChange={onAddOpenChange}
        tripId={tripId}
        locationSuggestions={
          tripId === "rumania-2027" ? LOCATION_PRESETS_ROMANIA : undefined
        }
        title="Añadir fotos al viaje"
      />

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

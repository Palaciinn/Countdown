import exifr from "exifr";
import { supabase } from "./supabase";
import { compressImageToWebP } from "../components/nosotros/nosotrosTypes";

export const MEDIA_GALERIA_TABLE = "media_galeria" as const;
export const MEDIA_GALERIA_BUCKET = "galeria" as const;

export type PhotoDateSource = "exif" | "file" | "now";

export interface ExtractedPhotoDate {
  date: Date;
  source: PhotoDateSource;
}

export interface UploadPhotoInput {
  file: File;
  author: string;
  takenAt: Date;
  description?: string | null;
  allowEmptyDescription?: boolean;
  tripId?: string | null;
  ubicacion?: string | null;
  etiqueta?: string | null;
  favorita?: boolean;
}

function toValidPhotoDate(value: unknown): Date | null {
  if (!value) return null;

  let parsed: Date | null = null;
  if (value instanceof Date) {
    parsed = value;
  } else if (typeof value === "number" && Number.isFinite(value) && value > 0) {
    parsed = new Date(value);
  } else if (typeof value === "string") {
    const trimmed = value.trim();
    if (!trimmed) return null;
    // EXIF a veces viene como "YYYY:MM:DD HH:mm:ss"
    const normalized = trimmed.replace(/^(\d{4}):(\d{2}):(\d{2})/, "$1-$2-$3");
    parsed = new Date(normalized);
  }

  if (!parsed || Number.isNaN(parsed.getTime())) return null;
  const year = parsed.getFullYear();
  if (year < 1990 || year > 2100) return null;
  return parsed;
}

/**
 * Lee la fecha real de la foto directamente del `File` original ANTES de pasar por `<canvas>`.
 * Cadena de fallback:
 *  1. `exif.DateTimeOriginal || exif.CreateDate`
 *  2. `file.lastModified` (si es válida)
 *  3. Fecha actual (`new Date()`)
 */
export async function extractPhotoDate(file: File): Promise<ExtractedPhotoDate> {
  try {
    const exif = await exifr.parse(file, ["DateTimeOriginal", "CreateDate"]);
    const exifDate =
      toValidPhotoDate(exif?.DateTimeOriginal) ??
      toValidPhotoDate(exif?.CreateDate);
    if (exifDate) {
      return { date: exifDate, source: "exif" };
    }
  } catch {
    // Algunas capturas/PNG/WebP no contienen EXIF: continuamos con el fallback sin error
  }

  const fileDate = toValidPhotoDate(file.lastModified);
  if (fileDate) {
    return { date: fileDate, source: "file" };
  }

  return { date: new Date(), source: "now" };
}

/**
 * Formatea una fecha corta en español estilo Apple HIG (ej. `16 dic 2026`).
 */
export function formatShortPhotoDate(date: Date): string {
  if (!(date instanceof Date) || Number.isNaN(date.getTime())) return "";
  return date
    .toLocaleDateString("es-ES", {
      day: "numeric",
      month: "short",
      year: "numeric",
    })
    .replace(/\./g, "");
}

function toLocalDateFolder(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/**
 * Extrae el mensaje real de cualquier error de Supabase (PostgREST / Storage) o JS.
 */
export function extractSupabaseErrorMessage(err: unknown): string {
  if (!err) return "Error desconocido al subir la foto";
  if (typeof err === "string") return err;
  if (typeof err === "object") {
    const e = err as {
      message?: string;
      details?: string;
      hint?: string;
      error_description?: string;
      statusCode?: string | number;
    };
    const parts = [e.message || e.error_description, e.details, e.hint].filter(
      (p): p is string => Boolean(p && p.trim())
    );
    if (parts.length > 0) return parts.join(" · ");
  }
  return err instanceof Error ? err.message : "Error inesperado al subir la foto";
}

function isImageFile(file: File): boolean {
  if (file.type.startsWith("image/")) return true;
  return /\.(jpe?g|png|webp|gif|heic|heif|avif|bmp)$/i.test(file.name);
}

function isVideoFile(file: File): boolean {
  if (file.type.startsWith("video/")) return true;
  return /\.(mp4|mov|m4v|webm|ogg)$/i.test(file.name);
}

export interface UploadPhotoResult {
  filePath: string;
  publicUrl: string;
}

/**
 * Servicio unificado de subida a `galeria` (Storage) + `media_galeria` (DB),
 * compartido entre **Nosotros → Recuerdos**, **Viajes → Fotos** y **Día Especial**.
 */
export async function uploadPhotoToGaleria({
  file,
  author,
  takenAt,
  description,
  allowEmptyDescription = false,
  tripId,
  ubicacion,
  etiqueta,
  favorita = false,
}: UploadPhotoInput): Promise<UploadPhotoResult> {
  const isImage = isImageFile(file);
  const isVideo = !isImage && isVideoFile(file);

  if (!isImage && !isVideo) {
    throw new Error(`Formato no compatible: ${file.name}`);
  }

  let uploadPayload: Blob | File = file;
  let ext =
    file.name
      .split(".")
      .pop()
      ?.toLowerCase()
      .replace(/[^a-z0-9]/g, "") || (isVideo ? "mp4" : "jpg");
  let contentType = file.type || (isVideo ? "video/mp4" : "image/jpeg");
  const fileType: "image" | "video" = isVideo ? "video" : "image";

  if (isImage) {
    const compressed = await compressImageToWebP(file, {
      maxWidth: 1600,
      quality: 0.82,
    });
    uploadPayload = compressed.blob;
    ext = compressed.ext;
    contentType = compressed.mime;
  }

  const safeAuthor = author?.trim() || "Angel";
  const folderDate = toLocalDateFolder(takenAt);
  const filePath = `${safeAuthor}/${folderDate}/${Date.now()}-${Math.random()
    .toString(36)
    .slice(2)}.${ext}`;

  const { error: storageErr } = await supabase.storage
    .from(MEDIA_GALERIA_BUCKET)
    .upload(filePath, uploadPayload, { contentType });

  if (storageErr) {
    console.error("[mediaUpload] Error en Supabase Storage:", storageErr);
    throw new Error(extractSupabaseErrorMessage(storageErr));
  }

  const trimmedDesc = description?.trim() ?? "";
  const cleanDesc = trimmedDesc.length > 0 ? trimmedDesc : allowEmptyDescription ? "" : null;
  const cleanLoc = ubicacion?.trim() || null;
  const cleanTag = etiqueta?.trim() || null;

  const insertPayload: Record<string, unknown> = {
    file_path: filePath,
    file_type: fileType,
    description: cleanDesc,
    created_at: takenAt.toISOString(),
  };

  if (tripId) {
    insertPayload.trip_id = tripId;
  }
  if (cleanLoc) {
    insertPayload.ubicacion = cleanLoc;
  }
  if (cleanTag) {
    insertPayload.etiqueta = cleanTag;
  }
  if (favorita) {
    insertPayload.favorita = true;
  }

  const { error: dbErr } = await supabase
    .from(MEDIA_GALERIA_TABLE)
    .insert(insertPayload);

  if (dbErr) {
    console.error("[mediaUpload] Error insertando en media_galeria:", {
      error: dbErr,
      payload: insertPayload,
    });
    // Limpieza silenciosa del objeto subido para no dejar archivos huérfanos en Storage
    await supabase.storage
      .from(MEDIA_GALERIA_BUCKET)
      .remove([filePath])
      .catch(() => {});
    throw new Error(extractSupabaseErrorMessage(dbErr));
  }

  const { data: pub } = supabase.storage
    .from(MEDIA_GALERIA_BUCKET)
    .getPublicUrl(filePath);

  return {
    filePath,
    publicUrl: pub?.publicUrl || "",
  };
}

/**
 * Ejecuta un lote de tareas asíncronas con concurrencia máxima controlada (ej. 3 a la vez).
 */
export async function runWithConcurrency<T>(
  items: readonly T[],
  concurrency: number,
  worker: (item: T, index: number) => Promise<void>
): Promise<void> {
  const limit = Math.max(1, Math.min(concurrency, items.length));
  let cursor = 0;

  const runners = Array.from({ length: limit }, async () => {
    while (true) {
      const idx = cursor;
      cursor += 1;
      if (idx >= items.length) break;
      await worker(items[idx], idx);
    }
  });

  await Promise.all(runners);
}

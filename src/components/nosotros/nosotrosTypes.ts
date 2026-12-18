import {
  Cake,
  Calendar,
  Car,
  Compass,
  Film,
  Gift,
  Heart,
  Home,
  Music,
  Plane,
  Sparkles,
  Sun,
  Ticket,
  UtensilsCrossed,
  type LucideIcon,
} from "lucide-react";
import { FIXED_BIRTHDAYS, getNextAnnualDateMs } from "../../lib/constants";

// ============================================================================
// Recuerdos (`media_galeria` + bucket `galeria`)
// ============================================================================
export interface MediaItem {
  id: number | string;
  file_path: string;
  file_type: "image" | "video" | string;
  description: string | null;
  created_at: string | null;
  trip_id?: string | null;
  ubicacion?: string | null;
  favorita?: boolean | null;
  etiqueta?: string | null;
  publicUrl: string;
}

export interface CompressedImageResult {
  blob: Blob;
  ext: "webp" | "jpg";
  mime: string;
  width: number;
  height: number;
}

/**
 * Comprime una imagen en cliente usando `<canvas>` a WebP (calidad 0.82, maxWidth 1600px).
 * Si el navegador no soporta codificación WebP, hace fallback limpio a JPEG.
 */
export async function compressImageToWebP(
  file: File,
  { maxWidth = 1600, quality = 0.82 } = {}
): Promise<CompressedImageResult> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("No se pudo decodificar la imagen"));
      el.src = objectUrl;
    });

    const scale = img.naturalWidth > maxWidth ? maxWidth / img.naturalWidth : 1;
    const targetW = Math.max(1, Math.round(img.naturalWidth * scale));
    const targetH = Math.max(1, Math.round(img.naturalHeight * scale));

    const canvas = document.createElement("canvas");
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas 2D no disponible");

    ctx.drawImage(img, 0, 0, targetW, targetH);

    const webpBlob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((b) => resolve(b), "image/webp", quality)
    );

    if (webpBlob && webpBlob.type === "image/webp") {
      return {
        blob: webpBlob,
        ext: "webp",
        mime: "image/webp",
        width: targetW,
        height: targetH,
      };
    }

    const jpegBlob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((b) => resolve(b), "image/jpeg", 0.85)
    );
    if (jpegBlob) {
      return {
        blob: jpegBlob,
        ext: "jpg",
        mime: "image/jpeg",
        width: targetW,
        height: targetH,
      };
    }

    throw new Error("No se pudo comprimir la imagen");
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 KB";
  if (bytes < 1024 * 1024) {
    return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function formatMediaDate(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString("es-ES", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

// ============================================================================
// Wishlist (`wishlist_items`)
// ============================================================================
export type WishlistCategory =
  | "Restaurantes"
  | "Pelis y Series"
  | "Viajes"
  | "Regalos"
  | "Planes";

export interface WishlistItem {
  id: number | string;
  titulo: string;
  categoria: WishlistCategory | string;
  notas: string | null;
  enlace: string | null;
  completado: boolean;
  completado_en: string | null;
  creado_por: string | null;
  created_at: string | null;
}

export interface WishlistCategoryConfig {
  id: WishlistCategory;
  Icon: LucideIcon;
  tintClass: string;
}

export const WISHLIST_CATEGORIES: readonly WishlistCategoryConfig[] = [
  {
    id: "Restaurantes",
    Icon: UtensilsCrossed,
    tintClass: "bg-[#FF9500]/15 text-[#C93400] dark:text-[#FF9F0A]",
  },
  {
    id: "Pelis y Series",
    Icon: Film,
    tintClass: "bg-[#AF52DE]/15 text-[#8944AB] dark:text-[#BF5AF2]",
  },
  {
    id: "Viajes",
    Icon: Plane,
    tintClass: "bg-[#007AFF]/15 text-[#007AFF] dark:text-[#0A84FF]",
  },
  {
    id: "Regalos",
    Icon: Gift,
    tintClass: "bg-[#FF2D55]/15 text-[#D70015] dark:text-[#FF375F]",
  },
  {
    id: "Planes",
    Icon: Compass,
    tintClass: "bg-[#34C759]/15 text-[#248A3D] dark:text-[#30D158]",
  },
];

export function getWishlistCategoryConfig(cat: string): WishlistCategoryConfig {
  return (
    WISHLIST_CATEGORIES.find((c) => c.id === cat) ??
    WISHLIST_CATEGORIES[WISHLIST_CATEGORIES.length - 1]
  );
}

/**
 * Valida y normaliza un enlace externo (únicamente `http:` o `https:`).
 */
export function sanitizeHttpUrl(raw: string | null | undefined): string | null {
  const trimmed = String(raw || "").trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === "http:" || parsed.protocol === "https:") {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

// ============================================================================
// Fechas e Hitos (`eventos` + `FIXED_BIRTHDAYS`)
// ============================================================================
export type EventIconId =
  | "calendar"
  | "cake"
  | "plane"
  | "heart"
  | "music"
  | "utensils"
  | "gift"
  | "home"
  | "car"
  | "ticket"
  | "sun"
  | "sparkles";

export interface EventIconConfig {
  id: EventIconId;
  label: string;
  Icon: LucideIcon;
  tintClass: string;
}

export const EVENT_ICONS: readonly EventIconConfig[] = [
  {
    id: "calendar",
    label: "Evento",
    Icon: Calendar,
    tintClass: "bg-[#007AFF]/15 text-[#007AFF] dark:text-[#0A84FF]",
  },
  {
    id: "cake",
    label: "Cumpleaños",
    Icon: Cake,
    tintClass: "bg-[#FF2D55]/15 text-[#D70015] dark:text-[#FF375F]",
  },
  {
    id: "plane",
    label: "Viaje",
    Icon: Plane,
    tintClass: "bg-[#5AC8FA]/20 text-[#0071A4] dark:text-[#64D2FF]",
  },
  {
    id: "heart",
    label: "Aniversario",
    Icon: Heart,
    tintClass: "bg-[#FF2D55]/15 text-[#FF2D55] dark:text-[#FF375F]",
  },
  {
    id: "music",
    label: "Concierto",
    Icon: Music,
    tintClass: "bg-[#AF52DE]/15 text-[#8944AB] dark:text-[#BF5AF2]",
  },
  {
    id: "utensils",
    label: "Cena / Plan",
    Icon: UtensilsCrossed,
    tintClass: "bg-[#FF9500]/15 text-[#C93400] dark:text-[#FF9F0A]",
  },
  {
    id: "gift",
    label: "Regalo",
    Icon: Gift,
    tintClass: "bg-[#FF3B30]/15 text-[#D70015] dark:text-[#FF453A]",
  },
  {
    id: "home",
    label: "Hogar",
    Icon: Home,
    tintClass: "bg-[#34C759]/15 text-[#248A3D] dark:text-[#30D158]",
  },
  {
    id: "car",
    label: "Escapada",
    Icon: Car,
    tintClass: "bg-[#30B0C7]/18 text-[#0071A4] dark:text-[#40CBE0]",
  },
  {
    id: "ticket",
    label: "Cine / Entradas",
    Icon: Ticket,
    tintClass: "bg-[#5856D6]/15 text-[#5856D6] dark:text-[#7D7AFF]",
  },
  {
    id: "sun",
    label: "Vacaciones",
    Icon: Sun,
    tintClass: "bg-[#FFCC00]/22 text-[#B25000] dark:text-[#FFD60A]",
  },
  {
    id: "sparkles",
    label: "Especial",
    Icon: Sparkles,
    tintClass: "bg-[#AF52DE]/15 text-[#8944AB] dark:text-[#BF5AF2]",
  },
];

export function getEventIconConfig(
  icono?: string | null,
  fallback: EventIconId = "calendar"
): EventIconConfig {
  const key = String(icono || "").toLowerCase();
  return (
    EVENT_ICONS.find((c) => c.id === key) ??
    EVENT_ICONS.find((c) => c.id === fallback) ??
    EVENT_ICONS[0]
  );
}

export interface EventoRow {
  id: number | string;
  titulo: string;
  fecha: string | number;
  fijo: boolean;
  icono?: string | null;
}

export interface ResolvedEvento {
  id: number | string;
  titulo: string;
  fechaMs: number;
  fijo: boolean;
  icono: EventIconId;
  isSystemBirthday: boolean;
}

export function resolveEventosList(
  dbRows: EventoRow[],
  nowMs = Date.now()
): ResolvedEvento[] {
  const nowDate = new Date(nowMs);
  const result: ResolvedEvento[] = FIXED_BIRTHDAYS.map((b) => ({
    id: b.id,
    titulo: b.titulo,
    fechaMs: getNextAnnualDateMs(b.month, b.day, nowDate),
    fijo: true,
    icono: "cake",
    isSystemBirthday: true,
  }));

  for (const row of dbRows) {
    let ms = Number(row.fecha);
    if (!Number.isFinite(ms)) continue;
    if (row.fijo && ms <= nowMs) {
      const orig = new Date(ms);
      ms = getNextAnnualDateMs(orig.getMonth(), orig.getDate(), nowDate);
    }
    const resolvedIcon = getEventIconConfig(row.icono, "calendar").id;
    result.push({
      id: row.id,
      titulo: row.titulo,
      fechaMs: ms,
      fijo: Boolean(row.fijo),
      icono: resolvedIcon,
      isSystemBirthday: false,
    });
  }

  // Futuros primero ordenados del más próximo al más lejano; pasados al final del más reciente al más antiguo
  result.sort((a, b) => {
    const aFuture = a.fechaMs >= nowMs;
    const bFuture = b.fechaMs >= nowMs;
    if (aFuture !== bFuture) return aFuture ? -1 : 1;
    return aFuture ? a.fechaMs - b.fechaMs : b.fechaMs - a.fechaMs;
  });

  return result;
}

export function splitCountdownDuration(diffMs: number) {
  const abs = Math.max(0, Math.abs(diffMs));
  return {
    days: Math.floor(abs / 86_400_000),
    hours: Math.floor((abs % 86_400_000) / 3_600_000),
    minutes: Math.floor((abs % 3_600_000) / 60_000),
    seconds: Math.floor((abs % 60_000) / 1_000),
  };
}

export function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

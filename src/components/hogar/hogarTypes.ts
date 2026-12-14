import {
  Car,
  Film,
  Home,
  Pill,
  Receipt,
  ShoppingCart,
  UtensilsCrossed,
  Zap,
  type LucideIcon,
} from "lucide-react";
import { supabase, type PlayerDbName } from "../../lib/supabase";

// ============================================================================
// Tipos de BD (esquema Supabase intacto)
// ============================================================================
export interface CompraItem {
  id: number | string;
  nombre: string;
  categoria: string;
  comprado: boolean;
  es_frecuente: boolean;
  anadido_por: string | null;
  created_at?: string | null;
}

export interface TareaHogar {
  id: number | string;
  titulo: string;
  icono: string | null;
  frecuencia_dias: number;
  ultima_vez: string | null;
  ultimo_autor: string | null;
  created_at?: string | null;
}

export interface RecadoItem {
  id: number;
  nombre: string;
  texto: string;
  completado: boolean;
}

export type MenuTipo = "comida" | "cena";

export interface MenuSlotRow {
  dia_semana: number; // 1..7
  tipo: MenuTipo;
  plato: string | null;
  ingredientes: string | string[] | null;
  updated_at?: string | null;
}

export interface RecetaRow {
  id: number | string;
  nombre: string;
  ingredientes: string | string[] | null;
  created_at?: string | null;
}

export type TipoReparto = "mitad" | "todo_otro";

export interface GastoRow {
  id: number | string;
  concepto: string;
  importe: number;
  categoria: string;
  pagado_por: PlayerDbName | string;
  tipo_reparto: TipoReparto | string;
  es_fijo: boolean;
  fecha: string; // YYYY-MM-DD
  created_at?: string | null;
}

// ============================================================================
// Constantes Compra
// ============================================================================
export const HIDDEN_FRECUENTES_KEY = "homeos:hidden_bought_frecuentes";

export const COMPRA_CATEGORIES = [
  { id: "Fruta y Verdura", emoji: "🥬" },
  { id: "Lácteos y Huevos", emoji: "🥛" },
  { id: "Carne y Pescado", emoji: "🥩" },
  { id: "Despensa", emoji: "🥫" },
  { id: "Limpieza", emoji: "🧽" },
  { id: "Otros", emoji: "📦" },
] as const;

export type CompraCategoryId = (typeof COMPRA_CATEGORIES)[number]["id"];

export function inferCompraCategory(name: string): CompraCategoryId {
  const s = name.toLowerCase();
  if (
    /tomate|cebolla|ajo|lechuga|patata|pimiento|zanahoria|aguacate|manzana|plátano|platano|naranja|limón|limon|calabac|espinaca|brócoli|brocoli|fruta|verdura|pepino|champi|fresa|uva|pera|melón|sandía/.test(
      s
    )
  ) {
    return "Fruta y Verdura";
  }
  if (/leche|huevo|yogur|queso|mantequilla|nata|kéfir|kefir|batido/.test(s)) {
    return "Lácteos y Huevos";
  }
  if (
    /pollo|carne|ternera|cerdo|lomo|jamón|jamon|pechuga|pavo|salmón|salmon|atún|atun|merluza|pescado|gamba|langostino|chorizo|bacon|hamburguesa/.test(
      s
    )
  ) {
    return "Carne y Pescado";
  }
  if (
    /lejía|lejia|detergente|suavizante|lavavajillas|estropajo|papel|servilleta|bolsa|jabón|jabon|champú|champu|gel|pasta de dientes|limpia|fregasuelos|ambientador/.test(
      s
    )
  ) {
    return "Limpieza";
  }
  if (
    /arroz|pasta|macarron|espagueti|aceite|sal|azúcar|azucar|harina|pan|café|cafe|galleta|cereal|lenteja|garbanzo|alubia|conserva|salsa|tomate frito|chocolate|miel|vino|cerveza|agua|refresco/.test(
      s
    )
  ) {
    return "Despensa";
  }
  return "Otros";
}

export function loadHiddenFrecuentes(): Set<string> {
  try {
    const raw = localStorage.getItem(HIDDEN_FRECUENTES_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    return new Set(Array.isArray(parsed) ? parsed.map(String) : []);
  } catch {
    return new Set();
  }
}

export function saveHiddenFrecuentes(set: Set<string>) {
  try {
    localStorage.setItem(HIDDEN_FRECUENTES_KEY, JSON.stringify([...set]));
  } catch {}
}

// ============================================================================
// Constantes Tareas / Rutinas
// ============================================================================
export const RUTINA_ICONS = [
  "🧹",
  "🧺",
  "🍽️",
  "🚿",
  "🛏️",
  "🪴",
  "♻️",
  "🧽",
  "🐾",
  "✨",
] as const;

export interface RoutineStatusInfo {
  level: "due" | "soon" | "ok";
  priority: number; // menor = más urgente
  ratio: number; // mayor = más vencido
  badgeText: string;
  subtitleText: string;
}

export function getRoutineStatus(rutina: TareaHogar): RoutineStatusInfo {
  const freq = Math.max(1, Number(rutina.frecuencia_dias) || 7);

  if (!rutina.ultima_vez) {
    return {
      level: "due",
      priority: 0,
      ratio: 999,
      badgeText: "Pendiente",
      subtitleText: `Sin hacer aún · Cada ${freq} ${freq === 1 ? "día" : "días"}`,
    };
  }

  const ts = new Date(rutina.ultima_vez).getTime();
  const daysSince = Number.isFinite(ts)
    ? Math.max(0, Math.floor((Date.now() - ts) / 86_400_000))
    : freq;

  const whenText =
    daysSince === 0
      ? "Hoy"
      : daysSince === 1
      ? "Ayer"
      : `Hace ${daysSince} días`;
  const authorText = rutina.ultimo_autor ? ` · ${rutina.ultimo_autor}` : "";
  const ratio = daysSince / freq;

  if (daysSince >= freq) {
    return {
      level: "due",
      priority: 0,
      ratio,
      badgeText: daysSince > freq ? "Atrasada" : "Toca hoy",
      subtitleText: `${whenText}${authorText}`,
    };
  }

  const daysLeft = freq - daysSince;
  if (daysLeft <= 1 || ratio >= 0.75) {
    return {
      level: "soon",
      priority: 1,
      ratio,
      badgeText: daysLeft === 1 ? "Mañana" : "Pronto",
      subtitleText: `${whenText}${authorText}`,
    };
  }

  return {
    level: "ok",
    priority: 2,
    ratio,
    badgeText: "Al día",
    subtitleText: `${whenText}${authorText}`,
  };
}

// ============================================================================
// Constantes y persistencia Menú Semanal / Recetas
// ============================================================================
export const WEEK_DAYS = [
  { num: 1, name: "Lunes", short: "Lun" },
  { num: 2, name: "Martes", short: "Mar" },
  { num: 3, name: "Miércoles", short: "Mié" },
  { num: 4, name: "Jueves", short: "Jue" },
  { num: 5, name: "Viernes", short: "Vie" },
  { num: 6, name: "Sábado", short: "Sáb" },
  { num: 7, name: "Domingo", short: "Dom" },
] as const;

export function normalizeIngredientsToText(raw: string | string[] | null | undefined): string {
  if (Array.isArray(raw)) {
    return raw
      .map((x) => String(x || "").trim())
      .filter(Boolean)
      .join(", ");
  }
  return String(raw || "").trim();
}

export function parseIngredientsList(text: string): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const part of text.split(/[\n,;]+/)) {
    const clean = part.trim();
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      result.push(clean);
    }
  }
  return result;
}

/**
 * Guarda/actualiza un slot de `menu_semanal` tolerando tanto columna `text`
 * como `text[]` en `ingredientes`, y con fallback si no existe unique constraint.
 */
export async function persistMenuSlot(params: {
  dia_semana: number;
  tipo: MenuTipo;
  plato: string;
  ingredientesText: string;
}) {
  const updated_at = new Date().toISOString();

  const tryPersist = async (ingValue: string | string[]) => {
    const payload = {
      dia_semana: params.dia_semana,
      tipo: params.tipo,
      plato: params.plato,
      ingredientes: ingValue,
      updated_at,
    };

    const { error: upsertErr } = await supabase
      .from("menu_semanal")
      .upsert(payload, { onConflict: "dia_semana,tipo" });

    if (!upsertErr) return { error: null };

    // Si es error de tipo array, propagar para reintentar con array
    if (/malformed array|array/i.test(String(upsertErr.message || ""))) {
      return { error: upsertErr };
    }

    const { data: existing } = await supabase
      .from("menu_semanal")
      .select("dia_semana,tipo")
      .eq("dia_semana", params.dia_semana)
      .eq("tipo", params.tipo)
      .maybeSingle();

    if (existing) {
      const { error: updErr } = await supabase
        .from("menu_semanal")
        .update({ plato: params.plato, ingredientes: ingValue, updated_at })
        .eq("dia_semana", params.dia_semana)
        .eq("tipo", params.tipo);
      return { error: updErr };
    }

    const { error: insErr } = await supabase.from("menu_semanal").insert([payload]);
    return { error: insErr };
  };

  let res = await tryPersist(params.ingredientesText);
  if (res.error && /malformed array|array/i.test(String(res.error.message || ""))) {
    res = await tryPersist(parseIngredientsList(params.ingredientesText));
  }
  if (res.error) throw res.error;
}

export async function persistReceta(nombre: string, ingredientesText: string) {
  let res = await supabase
    .from("recetas")
    .insert([{ nombre, ingredientes: ingredientesText }])
    .select()
    .single();

  if (res.error && /malformed array|array/i.test(String(res.error.message || ""))) {
    res = await supabase
      .from("recetas")
      .insert([{ nombre, ingredientes: parseIngredientsList(ingredientesText) }])
      .select()
      .single();
  }

  if (res.error) throw res.error;
  return res.data as RecetaRow;
}

// ============================================================================
// Constantes y helpers Gastos
// ============================================================================
export interface GastoCategoryConfig {
  id: string;
  Icon: LucideIcon;
  tintClass: string;
}

export const GASTO_CATEGORIES: readonly GastoCategoryConfig[] = [
  {
    id: "Supermercado",
    Icon: ShoppingCart,
    tintClass: "bg-[#34C759]/15 text-[#248A3D] dark:text-[#30D158]",
  },
  {
    id: "Hogar",
    Icon: Home,
    tintClass: "bg-[#007AFF]/15 text-[#007AFF] dark:text-[#0A84FF]",
  },
  {
    id: "Facturas",
    Icon: Zap,
    tintClass: "bg-[#FF9500]/15 text-[#C93400] dark:text-[#FF9F0A]",
  },
  {
    id: "Restaurantes",
    Icon: UtensilsCrossed,
    tintClass: "bg-[#FF2D55]/15 text-[#D70015] dark:text-[#FF375F]",
  },
  {
    id: "Ocio",
    Icon: Film,
    tintClass: "bg-[#AF52DE]/15 text-[#8944AB] dark:text-[#BF5AF2]",
  },
  {
    id: "Transporte",
    Icon: Car,
    tintClass: "bg-[#5AC8FA]/20 text-[#0071A4] dark:text-[#64D2FF]",
  },
  {
    id: "Salud",
    Icon: Pill,
    tintClass: "bg-[#FF3B30]/15 text-[#D70015] dark:text-[#FF453A]",
  },
  {
    id: "Otros",
    Icon: Receipt,
    tintClass: "bg-[var(--hig-fill)] text-[var(--hig-label-secondary)]",
  },
];

export function getGastoCategoryConfig(cat: string): GastoCategoryConfig {
  return (
    GASTO_CATEGORIES.find((c) => c.id === cat) ??
    GASTO_CATEGORIES[GASTO_CATEGORIES.length - 1]
  );
}

const EUR_FMT = new Intl.NumberFormat("es-ES", {
  style: "currency",
  currency: "EUR",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export function formatCents(cents: number): string {
  return EUR_FMT.format(cents / 100);
}

export function toIsoDateInput(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function getMonthBounds(year: number, monthIndex: number) {
  const startDate = new Date(year, monthIndex, 1);
  const endDate = new Date(year, monthIndex + 1, 0);
  const rawLabel = startDate.toLocaleDateString("es-ES", {
    month: "long",
    year: "numeric",
  });
  return {
    startIso: toIsoDateInput(startDate),
    endIso: toIsoDateInput(endDate),
    label: rawLabel.charAt(0).toUpperCase() + rawLabel.slice(1),
  };
}

export function formatShortDate(isoDate: string): string {
  if (!isoDate) return "";
  const [y, m, d] = isoDate.split("-").map(Number);
  if (!y || !m || !d) return isoDate;
  return new Date(y, m - 1, d).toLocaleDateString("es-ES", {
    day: "numeric",
    month: "short",
  });
}

export const APP_VERSION = "Acasă OS v2.0";

export const FORMSPREE_URL = "https://formspree.io/f/myzpjrkv";

export const WHATSAPP_FORGOT_PASSWORD_URL =
  "https://wa.me/34633021598?text=Hola%20Mor,%20he%20olvidado%20mi%20contrase%C3%B1a...%20";

export const TOTAL_MOOD_VIDEOS = 15;

export interface CoupleMilestone {
  key: "together" | "living";
  title: string;
  badge: string;
  dateLabel: string;
  timestamp: number;
}

export const MILESTONES: Record<"together" | "living", CoupleMilestone> = {
  together: {
    key: "together",
    title: "Tiempo juntos",
    badge: "Juntos",
    dateLabel: "Desde el 20 dic 2025",
    timestamp: new Date("2025-12-20T00:00:00").getTime(),
  },
  living: {
    key: "living",
    title: "Viviendo juntos",
    badge: "En casa",
    dateLabel: "Desde el 20 jun 2026",
    timestamp: new Date("2026-06-20T00:00:00").getTime(),
  },
};

export interface FixedBirthday {
  id: string;
  titulo: string;
  month: number; // 0-indexed (0 = enero)
  day: number;
  fijo: true;
  emoji: string;
}

export const FIXED_BIRTHDAYS: FixedBirthday[] = [
  { id: "bday-angel", titulo: "Cumpleaños mor", month: 6, day: 10, fijo: true, emoji: "🎂" },
  { id: "bday-lily", titulo: "Cumpleaños cosa", month: 4, day: 4, fijo: true, emoji: "🎂" },
];

export function getNextAnnualDateMs(monthIndex: number, day: number, now = new Date()): number {
  const year = now.getFullYear();
  let candidate = new Date(year, monthIndex, day, 0, 0, 0, 0);
  if (candidate.getTime() <= now.getTime()) {
    candidate = new Date(year + 1, monthIndex, day, 0, 0, 0, 0);
  }
  return candidate.getTime();
}

export const MOOD_PRESETS = [
  { emoji: "🏠", label: "En casa" },
  { emoji: "💼", label: "Trabajando" },
  { emoji: "❤️", label: "Pensando en ti" },
  { emoji: "🛒", label: "De recados" },
  { emoji: "🚗", label: "En camino" },
  { emoji: "🍽️", label: "Cocinando" },
  { emoji: "😴", label: "Descansando" },
  { emoji: "✨", label: "De buen humor" },
] as const;

export const COUPLE_PHRASES: readonly string[] = [
  "¿Lista para el abrazo más largo del mundo? Yo sí.",
  "No saques la lengua... Te estoy viendo.",
  "Creo que es una buena hora para que me des un beso.",
  "¡Mare que cosa!",
  "Te mataré. (A besos)",
  "Amego, ¿tiene un segarro?",
  "¿Por qué no jugamos un rato a algo?",
  "¿Se te ocurre alguna función nueva? Mándamela en el feedback.",
  "Yo no ronco, respiro fuerte.",
  "Ojalá Marta y Lobato se casen.",
  "Elías, no me olvido de ti...",
  "Deja de absorberme...",
  "En una pelea entre Paco y Maya, ¿quién ganaría?",
  "Debería estar besándote… y no programando.",
  "Ayer soñé con el amor de mi vida... Un GT3.",
];

export function getLocalDateKey(date = new Date()): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(
    date.getDate()
  ).padStart(2, "0")}`;
}

export function getTodayIsoDay(date = new Date()): number {
  return ((date.getDay() + 6) % 7) + 1; // 1 = Lunes .. 7 = Domingo
}

export function getTimeGreeting(date = new Date()): string {
  const h = date.getHours();
  if (h >= 7 && h < 14) return "Buenos días princesa ☀️";
  if (h >= 14 && h < 20) return "Buenas tardes cosa 🌇";
  return "Buenas noches cariño 🌙";
}

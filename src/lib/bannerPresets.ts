import {
  Bell,
  Cake,
  Gift,
  Heart,
  Music,
  PartyPopper,
  Plane,
  Snowflake,
  Sparkles,
  Star,
  Sun,
  TreePine,
  type LucideIcon,
} from "lucide-react";

// ============================================================================
// 12 iconos curados para el Banner Sorpresa
// ============================================================================
export type BannerIconId =
  | "tree-pine"
  | "snowflake"
  | "gift"
  | "heart"
  | "sparkles"
  | "party-popper"
  | "cake"
  | "plane"
  | "star"
  | "sun"
  | "music"
  | "bell";

export interface BannerIconConfig {
  id: BannerIconId;
  label: string;
  Icon: LucideIcon;
}

export const BANNER_ICONS: readonly BannerIconConfig[] = [
  { id: "tree-pine", label: "Navidad", Icon: TreePine },
  { id: "snowflake", label: "Nieve", Icon: Snowflake },
  { id: "gift", label: "Regalo", Icon: Gift },
  { id: "heart", label: "Corazón", Icon: Heart },
  { id: "sparkles", label: "Especial", Icon: Sparkles },
  { id: "party-popper", label: "Fiesta", Icon: PartyPopper },
  { id: "cake", label: "Cumple", Icon: Cake },
  { id: "plane", label: "Viaje", Icon: Plane },
  { id: "star", label: "Estrella", Icon: Star },
  { id: "sun", label: "Sol", Icon: Sun },
  { id: "music", label: "Música", Icon: Music },
  { id: "bell", label: "Aviso", Icon: Bell },
];

export function normalizeBannerIcon(raw: unknown): BannerIconId {
  const key = String(raw || "").toLowerCase();
  const found = BANNER_ICONS.find((i) => i.id === key);
  return found ? found.id : "gift";
}

export function getBannerIconConfig(raw?: string | null): BannerIconConfig {
  const id = normalizeBannerIcon(raw);
  return BANNER_ICONS.find((i) => i.id === id) ?? BANNER_ICONS[2];
}

// ============================================================================
// 10 degradados Apple HIG + opción `auto`
// ============================================================================
export type BannerGradientId =
  | "auto"
  | "christmas"
  | "romantic"
  | "sunset"
  | "ocean"
  | "aurora"
  | "lavender"
  | "gold"
  | "berry"
  | "mint"
  | "midnight";

export interface BannerGradientConfig {
  id: BannerGradientId;
  label: string;
  preview: string;
  lightBg: string;
  darkBg: string;
  lightBorder: string;
  darkBorder: string;
  iconClass: string;
}

export const BANNER_GRADIENTS: readonly BannerGradientConfig[] = [
  {
    id: "auto",
    label: "Según tema",
    preview: "linear-gradient(135deg, #007AFF, #FF2D55)",
    lightBg:
      "linear-gradient(135deg, var(--hig-accent-soft), var(--hig-pink-soft))",
    darkBg:
      "linear-gradient(135deg, var(--hig-accent-soft), var(--hig-pink-soft))",
    lightBorder: "var(--hig-accent-soft)",
    darkBorder: "var(--hig-accent-soft)",
    iconClass: "text-[var(--hig-accent)]",
  },
  {
    id: "christmas",
    label: "Navidad",
    preview: "linear-gradient(135deg, #C81E2B, #D4AF37)",
    lightBg:
      "linear-gradient(135deg, rgba(200, 30, 43, 0.14), rgba(212, 175, 55, 0.22))",
    darkBg:
      "linear-gradient(135deg, rgba(255, 69, 58, 0.24), rgba(212, 175, 55, 0.22))",
    lightBorder: "rgba(200, 30, 43, 0.22)",
    darkBorder: "rgba(229, 193, 88, 0.30)",
    iconClass: "text-[#C81E2B] dark:text-[#FF5E57]",
  },
  {
    id: "romantic",
    label: "San Valentín",
    preview: "linear-gradient(135deg, #FF6B9D, #E11D48)",
    lightBg:
      "linear-gradient(135deg, rgba(255, 133, 161, 0.22), rgba(225, 29, 72, 0.14))",
    darkBg:
      "linear-gradient(135deg, rgba(255, 55, 95, 0.26), rgba(190, 24, 93, 0.24))",
    lightBorder: "rgba(225, 29, 72, 0.22)",
    darkBorder: "rgba(255, 100, 130, 0.30)",
    iconClass: "text-[#E11D48] dark:text-[#FF5E8A]",
  },
  {
    id: "sunset",
    label: "Atardecer",
    preview: "linear-gradient(135deg, #FF9A6C, #FF4D6D)",
    lightBg:
      "linear-gradient(135deg, rgba(255, 154, 108, 0.24), rgba(255, 77, 109, 0.15))",
    darkBg:
      "linear-gradient(135deg, rgba(255, 149, 0, 0.24), rgba(255, 59, 92, 0.24))",
    lightBorder: "rgba(255, 115, 75, 0.24)",
    darkBorder: "rgba(255, 159, 10, 0.30)",
    iconClass: "text-[#D94E28] dark:text-[#FF9F5A]",
  },
  {
    id: "ocean",
    label: "Océano",
    preview: "linear-gradient(135deg, #38BDF8, #4F46E5)",
    lightBg:
      "linear-gradient(135deg, rgba(56, 189, 248, 0.20), rgba(79, 70, 229, 0.14))",
    darkBg:
      "linear-gradient(135deg, rgba(56, 189, 248, 0.22), rgba(99, 102, 241, 0.26))",
    lightBorder: "rgba(14, 165, 233, 0.24)",
    darkBorder: "rgba(100, 210, 255, 0.28)",
    iconClass: "text-[#0284C7] dark:text-[#64D2FF]",
  },
  {
    id: "aurora",
    label: "Aurora",
    preview: "linear-gradient(135deg, #10B981, #06B6D4)",
    lightBg:
      "linear-gradient(135deg, rgba(16, 185, 129, 0.18), rgba(6, 182, 212, 0.18))",
    darkBg:
      "linear-gradient(135deg, rgba(48, 209, 88, 0.22), rgba(64, 200, 224, 0.22))",
    lightBorder: "rgba(16, 185, 129, 0.24)",
    darkBorder: "rgba(48, 209, 88, 0.28)",
    iconClass: "text-[#059669] dark:text-[#30D158]",
  },
  {
    id: "lavender",
    label: "Lavanda",
    preview: "linear-gradient(135deg, #C084FC, #818CF8)",
    lightBg:
      "linear-gradient(135deg, rgba(192, 132, 252, 0.22), rgba(129, 140, 248, 0.18))",
    darkBg:
      "linear-gradient(135deg, rgba(191, 90, 242, 0.24), rgba(125, 122, 255, 0.24))",
    lightBorder: "rgba(168, 85, 247, 0.24)",
    darkBorder: "rgba(191, 90, 242, 0.30)",
    iconClass: "text-[#7C3AED] dark:text-[#BF5AF2]",
  },
  {
    id: "gold",
    label: "Celebración",
    preview: "linear-gradient(135deg, #FDE68A, #D97706)",
    lightBg:
      "linear-gradient(135deg, rgba(253, 230, 138, 0.36), rgba(217, 119, 6, 0.16))",
    darkBg:
      "linear-gradient(135deg, rgba(255, 214, 10, 0.22), rgba(217, 119, 6, 0.24))",
    lightBorder: "rgba(217, 119, 6, 0.26)",
    darkBorder: "rgba(255, 214, 10, 0.30)",
    iconClass: "text-[#B45309] dark:text-[#FFD60A]",
  },
  {
    id: "berry",
    label: "Frutos rojos",
    preview: "linear-gradient(135deg, #EC4899, #7E22CE)",
    lightBg:
      "linear-gradient(135deg, rgba(236, 72, 153, 0.18), rgba(126, 34, 206, 0.15))",
    darkBg:
      "linear-gradient(135deg, rgba(236, 72, 153, 0.26), rgba(147, 51, 234, 0.26))",
    lightBorder: "rgba(219, 39, 119, 0.24)",
    darkBorder: "rgba(244, 114, 182, 0.30)",
    iconClass: "text-[#BE185D] dark:text-[#F472B6]",
  },
  {
    id: "mint",
    label: "Menta",
    preview: "linear-gradient(135deg, #34D399, #60A5FA)",
    lightBg:
      "linear-gradient(135deg, rgba(52, 211, 153, 0.20), rgba(96, 165, 250, 0.18))",
    darkBg:
      "linear-gradient(135deg, rgba(52, 211, 153, 0.22), rgba(96, 165, 250, 0.24))",
    lightBorder: "rgba(16, 185, 129, 0.24)",
    darkBorder: "rgba(110, 231, 183, 0.28)",
    iconClass: "text-[#047857] dark:text-[#5EEAD4]",
  },
  {
    id: "midnight",
    label: "Noche",
    preview: "linear-gradient(135deg, #475569, #312E81)",
    lightBg:
      "linear-gradient(135deg, rgba(71, 85, 105, 0.14), rgba(49, 46, 129, 0.16))",
    darkBg:
      "linear-gradient(135deg, rgba(71, 85, 105, 0.34), rgba(67, 56, 202, 0.32))",
    lightBorder: "rgba(71, 85, 105, 0.24)",
    darkBorder: "rgba(129, 140, 248, 0.32)",
    iconClass: "text-[#3730A3] dark:text-[#A5B4FC]",
  },
];

export function normalizeBannerGradient(raw: unknown): BannerGradientId {
  const key = String(raw || "").toLowerCase();
  const found = BANNER_GRADIENTS.find((g) => g.id === key);
  return found ? found.id : "auto";
}

export function resolveBannerVisual(
  gradientRaw: string | null | undefined,
  seasonTheme: "default" | "christmas" | "romantic",
  colorMode: "light" | "dark"
): { backgroundImage: string; borderColor: string; iconClass: string } {
  const requested = normalizeBannerGradient(gradientRaw);

  let effectiveId: BannerGradientId = requested;
  if (requested === "auto") {
    if (seasonTheme === "christmas") effectiveId = "christmas";
    else if (seasonTheme === "romantic") effectiveId = "romantic";
    else effectiveId = "auto";
  }

  const preset =
    BANNER_GRADIENTS.find((g) => g.id === effectiveId) ?? BANNER_GRADIENTS[0];

  return {
    backgroundImage: colorMode === "dark" ? preset.darkBg : preset.lightBg,
    borderColor: colorMode === "dark" ? preset.darkBorder : preset.lightBorder,
    iconClass: preset.iconClass,
  };
}

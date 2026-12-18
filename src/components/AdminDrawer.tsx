import { useEffect, useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import {
  Archive,
  ArchiveRestore,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  ExternalLink,
  Heart,
  Palette,
  Plane,
  RefreshCw,
  RotateCcw,
  SlidersHorizontal,
  Snowflake,
  Sparkles,
  Unlock,
  Wifi,
  WifiOff,
} from "lucide-react";
import { toast } from "sonner";
import { APP_VERSION } from "../lib/constants";
import { useTheme } from "../context/ThemeContext";
import {
  BANNER_GRADIENTS,
  BANNER_ICONS,
  getBannerIconConfig,
  resolveBannerVisual,
  type BannerGradientId,
  type BannerIconId,
} from "../lib/bannerPresets";
import {
  useAppSettings,
  type SeasonTheme,
} from "../hooks/useAppSettings";
import {
  useAnniversary,
  useAnniversaryUnlocked,
} from "../hooks/useAnniversary";
import { useTripPasses } from "../hooks/useTripPasses";
import { HigDrawer } from "./HigDrawer";
import { ConfirmDrawer } from "./ConfirmDrawer";
import { AdminTripSection } from "./AdminTripSection";

interface AdminDrawerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

type AdminView = "root" | "hoy" | "evento" | "viaje";

const VIEW_TITLES: Record<AdminView, string> = {
  root: "Panel de Admin",
  hoy: "Apariencia y Hoy",
  evento: "Día Especial",
  viaje: "Viaje a Rumanía",
};

const SEASON_OPTIONS: ReadonlyArray<{
  id: SeasonTheme;
  label: string;
  shortLabel: string;
  subtitle: string;
  swatches: [string, string];
  Icon: typeof Sparkles;
}> = [
  {
    id: "default",
    label: "Estándar",
    shortLabel: "Normal",
    subtitle: "Azul Apple HIG clásico",
    swatches: ["#007AFF", "#FF2D55"],
    Icon: Sparkles,
  },
  {
    id: "christmas",
    label: "Navidad",
    shortLabel: "Navidad",
    subtitle: "Rojo festivo, dorado y nieve",
    swatches: ["#C81E2B", "#D4AF37"],
    Icon: Snowflake,
  },
  {
    id: "romantic",
    label: "Aniversario / San Valentín",
    shortLabel: "Aniversario",
    subtitle: "Frambuesa cálido y destellos",
    swatches: ["#E11D48", "#FF85A1"],
    Icon: Heart,
  },
];

export function AdminDrawer({ open, onOpenChange }: AdminDrawerProps) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { theme } = useTheme();
  const { settings, updateSettings, setAnniversaryArchived, isUpdating } =
    useAppSettings();
  const { resetAnniversary, isResetting } = useAnniversary();
  const { passes } = useTripPasses();
  const isAnniversaryUnlocked = useAnniversaryUnlocked(
    settings.anniversary_started
  );

  const [view, setView] = useState<AdminView>("root");
  const [bannerStyleOpen, setBannerStyleOpen] = useState(false);
  const [confirmResetAnniversary, setConfirmResetAnniversary] = useState(false);

  const [bannerTitle, setBannerTitle] = useState(settings.special_banner_title);
  const [bannerText, setBannerText] = useState(settings.special_banner_text);
  const [bannerIcon, setBannerIcon] = useState<BannerIconId>(
    settings.special_banner_icon
  );
  const [bannerGradient, setBannerGradient] = useState<BannerGradientId>(
    settings.special_banner_gradient
  );
  const [customQuote, setCustomQuote] = useState(settings.custom_quote);
  const [isOnline, setIsOnline] = useState(() =>
    typeof navigator !== "undefined" ? navigator.onLine : true
  );
  const [refreshingCache, setRefreshingCache] = useState(false);

  // Al cerrar el drawer, resetea siempre la navegación interna al menú raíz
  useEffect(() => {
    if (!open) {
      setView("root");
      setBannerStyleOpen(false);
    }
  }, [open]);

  // Sincroniza inputs cuando se abre el Drawer o llegan cambios por Realtime
  useEffect(() => {
    if (!open) return;
    setBannerTitle(settings.special_banner_title);
    setBannerText(settings.special_banner_text);
    setBannerIcon(settings.special_banner_icon);
    setBannerGradient(settings.special_banner_gradient);
    setCustomQuote(settings.custom_quote);
  }, [
    open,
    settings.special_banner_title,
    settings.special_banner_text,
    settings.special_banner_icon,
    settings.special_banner_gradient,
    settings.custom_quote,
  ]);

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, []);

  const handleSelectSeason = async (nextSeason: SeasonTheme) => {
    if (settings.season_theme === nextSeason) return;
    try {
      await updateSettings({ season_theme: nextSeason });
      const label =
        SEASON_OPTIONS.find((o) => o.id === nextSeason)?.label ?? "Estándar";
      toast.success(`Tema "${label}" activado para ambos`);
    } catch {
      toast.error("No se pudo cambiar el tema");
    }
  };

  const handleToggleEffects = async (enabled: boolean) => {
    try {
      await updateSettings({ effects_enabled: enabled });
      toast.success(
        enabled ? "Efectos visuales activados" : "Efectos visuales desactivados"
      );
    } catch {
      toast.error("No se pudo actualizar los efectos");
    }
  };

  const handleToggleBanner = async (enabled: boolean) => {
    try {
      await updateSettings({ special_banner_enabled: enabled });
      toast.success(
        enabled ? "Banner sorpresa activado" : "Banner sorpresa ocultado"
      );
    } catch {
      toast.error("No se pudo actualizar el banner");
    }
  };

  const handleSaveBanner = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await updateSettings({
        special_banner_title: bannerTitle.trim(),
        special_banner_text: bannerText.trim(),
        special_banner_icon: bannerIcon,
        special_banner_gradient: bannerGradient,
      });
      toast.success("Banner sorpresa guardado");
    } catch {
      toast.error("No se pudo guardar el banner");
    }
  };

  const handleSaveQuote = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await updateSettings({ custom_quote: customQuote.trim() });
      toast.success(
        customQuote.trim()
          ? "Frase personalizada publicada"
          : "Modo automático restaurado"
      );
    } catch {
      toast.error("No se pudo guardar la frase");
    }
  };

  const handleClearQuote = async () => {
    setCustomQuote("");
    try {
      await updateSettings({ custom_quote: "" });
      toast.success("Frase devuelta al modo automático");
    } catch {
      toast.error("No se pudo limpiar la frase");
    }
  };

  const handleRefreshCache = async () => {
    setRefreshingCache(true);
    try {
      await queryClient.invalidateQueries();
      toast.success("Caché local sincronizada con Supabase");
    } finally {
      setRefreshingCache(false);
    }
  };

  // Subtítulos dinámicos para el menú raíz estilo Ajustes de iOS
  const activeSeasonShort =
    SEASON_OPTIONS.find((o) => o.id === settings.season_theme)?.shortLabel ??
    "Normal";
  const hoySubtitle = `${activeSeasonShort} · ${
    settings.special_banner_enabled ? "Banner activo" : "Banner oculto"
  }`;

  const eventoSubtitle = settings.anniversary_archived
    ? "Archivado en Historia"
    : isAnniversaryUnlocked
    ? "Activo"
    : "Oculto hasta 19 dic · 09:00";

  const giftStatusLabel = settings.gift_claimed
    ? "Canjeado"
    : settings.gift_unlocked
    ? "Pendiente de abrir"
    : "Sin escanear";
  const viajeSubtitle = `${giftStatusLabel} · ${passes.length} ${
    passes.length === 1 ? "billete" : "billetes"
  }`;

  const activeBannerIconConfig = getBannerIconConfig(bannerIcon);
  const ActiveBannerIcon = activeBannerIconConfig.Icon;
  const activeGradientConfig =
    BANNER_GRADIENTS.find((g) => g.id === bannerGradient) ??
    BANNER_GRADIENTS[0];

  const headerLeft =
    view === "root" ? (
      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] bg-[var(--hig-accent-soft)] text-[var(--hig-accent)]">
        <SlidersHorizontal className="h-4 w-4" />
      </span>
    ) : (
      <button
        type="button"
        onClick={() => setView("root")}
        className="-ml-1.5 inline-flex min-h-[44px] shrink-0 items-center gap-0.5 pr-1 text-[16px] font-medium text-[var(--hig-accent)] active:opacity-60"
      >
        <ChevronLeft className="h-5 w-5 stroke-[2.25]" />
        <span>Admin</span>
      </button>
    );

  return (
    <HigDrawer
      open={open}
      onOpenChange={onOpenChange}
      title={VIEW_TITLES[view]}
      description="Control en tiempo real de Acasă OS: Apariencia y Hoy, Día Especial y Viaje a Rumanía"
      headerLeft={headerLeft}
    >
      {/* ================================================================
          PANTALLA PRINCIPAL (`view === "root"`) — Menú compacto estilo iOS
          ================================================================ */}
      {view === "root" && (
        <div className="flex w-full max-w-full min-w-0 flex-col gap-4">
          <div className="divide-y divide-[var(--hig-separator)] overflow-hidden rounded-2xl border border-[var(--hig-border)] bg-[var(--hig-fill-subtle)]">
            {/* 1. Apariencia y Hoy */}
            <button
              type="button"
              onClick={() => setView("hoy")}
              className="flex min-h-[64px] w-full min-w-0 items-center gap-3 px-3.5 py-3 text-left transition active:bg-[var(--hig-fill)]"
            >
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px] bg-[#007AFF]/15 text-[#007AFF] dark:bg-[#0A84FF]/20 dark:text-[#0A84FF]">
                <Palette className="h-5 w-5" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-[15px] font-semibold text-[var(--hig-label)]">
                  Apariencia y Hoy
                </p>
                <p className="truncate text-[12px] text-[var(--hig-label-secondary)]">
                  {hoySubtitle}
                </p>
              </div>
              <ChevronRight className="h-4 w-4 shrink-0 text-[var(--hig-label-tertiary)]" />
            </button>

            {/* 2. Día Especial (Aniversario) */}
            <button
              type="button"
              onClick={() => setView("evento")}
              className="flex min-h-[64px] w-full min-w-0 items-center gap-3 px-3.5 py-3 text-left transition active:bg-[var(--hig-fill)]"
            >
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px] bg-[var(--hig-pink-soft)] text-[var(--hig-pink)]">
                <Heart className="h-5 w-5 fill-current" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-[15px] font-semibold text-[var(--hig-label)]">
                  Día Especial (Aniversario)
                </p>
                <p className="tabular-nums truncate text-[12px] text-[var(--hig-label-secondary)]">
                  {eventoSubtitle}
                </p>
              </div>
              <ChevronRight className="h-4 w-4 shrink-0 text-[var(--hig-label-tertiary)]" />
            </button>

            {/* 3. Viaje a Rumanía */}
            <button
              type="button"
              onClick={() => setView("viaje")}
              className="flex min-h-[64px] w-full min-w-0 items-center gap-3 px-3.5 py-3 text-left transition active:bg-[var(--hig-fill)]"
            >
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px] bg-[#C81E2B]/15 text-[#C81E2B] dark:bg-[#FF453A]/20 dark:text-[#FF5E57]">
                <Plane className="h-5 w-5" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-[15px] font-semibold text-[var(--hig-label)]">
                  Viaje a Rumanía
                </p>
                <p className="tabular-nums truncate text-[12px] text-[var(--hig-label-secondary)]">
                  {viajeSubtitle}
                </p>
              </div>
              <ChevronRight className="h-4 w-4 shrink-0 text-[var(--hig-label-tertiary)]" />
            </button>
          </div>

          {/* Bloque inferior compacto: versión/conexión + refrescar caché */}
          <div className="flex min-h-[54px] w-full min-w-0 items-center justify-between gap-2.5 rounded-2xl border border-[var(--hig-border)] bg-[var(--hig-fill-subtle)] px-3.5 py-2.5">
            <div className="flex min-w-0 items-center gap-2">
              <span
                className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full ${
                  isOnline
                    ? "bg-[var(--hig-green)]/15 text-[#248A3D] dark:text-[#30D158]"
                    : "bg-[var(--hig-red)]/14 text-[var(--hig-red)]"
                }`}
              >
                {isOnline ? (
                  <Wifi className="h-3.5 w-3.5" />
                ) : (
                  <WifiOff className="h-3.5 w-3.5" />
                )}
              </span>
              <p className="truncate text-[13px] font-semibold text-[var(--hig-label)]">
                {APP_VERSION} · {isOnline ? "Conectado" : "Sin red"}
              </p>
            </div>

            <button
              type="button"
              disabled={refreshingCache}
              onClick={handleRefreshCache}
              className="inline-flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-full bg-[var(--hig-surface)] px-3 text-[12px] font-semibold text-[var(--hig-accent)] shadow-xs transition active:scale-95 disabled:opacity-55"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${
                  refreshingCache ? "animate-spin" : ""
                }`}
              />
              <span>Refrescar caché</span>
            </button>
          </div>
        </div>
      )}

      {/* ================================================================
          SUBVISTA 1: Apariencia y Hoy (`view === "hoy"`)
          ================================================================ */}
      {view === "hoy" && (
        <div className="flex w-full max-w-full min-w-0 flex-col gap-4">
          {/* 1. Tema de temporada global + Efectos */}
          <section className="flex flex-col gap-2.5">
            <div className="flex items-center justify-between">
              <h3 className="text-[12px] font-semibold tracking-wider text-[var(--hig-label-secondary)] uppercase">
                Tema de temporada global
              </h3>
              <span className="text-[11px] font-medium text-[var(--hig-label-tertiary)]">
                Realtime
              </span>
            </div>

            <div className="flex flex-col gap-2">
              {SEASON_OPTIONS.map(({ id, label, subtitle, swatches, Icon }) => {
                const selected = settings.season_theme === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => handleSelectSeason(id)}
                    className={`flex min-h-[56px] w-full items-center gap-3 rounded-[14px] border px-3.5 py-2.5 text-left transition active:scale-[0.985] ${
                      selected
                        ? "border-[var(--hig-accent)] bg-[var(--hig-accent-soft)]"
                        : "border-[var(--hig-border)] bg-[var(--hig-fill-subtle)]"
                    }`}
                  >
                    <span
                      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[11px] text-white shadow-xs"
                      style={{
                        background: `linear-gradient(135deg, ${swatches[0]}, ${swatches[1]})`,
                      }}
                    >
                      <Icon className="h-4 w-4" />
                    </span>

                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[15px] font-semibold text-[var(--hig-label)]">
                        {label}
                      </p>
                      <p className="truncate text-[12px] text-[var(--hig-label-secondary)]">
                        {subtitle}
                      </p>
                    </div>

                    {selected && (
                      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[var(--hig-accent)] text-white">
                        <Check className="h-3.5 w-3.5 stroke-[2.75]" />
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            <label className="flex min-h-[54px] cursor-pointer items-center justify-between gap-3 rounded-[14px] border border-[var(--hig-border)] bg-[var(--hig-fill-subtle)] px-3.5 py-2.5">
              <div className="min-w-0">
                <p className="text-[15px] font-semibold text-[var(--hig-label)]">
                  Efectos visuales
                </p>
                <p className="text-[12px] text-[var(--hig-label-secondary)]">
                  Nieve suave en Navidad · Corazones en Aniversario
                </p>
              </div>
              <input
                type="checkbox"
                checked={settings.effects_enabled}
                onChange={(e) => handleToggleEffects(e.target.checked)}
                className="sr-only"
              />
              <span
                aria-hidden="true"
                className={`relative inline-flex h-[31px] w-[51px] shrink-0 items-center rounded-full transition-colors ${
                  settings.effects_enabled
                    ? "bg-[var(--hig-green)]"
                    : "bg-[var(--hig-fill-strong)]"
                }`}
              >
                <span
                  className={`inline-block h-[27px] w-[27px] rounded-full bg-white shadow transition-transform ${
                    settings.effects_enabled
                      ? "translate-x-[22px]"
                      : "translate-x-[2px]"
                  }`}
                />
              </span>
            </label>
          </section>

          {/* 2. Banner sorpresa en Hoy (selector de estilo compacto plegable + tiras horizontales) */}
          <section className="flex flex-col gap-2.5 border-t border-[var(--hig-separator)] pt-4">
            <h3 className="text-[12px] font-semibold tracking-wider text-[var(--hig-label-secondary)] uppercase">
              Banner sorpresa en Hoy
            </h3>

            <label className="flex min-h-[52px] cursor-pointer items-center justify-between gap-3 rounded-[14px] border border-[var(--hig-border)] bg-[var(--hig-fill-subtle)] px-3.5 py-2">
              <div className="min-w-0">
                <p className="text-[15px] font-semibold text-[var(--hig-label)]">
                  Mostrar banner
                </p>
                <p className="text-[12px] text-[var(--hig-label-secondary)]">
                  Aparece destacado bajo las Status Pills
                </p>
              </div>
              <input
                type="checkbox"
                checked={settings.special_banner_enabled}
                onChange={(e) => handleToggleBanner(e.target.checked)}
                className="sr-only"
              />
              <span
                aria-hidden="true"
                className={`relative inline-flex h-[31px] w-[51px] shrink-0 items-center rounded-full transition-colors ${
                  settings.special_banner_enabled
                    ? "bg-[var(--hig-green)]"
                    : "bg-[var(--hig-fill-strong)]"
                }`}
              >
                <span
                  className={`inline-block h-[27px] w-[27px] rounded-full bg-white shadow transition-transform ${
                    settings.special_banner_enabled
                      ? "translate-x-[22px]"
                      : "translate-x-[2px]"
                  }`}
                />
              </span>
            </label>

            <form
              onSubmit={handleSaveBanner}
              className="flex w-full min-w-0 flex-col gap-2.5"
            >
              {/* Mini vista previa en vivo */}
              {(() => {
                const previewVisual = resolveBannerVisual(
                  bannerGradient,
                  settings.season_theme,
                  theme
                );
                const prevTitle = bannerTitle.trim() || "Título del banner";
                const prevText = bannerText.trim();
                return (
                  <div
                    className="rounded-[16px] border p-3.5 transition-all"
                    style={{
                      backgroundImage: previewVisual.backgroundImage,
                      borderColor: previewVisual.borderColor,
                    }}
                  >
                    <div
                      className={`flex gap-3 ${
                        prevText ? "items-start" : "items-center"
                      }`}
                    >
                      <span
                        className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-[11px] bg-[var(--hig-surface)]/85 shadow-xs ${previewVisual.iconClass}`}
                      >
                        <ActiveBannerIcon className="h-[18px] w-[18px]" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="m-0 truncate text-[15px] leading-snug font-bold text-[var(--hig-label)]">
                          {prevTitle}
                        </p>
                        {prevText && (
                          <p className="m-0 mt-0.5 line-clamp-2 text-[13px] leading-snug text-[var(--hig-label-secondary)]">
                            {prevText}
                          </p>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })()}

              {/* Inputs título y dedicatoria */}
              <input
                type="text"
                value={bannerTitle}
                onChange={(e) => setBannerTitle(e.target.value)}
                placeholder="Título (ej. ¡Feliz aniversario, amor!)"
                className="min-h-[48px] w-full min-w-0 rounded-[12px] border border-[var(--hig-border)] bg-[var(--hig-fill-subtle)] px-3.5 text-base text-[var(--hig-label)] placeholder:text-[var(--hig-label-tertiary)]"
              />
              <textarea
                rows={2}
                value={bannerText}
                onChange={(e) => setBannerText(e.target.value)}
                placeholder="Dedicatoria o mensaje especial (opcional)…"
                className="w-full min-w-0 resize-none rounded-[12px] border border-[var(--hig-border)] bg-[var(--hig-fill-subtle)] px-3.5 py-3 text-base leading-snug text-[var(--hig-label)] placeholder:text-[var(--hig-label-tertiary)]"
              />

              {/* Bloque plegable compacto: Estilo del banner (icono y color) */}
              <div className="overflow-hidden rounded-[14px] border border-[var(--hig-border)] bg-[var(--hig-fill-subtle)]">
                <button
                  type="button"
                  onClick={() => setBannerStyleOpen((v) => !v)}
                  aria-expanded={bannerStyleOpen}
                  className="flex min-h-[48px] w-full min-w-0 items-center justify-between gap-2.5 px-3.5 py-2 text-left transition active:bg-[var(--hig-fill)]"
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span
                      className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-white shadow-xs"
                      style={{ background: activeGradientConfig.preview }}
                    >
                      <ActiveBannerIcon className="h-3.5 w-3.5" />
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-[13.5px] font-semibold text-[var(--hig-label)]">
                        Estilo del banner (icono y color)
                      </p>
                      <p className="truncate text-[11px] text-[var(--hig-label-secondary)]">
                        {activeBannerIconConfig.label} ·{" "}
                        {activeGradientConfig.label}
                      </p>
                    </div>
                  </div>
                  <ChevronDown
                    className={`h-4 w-4 shrink-0 text-[var(--hig-label-tertiary)] transition-transform ${
                      bannerStyleOpen ? "rotate-180" : "rotate-0"
                    }`}
                  />
                </button>

                {bannerStyleOpen && (
                  <div className="flex flex-col gap-3 border-t border-[var(--hig-separator)] px-3.5 py-3">
                    {/* Tira horizontal de iconos */}
                    <div className="flex flex-col gap-1.5">
                      <span className="text-[11px] font-semibold tracking-wider text-[var(--hig-label-secondary)] uppercase">
                        Icono
                      </span>
                      <div className="no-scrollbar flex gap-2 overflow-x-auto pb-1">
                        {BANNER_ICONS.map(({ id, label, Icon }) => {
                          const selected = bannerIcon === id;
                          return (
                            <button
                              key={id}
                              type="button"
                              onClick={() => setBannerIcon(id)}
                              className={`flex min-h-[52px] min-w-[66px] shrink-0 flex-col items-center justify-center gap-1 rounded-[12px] border px-2 py-1.5 transition active:scale-95 ${
                                selected
                                  ? "border-[var(--hig-accent)] bg-[var(--hig-accent-soft)] text-[var(--hig-accent)]"
                                  : "border-[var(--hig-border)] bg-[var(--hig-surface)] text-[var(--hig-label-secondary)]"
                              }`}
                            >
                              <Icon className="h-[18px] w-[18px]" />
                              <span className="max-w-full truncate text-[10px] font-semibold">
                                {label}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Tira horizontal de degradados */}
                    <div className="flex flex-col gap-1.5">
                      <span className="text-[11px] font-semibold tracking-wider text-[var(--hig-label-secondary)] uppercase">
                        Color y degradado
                      </span>
                      <div className="no-scrollbar flex gap-2 overflow-x-auto pb-1">
                        {BANNER_GRADIENTS.map(({ id, label, preview }) => {
                          const selected = bannerGradient === id;
                          return (
                            <button
                              key={id}
                              type="button"
                              onClick={() => setBannerGradient(id)}
                              className={`inline-flex min-h-[40px] shrink-0 items-center gap-2 rounded-full border pr-3 pl-2 text-left transition active:scale-95 ${
                                selected
                                  ? "border-[var(--hig-accent)] bg-[var(--hig-accent-soft)]"
                                  : "border-[var(--hig-border)] bg-[var(--hig-surface)]"
                              }`}
                            >
                              <span
                                aria-hidden="true"
                                className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full shadow-xs"
                                style={{ background: preview }}
                              >
                                {selected && (
                                  <Check className="h-3.5 w-3.5 text-white stroke-[3]" />
                                )}
                              </span>
                              <span className="whitespace-nowrap text-[12px] font-semibold text-[var(--hig-label)]">
                                {label}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                )}
              </div>

              <button
                type="submit"
                disabled={isUpdating}
                className="min-h-[46px] w-full rounded-[12px] bg-[var(--hig-accent)] px-4 text-[14px] font-semibold text-white transition active:scale-[0.985] disabled:opacity-55"
              >
                Guardar banner
              </button>
            </form>
          </section>

          {/* 3. Frase del momento personalizada */}
          <section className="flex flex-col gap-2.5 border-t border-[var(--hig-separator)] pt-4">
            <h3 className="text-[12px] font-semibold tracking-wider text-[var(--hig-label-secondary)] uppercase">
              Frase del momento personalizada
            </h3>

            <form onSubmit={handleSaveQuote} className="flex flex-col gap-2.5">
              <textarea
                rows={2}
                value={customQuote}
                onChange={(e) => setCustomQuote(e.target.value)}
                placeholder="Déjalo vacío para usar las frases rotativas automáticas…"
                className="w-full min-w-0 resize-none rounded-[12px] border border-[var(--hig-border)] bg-[var(--hig-fill-subtle)] px-3.5 py-3 text-base leading-snug text-[var(--hig-label)] placeholder:text-[var(--hig-label-tertiary)]"
              />
              <div className="flex items-center gap-2">
                <button
                  type="submit"
                  disabled={isUpdating}
                  className="min-h-[44px] flex-1 rounded-[12px] bg-[var(--hig-accent)] px-4 text-[14px] font-semibold text-white transition active:scale-[0.985] disabled:opacity-55"
                >
                  Guardar frase
                </button>
                <button
                  type="button"
                  disabled={
                    isUpdating || (!customQuote && !settings.custom_quote)
                  }
                  onClick={handleClearQuote}
                  className="inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-[12px] bg-[var(--hig-fill)] px-3.5 text-[14px] font-semibold text-[var(--hig-label)] transition active:scale-[0.98] disabled:opacity-45"
                >
                  <RotateCcw className="h-4 w-4" />
                  <span>Limpiar</span>
                </button>
              </div>
            </form>
          </section>
        </div>
      )}

      {/* ================================================================
          SUBVISTA 2: Día Especial (Aniversario) (`view === "evento"`)
          ================================================================ */}
      {view === "evento" && (
        <div className="flex w-full max-w-full min-w-0 flex-col gap-4">
          {/* Tarjeta resumen de estado actual */}
          <div className="flex items-center justify-between gap-3 rounded-2xl border border-[var(--hig-border)] bg-[var(--hig-fill-subtle)] px-3.5 py-3">
            <div className="flex min-w-0 items-center gap-2.5">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[11px] bg-[var(--hig-pink-soft)] text-[var(--hig-pink)]">
                <Heart className="h-4.5 w-4.5 fill-current" />
              </span>
              <div className="min-w-0">
                <p className="truncate text-[14px] font-semibold text-[var(--hig-label)]">
                  Nuestro Día Especial
                </p>
                <p className="tabular-nums truncate text-[12px] text-[var(--hig-label-secondary)]">
                  {eventoSubtitle}
                </p>
              </div>
            </div>
            <span
              className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                settings.anniversary_archived
                  ? "bg-[var(--hig-accent-soft)] text-[var(--hig-accent)]"
                  : isAnniversaryUnlocked
                  ? "bg-[var(--hig-green)]/15 text-[#248A3D] dark:text-[#30D158]"
                  : "bg-[#FF9500]/15 text-[#C93400] dark:text-[#FF9F0A]"
              }`}
            >
              {settings.anniversary_archived
                ? "Archivado"
                : isAnniversaryUnlocked
                ? "Activo"
                : "Programado"}
            </span>
          </div>

          {/* Acciones principales */}
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => {
                onOpenChange(false);
                navigate("/dia-especial");
              }}
              className="inline-flex min-h-[46px] items-center justify-center gap-1.5 rounded-[12px] bg-[var(--hig-accent-soft)] px-3 text-[13px] font-semibold text-[var(--hig-accent)] transition active:scale-[0.98]"
            >
              <ExternalLink className="h-4 w-4 shrink-0" />
              <span className="truncate">Abrir #/dia-especial</span>
            </button>

            <button
              type="button"
              disabled={isUpdating}
              onClick={async () => {
                const nextVal = !settings.anniversary_started;
                try {
                  await updateSettings({
                    anniversary_started: nextVal,
                    anniversary_started_at: nextVal
                      ? new Date().toISOString()
                      : null,
                  });
                  toast.success(
                    nextVal
                      ? "Día Especial activado manualmente para pruebas"
                      : "Vuelto a desbloqueo automático (19 dic · 09:00)"
                  );
                } catch {
                  toast.error("No se pudo actualizar el estado del Día Especial");
                }
              }}
              className="inline-flex min-h-[46px] items-center justify-center gap-1.5 rounded-[12px] bg-[var(--hig-fill)] px-3 text-[13px] font-semibold text-[var(--hig-label)] transition active:scale-[0.98] disabled:opacity-55"
            >
              {settings.anniversary_started ? (
                <>
                  <Clock className="h-4 w-4 shrink-0 text-[#FF9500]" />
                  <span className="truncate">Volver a 09:00</span>
                </>
              ) : (
                <>
                  <Unlock className="h-4 w-4 shrink-0 text-[var(--hig-pink)]" />
                  <span className="truncate">Activar hoy (test)</span>
                </>
              )}
            </button>
          </div>

          {/* Archivar / Restaurar */}
          <button
            type="button"
            disabled={isUpdating}
            onClick={async () => {
              const nextArchived = !settings.anniversary_archived;
              try {
                await setAnniversaryArchived(nextArchived);
                toast.success(
                  nextArchived
                    ? "Primer Aniversario archivado en Nosotros → Fechas"
                    : "Día Especial restaurado a Hoy"
                );
              } catch {
                toast.error("No se pudo cambiar el estado de archivo");
              }
            }}
            className="flex min-h-[58px] w-full items-center gap-3 rounded-2xl border border-[var(--hig-border)] bg-[var(--hig-fill-subtle)] px-3.5 py-3 text-left transition active:scale-[0.985] disabled:opacity-55"
          >
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[11px] bg-[var(--hig-accent-soft)] text-[var(--hig-accent)]">
              {settings.anniversary_archived ? (
                <ArchiveRestore className="h-4.5 w-4.5" />
              ) : (
                <Archive className="h-4.5 w-4.5" />
              )}
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-[14px] font-semibold text-[var(--hig-label)]">
                {settings.anniversary_archived
                  ? "Restaurar Día Especial a Hoy"
                  : "Archivar Primer Aniversario"}
              </p>
              <p className="text-[12px] text-[var(--hig-label-secondary)]">
                {settings.anniversary_archived
                  ? "Vuelve a mostrar la tarjeta Hero en Hoy"
                  : "Mueve el evento de Hoy al Archivo de nuestra historia"}
              </p>
            </div>
          </button>

          {/* Zona diferenciada de reseteo */}
          <section className="flex flex-col gap-2 border-t border-[var(--hig-separator)] pt-4">
            <h3 className="text-[11.5px] font-semibold tracking-wider text-[var(--hig-label-tertiary)] uppercase">
              Zona de reseteo
            </h3>
            <button
              type="button"
              disabled={isResetting}
              onClick={() => setConfirmResetAnniversary(true)}
              className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-[12px] border border-[var(--hig-red)]/25 bg-[var(--hig-red)]/10 px-4 text-[14px] font-semibold text-[var(--hig-red)] transition active:scale-[0.985] disabled:opacity-55"
            >
              <RotateCcw className="h-4 w-4" />
              <span>Resetear Día Especial</span>
            </button>
            <p className="px-1 text-[11.5px] leading-snug text-[var(--hig-label-tertiary)]">
              Reinicia el progreso y los recuerdos asignados conservando intactos las portadas, entradas PNG y fotos de sitios recomendados.
            </p>
          </section>
        </div>
      )}

      {/* ================================================================
          SUBVISTA 3: Viaje a Rumanía (`view === "viaje"`)
          ================================================================ */}
      {view === "viaje" && (
        <AdminTripSection onCloseDrawer={() => onOpenChange(false)} />
      )}

      {/* Confirmación destructiva de reseteo */}
      <ConfirmDrawer
        open={confirmResetAnniversary}
        onOpenChange={setConfirmResetAnniversary}
        title="Resetear Día Especial"
        description="Se reiniciará el progreso y los regalos volverán a estar bloqueados sin recuerdos asignados. Las portadas, entradas PNG y fotos de sitios recomendados se conservarán intactas."
        confirmLabel="Resetear Día Especial"
        loading={isResetting}
        onConfirm={async () => {
          try {
            await resetAnniversary();
            setConfirmResetAnniversary(false);
            toast.success("Día Especial reseteado (PNGs y fotos conservados)");
          } catch (err) {
            toast.error(
              err instanceof Error
                ? err.message
                : "No se pudo resetear el Día Especial"
            );
          }
        }}
      />
    </HigDrawer>
  );
}

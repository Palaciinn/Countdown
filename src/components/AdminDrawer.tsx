import { useEffect, useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import {
  Archive,
  ArchiveRestore,
  Check,
  Clock,
  ExternalLink,
  Heart,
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
import { HigDrawer } from "./HigDrawer";
import { ConfirmDrawer } from "./ConfirmDrawer";
import { AdminTripSection } from "./AdminTripSection";

interface AdminDrawerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

const SEASON_OPTIONS: ReadonlyArray<{
  id: SeasonTheme;
  label: string;
  subtitle: string;
  swatches: [string, string];
  Icon: typeof Sparkles;
}> = [
  {
    id: "default",
    label: "Estándar",
    subtitle: "Azul Apple HIG clásico",
    swatches: ["#007AFF", "#FF2D55"],
    Icon: Sparkles,
  },
  {
    id: "christmas",
    label: "Navidad",
    subtitle: "Rojo festivo, dorado y nieve",
    swatches: ["#C81E2B", "#D4AF37"],
    Icon: Snowflake,
  },
  {
    id: "romantic",
    label: "Aniversario / San Valentín",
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
  const isAnniversaryUnlocked = useAnniversaryUnlocked(
    settings.anniversary_started
  );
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

  const handleSelectSeason = async (theme: SeasonTheme) => {
    if (settings.season_theme === theme) return;
    try {
      await updateSettings({ season_theme: theme });
      const label =
        SEASON_OPTIONS.find((o) => o.id === theme)?.label ?? "Estándar";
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

  return (
    <HigDrawer
      open={open}
      onOpenChange={onOpenChange}
      title="Panel de Admin"
      description="Control en tiempo real de temas de temporada, banner sorpresa y frase fija"
      headerLeft={
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] bg-[var(--hig-accent-soft)] text-[var(--hig-accent)]">
          <SlidersHorizontal className="h-4 w-4" />
        </span>
      }
    >
      {/* 1. Tema de temporada global */}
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
                className={`flex min-h-[58px] w-full items-center gap-3 rounded-[14px] border px-3.5 py-2.5 text-left transition active:scale-[0.985] ${
                  selected
                    ? "border-[var(--hig-accent)] bg-[var(--hig-accent-soft)]"
                    : "border-[var(--hig-border)] bg-[var(--hig-fill-subtle)]"
                }`}
              >
                <span
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px] text-white shadow-xs"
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

        {/* Toggle efectos visuales */}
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
                settings.effects_enabled ? "translate-x-[22px]" : "translate-x-[2px]"
              }`}
            />
          </span>
        </label>
      </section>

      {/* 2. Banner sorpresa en Hoy */}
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

        <form onSubmit={handleSaveBanner} className="flex flex-col gap-3">
          {/* Mini vista previa en vivo */}
          {(() => {
            const previewVisual = resolveBannerVisual(
              bannerGradient,
              settings.season_theme,
              theme
            );
            const PreviewIcon = getBannerIconConfig(bannerIcon).Icon;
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
                    <PreviewIcon className="h-[18px] w-[18px]" />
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
            className="min-h-[48px] w-full rounded-[12px] border border-[var(--hig-border)] bg-[var(--hig-fill-subtle)] px-3.5 text-base text-[var(--hig-label)] placeholder:text-[var(--hig-label-tertiary)]"
          />
          <textarea
            rows={2}
            value={bannerText}
            onChange={(e) => setBannerText(e.target.value)}
            placeholder="Dedicatoria o mensaje especial (opcional)…"
            className="w-full resize-none rounded-[12px] border border-[var(--hig-border)] bg-[var(--hig-fill-subtle)] px-3.5 py-3 text-base leading-snug text-[var(--hig-label)] placeholder:text-[var(--hig-label-tertiary)]"
          />

          {/* Selector táctil de 12 iconos */}
          <div className="flex flex-col gap-1.5">
            <span className="text-[12px] font-semibold text-[var(--hig-label-secondary)]">
              Icono del banner
            </span>
            <div className="grid grid-cols-4 gap-1.5">
              {BANNER_ICONS.map(({ id, label, Icon }) => {
                const selected = bannerIcon === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setBannerIcon(id)}
                    className={`flex min-h-[54px] flex-col items-center justify-center gap-1 rounded-[12px] border px-1 py-1.5 transition active:scale-95 ${
                      selected
                        ? "border-[var(--hig-accent)] bg-[var(--hig-accent-soft)] text-[var(--hig-accent)]"
                        : "border-[var(--hig-border)] bg-[var(--hig-fill-subtle)] text-[var(--hig-label-secondary)]"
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

          {/* Selector visual de 10 degradados + Auto */}
          <div className="flex flex-col gap-1.5">
            <span className="text-[12px] font-semibold text-[var(--hig-label-secondary)]">
              Degradado de fondo
            </span>
            <div className="grid grid-cols-2 gap-1.5">
              {BANNER_GRADIENTS.map(({ id, label, preview }) => {
                const selected = bannerGradient === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setBannerGradient(id)}
                    className={`flex min-h-[42px] items-center gap-2 rounded-[12px] border px-2.5 py-1.5 text-left transition active:scale-[0.98] ${
                      selected
                        ? "border-[var(--hig-accent)] bg-[var(--hig-accent-soft)]"
                        : "border-[var(--hig-border)] bg-[var(--hig-fill-subtle)]"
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
                    <span className="truncate text-[12px] font-semibold text-[var(--hig-label)]">
                      {label}
                    </span>
                  </button>
                );
              })}
            </div>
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
            className="w-full resize-none rounded-[12px] border border-[var(--hig-border)] bg-[var(--hig-fill-subtle)] px-3.5 py-3 text-base leading-snug text-[var(--hig-label)] placeholder:text-[var(--hig-label-tertiary)]"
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
              disabled={isUpdating || (!customQuote && !settings.custom_quote)}
              onClick={handleClearQuote}
              className="inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-[12px] bg-[var(--hig-fill)] px-3.5 text-[14px] font-semibold text-[var(--hig-label)] transition active:scale-[0.98] disabled:opacity-45"
            >
              <RotateCcw className="h-4 w-4" />
              <span>Limpiar</span>
            </button>
          </div>
        </form>
      </section>

      {/* 3b. Día Especial (Aniversario 19 dic 09:00) */}
      <section className="flex flex-col gap-2.5 border-t border-[var(--hig-separator)] pt-4">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-[12px] font-semibold tracking-wider text-[var(--hig-label-secondary)] uppercase">
            Día Especial · Aniversario
          </h3>
          <span
            className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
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
              ? "Visible para Lily"
              : "Oculto hasta 09:00"}
          </span>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => {
              onOpenChange(false);
              navigate("/dia-especial");
            }}
            className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-[12px] bg-[var(--hig-fill)] px-3 text-[13px] font-semibold text-[var(--hig-label)] transition active:scale-[0.98]"
          >
            <ExternalLink className="h-3.5 w-3.5 text-[var(--hig-accent)]" />
            <span>Abrir timeline</span>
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
            className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-[12px] bg-[var(--hig-fill)] px-3 text-[13px] font-semibold text-[var(--hig-label)] transition active:scale-[0.98] disabled:opacity-55"
          >
            {settings.anniversary_started ? (
              <>
                <Clock className="h-3.5 w-3.5 text-[#FF9500]" />
                <span>Volver a 09:00</span>
              </>
            ) : (
              <>
                <Unlock className="h-3.5 w-3.5 text-[var(--hig-pink)]" />
                <span>Activar hoy (test)</span>
              </>
            )}
          </button>
        </div>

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
          className="flex min-h-[54px] w-full items-center gap-3 rounded-[12px] border border-[var(--hig-border)] bg-[var(--hig-fill-subtle)] px-3.5 py-2.5 text-left transition active:scale-[0.985] disabled:opacity-55"
        >
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] bg-[var(--hig-accent-soft)] text-[var(--hig-accent)]">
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

        <button
          type="button"
          disabled={isResetting}
          onClick={() => setConfirmResetAnniversary(true)}
          className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-[12px] border border-[var(--hig-red)]/25 bg-[var(--hig-red)]/10 px-4 text-[14px] font-semibold text-[var(--hig-red)] transition active:scale-[0.985] disabled:opacity-55"
        >
          <RotateCcw className="h-4 w-4" />
          <span>Resetear Día Especial</span>
        </button>
      </section>

      {/* 4. Viaje a Rumanía (Sorpresa y Cartera) */}
      <AdminTripSection onCloseDrawer={() => onOpenChange(false)} />

      {/* 5. Estado rápido */}
      <section className="flex flex-col gap-2.5 border-t border-[var(--hig-separator)] pt-4">
        <h3 className="text-[12px] font-semibold tracking-wider text-[var(--hig-label-secondary)] uppercase">
          Estado rápido
        </h3>

        <div className="flex items-center justify-between gap-3 rounded-[14px] border border-[var(--hig-border)] bg-[var(--hig-fill-subtle)] px-3.5 py-3">
          <div>
            <p className="text-[14px] font-semibold text-[var(--hig-label)]">
              {APP_VERSION}
            </p>
            <p className="text-[12px] text-[var(--hig-label-secondary)]">
              Sincronización Supabase Realtime
            </p>
          </div>
          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[12px] font-semibold ${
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
            <span>{isOnline ? "Conectado" : "Sin red"}</span>
          </span>
        </div>

        <button
          type="button"
          disabled={refreshingCache}
          onClick={handleRefreshCache}
          className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-[12px] bg-[var(--hig-fill)] px-4 text-[14px] font-semibold text-[var(--hig-label)] transition active:scale-[0.985] disabled:opacity-55"
        >
          <RefreshCw
            className={`h-4 w-4 text-[var(--hig-accent)] ${
              refreshingCache ? "animate-spin" : ""
            }`}
          />
          <span>Refrescar caché local</span>
        </button>
      </section>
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

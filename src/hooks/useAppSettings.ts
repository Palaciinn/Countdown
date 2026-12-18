import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "../lib/supabase";
import {
  normalizeBannerGradient,
  normalizeBannerIcon,
  type BannerGradientId,
  type BannerIconId,
} from "../lib/bannerPresets";

export type SeasonTheme = "default" | "christmas" | "romantic";

export interface AppSettings {
  id: number;
  season_theme: SeasonTheme;
  effects_enabled: boolean;
  special_banner_enabled: boolean;
  special_banner_title: string;
  special_banner_text: string;
  special_banner_icon: BannerIconId;
  special_banner_gradient: BannerGradientId;
  custom_quote: string;
  gift_unlocked: boolean;
  gift_claimed: boolean;
  gift_claimed_at: string | null;
  trip_widget_visible: boolean;
  anniversary_started: boolean;
  anniversary_started_at: string | null;
  anniversary_archived: boolean;
}

export type AppSettingsPatch = Partial<Omit<AppSettings, "id">>;

const SETTINGS_CACHE_KEY = "homeos:app_settings_cache";

export const DEFAULT_APP_SETTINGS: AppSettings = {
  id: 1,
  season_theme: "default",
  effects_enabled: true,
  special_banner_enabled: false,
  special_banner_title: "",
  special_banner_text: "",
  special_banner_icon: "gift",
  special_banner_gradient: "auto",
  custom_quote: "",
  gift_unlocked: false,
  gift_claimed: false,
  gift_claimed_at: null,
  trip_widget_visible: false,
  anniversary_started: false,
  anniversary_started_at: null,
  anniversary_archived: false,
};

function normalizeSeason(raw: unknown): SeasonTheme {
  if (raw === "christmas" || raw === "romantic" || raw === "default") {
    return raw;
  }
  return "default";
}

function normalizeSettings(raw: Partial<AppSettings> | null | undefined): AppSettings {
  if (!raw) return DEFAULT_APP_SETTINGS;
  return {
    id: 1,
    season_theme: normalizeSeason(raw.season_theme),
    effects_enabled:
      typeof raw.effects_enabled === "boolean"
        ? raw.effects_enabled
        : DEFAULT_APP_SETTINGS.effects_enabled,
    special_banner_enabled: Boolean(raw.special_banner_enabled),
    special_banner_title: String(raw.special_banner_title ?? ""),
    special_banner_text: String(raw.special_banner_text ?? ""),
    special_banner_icon: normalizeBannerIcon(raw.special_banner_icon),
    special_banner_gradient: normalizeBannerGradient(raw.special_banner_gradient),
    custom_quote: String(raw.custom_quote ?? ""),
    gift_unlocked: Boolean(raw.gift_unlocked),
    gift_claimed: Boolean(raw.gift_claimed),
    gift_claimed_at: raw.gift_claimed_at ? String(raw.gift_claimed_at) : null,
    trip_widget_visible: Boolean(raw.trip_widget_visible),
    anniversary_started: Boolean(raw.anniversary_started),
    anniversary_started_at: raw.anniversary_started_at
      ? String(raw.anniversary_started_at)
      : null,
    anniversary_archived: Boolean(raw.anniversary_archived),
  };
}

export function readCachedAppSettings(): AppSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_CACHE_KEY);
    if (!raw) return DEFAULT_APP_SETTINGS;
    return normalizeSettings(JSON.parse(raw) as Partial<AppSettings>);
  } catch {
    return DEFAULT_APP_SETTINGS;
  }
}

function writeCachedAppSettings(settings: AppSettings) {
  try {
    localStorage.setItem(SETTINGS_CACHE_KEY, JSON.stringify(settings));
  } catch {}
}

async function fetchAppSettings(): Promise<AppSettings> {
  const { data, error } = await supabase
    .from("app_settings")
    .select("*")
    .eq("id", 1)
    .maybeSingle();

  if (error || !data) {
    return readCachedAppSettings();
  }

  const normalized = normalizeSettings(data as Partial<AppSettings>);
  writeCachedAppSettings(normalized);
  return normalized;
}

/**
 * Hook global de configuración sincronizada en tiempo real (`app_settings`, fila `id = 1`).
 * Ofrece lectura con caché instantánea y mutación optimista con rollback automático.
 */
export function useAppSettings() {
  const queryClient = useQueryClient();

  const query = useQuery({
    queryKey: ["app_settings"],
    queryFn: fetchAppSettings,
    initialData: readCachedAppSettings,
    initialDataUpdatedAt: 0,
    staleTime: 0,
    refetchOnWindowFocus: "always",
    refetchOnReconnect: "always",
  });

  const mutation = useMutation({
    mutationFn: async (patch: AppSettingsPatch): Promise<AppSettings> => {
      const current =
        queryClient.getQueryData<AppSettings>(["app_settings"]) ??
        DEFAULT_APP_SETTINGS;
      const merged: AppSettings = normalizeSettings({ ...current, ...patch });

      const { data, error } = await supabase
        .from("app_settings")
        .update(patch)
        .eq("id", 1)
        .select("*")
        .maybeSingle();

      if (error) {
        // Fallback upsert si la fila todavía no existiera
        const upsertRes = await supabase
          .from("app_settings")
          .upsert(merged, { onConflict: "id" })
          .select("*")
          .single();
        if (upsertRes.error) throw upsertRes.error;
        const saved = normalizeSettings(upsertRes.data as Partial<AppSettings>);
        writeCachedAppSettings(saved);
        return saved;
      }

      const saved = data
        ? normalizeSettings(data as Partial<AppSettings>)
        : merged;
      writeCachedAppSettings(saved);
      return saved;
    },
    onMutate: async (patch) => {
      await queryClient.cancelQueries({ queryKey: ["app_settings"] });
      const previous =
        queryClient.getQueryData<AppSettings>(["app_settings"]) ??
        DEFAULT_APP_SETTINGS;
      const optimistic = normalizeSettings({ ...previous, ...patch });
      queryClient.setQueryData<AppSettings>(["app_settings"], optimistic);
      writeCachedAppSettings(optimistic);
      return { previous };
    },
    onError: (_err, _patch, ctx) => {
      if (ctx?.previous) {
        queryClient.setQueryData<AppSettings>(["app_settings"], ctx.previous);
        writeCachedAppSettings(ctx.previous);
      }
    },
    onSuccess: (saved) => {
      queryClient.setQueryData<AppSettings>(["app_settings"], saved);
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ["app_settings"] });
    },
  });

  const setAnniversaryArchived = async (archived: boolean) => {
    const saved = await mutation.mutateAsync({ anniversary_archived: archived });
    queryClient.invalidateQueries({ queryKey: ["anniversary_steps"] });
    return saved;
  };

  return {
    settings: query.data ?? DEFAULT_APP_SETTINGS,
    isLoading: query.isLoading,
    isFetching: query.isFetching,
    isFetched: query.isFetched,
    updateSettings: mutation.mutateAsync,
    setAnniversaryArchived,
    isUpdating: mutation.isPending,
  };
}

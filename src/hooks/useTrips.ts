import { useMemo } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "../context/AuthContext";
import { supabase } from "../lib/supabase";
import { useAppSettings } from "./useAppSettings";

// ============================================================================
// Tipos de Viajes (`trips`, `trip_packing_items`, `trip_plans`)
// ============================================================================
export interface Trip {
  id: string;
  title: string;
  destination: string;
  start_date: string | null; // YYYY-MM-DD
  end_date: string | null; // YYYY-MM-DD
  notes: string;
  exchange_rate: number;
  currency_code: string;
  requires_gift_claim: boolean;
  created_at?: string | null;
}

export type PackingCategory = "Documentación" | "Ropa" | "Tecnología" | "Otros";
export type PackingOwner = "Común" | "Angel" | "Lily";

export const PACKING_CATEGORIES: readonly PackingCategory[] = [
  "Documentación",
  "Ropa",
  "Tecnología",
  "Otros",
];

export const PACKING_OWNERS: readonly PackingOwner[] = [
  "Común",
  "Angel",
  "Lily",
];

export interface TripPackingItem {
  id: number | string;
  trip_id: string;
  title: string;
  category: PackingCategory | string;
  owner: PackingOwner | string;
  is_packed: boolean;
  created_at?: string | null;
}

export type PlanCategory =
  | "Sitio"
  | "Comida"
  | "Plan"
  | "Transporte"
  | "Alojamiento";

export const PLAN_CATEGORIES: readonly PlanCategory[] = [
  "Sitio",
  "Comida",
  "Plan",
  "Transporte",
  "Alojamiento",
];

export interface TripPlan {
  id: number | string;
  trip_id: string;
  day_date: string | null; // YYYY-MM-DD
  time_slot: string | null; // ej. "10:30" o "Mañana"
  title: string;
  category: string;
  location_name: string | null;
  notes: string | null;
  is_done: boolean;
  created_at?: string | null;
}

type RawRow = Record<string, unknown>;

function firstStr(row: RawRow, keys: readonly string[], fallback = ""): string {
  for (const k of keys) {
    const v = row[k];
    if (typeof v === "string" && v.trim().length > 0) return v.trim();
  }
  return fallback;
}

function normalizeTrip(row: RawRow): Trip {
  const id = firstStr(row, ["id", "slug"], "rumania-2027");
  const isRomania = id === "rumania-2027";
  const rawRate = Number(row.exchange_rate);
  const exchange_rate =
    Number.isFinite(rawRate) && rawRate > 0 ? rawRate : 4.97;

  return {
    id,
    title: firstStr(
      row,
      ["title", "titulo", "name", "nombre"],
      isRomania ? "Viaje a Rumanía" : "Viaje"
    ),
    destination: firstStr(
      row,
      ["destination", "destino", "subtitle"],
      isRomania ? "Madrid · Bucarest & Malu Spart" : ""
    ),
    start_date:
      firstStr(
        row,
        ["start_date", "fecha_inicio"],
        isRomania ? "2026-12-28" : ""
      ) || null,
    end_date:
      firstStr(row, ["end_date", "fecha_fin"], isRomania ? "2027-01-07" : "") ||
      null,
    notes: String(row.notes ?? row.notas ?? ""),
    exchange_rate,
    currency_code: firstStr(row, ["currency_code", "moneda"], "RON").toUpperCase(),
    requires_gift_claim: Boolean(row.requires_gift_claim),
    created_at: typeof row.created_at === "string" ? row.created_at : null,
  };
}

export function getTripShortLabel(trip: Trip): string {
  if (trip.id === "rumania-2027") return "Rumanía";
  return trip.title.replace(/^Viaje\s+a\s+/i, "").trim() || trip.title;
}

export function formatTripDateRange(
  startDate: string | null,
  endDate: string | null
): string {
  if (!startDate && !endDate) return "Fechas por definir";
  const fmt = (iso: string) => {
    const [y, m, d] = iso.split("-").map(Number);
    if (!y || !m || !d) return iso;
    return new Date(y, m - 1, d).toLocaleDateString("es-ES", {
      day: "numeric",
      month: "short",
      year: "numeric",
    });
  };
  if (startDate && endDate) return `${fmt(startDate)} – ${fmt(endDate)}`;
  return fmt(startDate || endDate || "");
}

export function getTripCountdownBadge(
  startDate: string | null,
  endDate: string | null,
  now = new Date()
): { label: string; status: "upcoming" | "ongoing" | "completed" } {
  if (!startDate) return { label: "Próximo", status: "upcoming" };
  const todayStart = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate()
  ).getTime();

  const [sy, sm, sd] = startDate.split("-").map(Number);
  const startMs = new Date(sy, (sm || 1) - 1, sd || 1).getTime();
  const endMs = endDate
    ? (() => {
        const [ey, em, ed] = endDate.split("-").map(Number);
        return new Date(ey, (em || 1) - 1, ed || 1).getTime();
      })()
    : startMs;

  if (todayStart > endMs) {
    return { label: "Completado", status: "completed" };
  }
  if (todayStart >= startMs && todayStart <= endMs) {
    return { label: "En curso", status: "ongoing" };
  }
  const days = Math.ceil((startMs - todayStart) / 86_400_000);
  return {
    label: days === 1 ? "Falta 1 día" : `Faltan ${days} días`,
    status: "upcoming",
  };
}

// ============================================================================
// Hook 1: `useTrips()` con blindaje estricto anti-spoiler
// ============================================================================
async function fetchTrips(): Promise<Trip[]> {
  const { data, error } = await supabase
    .from("trips")
    .select("*")
    .order("start_date", { ascending: true });
  if (error) throw error;
  return ((data ?? []) as RawRow[]).map(normalizeTrip);
}

export function useTrips() {
  const queryClient = useQueryClient();
  const { playerDbName } = useAuth();
  const { settings } = useAppSettings();
  const isAngel = playerDbName === "Angel";

  const query = useQuery({
    queryKey: ["trips"],
    queryFn: fetchTrips,
    staleTime: 30_000,
  });

  const trips = query.data ?? [];

  // Regla estricta anti-spoiler:
  // Si no es Angel y `requires_gift_claim === true` y `gift_claimed !== true`, el viaje queda bloqueado.
  const lockedTripIds = useMemo(() => {
    const set = new Set<string>();
    if (isAngel) return set;
    for (const trip of trips) {
      if (trip.requires_gift_claim && !settings.gift_claimed) {
        set.add(trip.id);
      }
    }
    // Blindaje defensivo incluso antes de que llegue la primera respuesta de `trips`
    if (!settings.gift_claimed) {
      set.add("rumania-2027");
    }
    return set;
  }, [isAngel, trips, settings.gift_claimed]);

  const visibleTrips = useMemo(
    () => trips.filter((t) => !lockedTripIds.has(t.id)),
    [trips, lockedTripIds]
  );

  const isTripLockedForCurrentUser = (tripId: string): boolean => {
    if (isAngel) return false;
    const found = trips.find((t) => t.id === tripId);
    if (found) {
      return found.requires_gift_claim && !settings.gift_claimed;
    }
    if (tripId === "rumania-2027") {
      return !settings.gift_claimed;
    }
    return false;
  };

  const updateTripMutation = useMutation({
    mutationFn: async ({
      tripId,
      patch,
    }: {
      tripId: string;
      patch: Partial<Pick<Trip, "notes" | "exchange_rate" | "title" | "destination">>;
    }) => {
      const { data, error } = await supabase
        .from("trips")
        .update(patch)
        .eq("id", tripId)
        .select("*")
        .single();
      if (error) throw error;
      return normalizeTrip(data as RawRow);
    },
    onSuccess: (updated) => {
      queryClient.setQueryData<Trip[]>(["trips"], (old = []) =>
        old.map((t) => (t.id === updated.id ? updated : t))
      );
      queryClient.invalidateQueries({ queryKey: ["trips"] });
    },
  });

  const createTripMutation = useMutation({
    mutationFn: async (input: {
      title: string;
      destination: string;
      start_date: string;
      end_date: string;
      currency_code?: string;
      exchange_rate?: number;
    }) => {
      const slug = input.title
        .toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "");
      const id = `${slug || "viaje"}-${Date.now().toString(36).slice(-4)}`;

      const { data, error } = await supabase
        .from("trips")
        .insert([
          {
            id,
            title: input.title.trim(),
            destination: input.destination.trim(),
            start_date: input.start_date || null,
            end_date: input.end_date || null,
            notes: "",
            exchange_rate: input.exchange_rate ?? 1,
            requires_gift_claim: false,
          },
        ])
        .select("*")
        .single();
      if (error) throw error;
      return normalizeTrip(data as RawRow);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["trips"] });
    },
  });

  return {
    trips,
    visibleTrips,
    lockedTripIds,
    isAngel,
    isTripLockedForCurrentUser,
    isLoading: query.isLoading,
    isFetched: query.isFetched,
    updateTrip: updateTripMutation.mutateAsync,
    isUpdatingTrip: updateTripMutation.isPending,
    createTrip: createTripMutation.mutateAsync,
    isCreatingTrip: createTripMutation.isPending,
  };
}

// ============================================================================
// Hook 2: `useTripPacking(tripId)` — Maleta con optimistic updates
// ============================================================================
async function fetchPackingItems(tripId: string): Promise<TripPackingItem[]> {
  const { data, error } = await supabase
    .from("trip_packing_items")
    .select("*")
    .eq("trip_id", tripId)
    .order("created_at", { ascending: true });
  if (error) throw error;
  return (data as TripPackingItem[]) ?? [];
}

export function useTripPacking(tripId: string) {
  const queryClient = useQueryClient();
  const queryKey = ["trip_packing_items", tripId] as const;

  const query = useQuery({
    queryKey,
    queryFn: () => fetchPackingItems(tripId),
    enabled: Boolean(tripId),
  });

  const addItemMutation = useMutation({
    mutationFn: async (input: {
      title: string;
      category: PackingCategory;
      owner: PackingOwner;
    }) => {
      const { data, error } = await supabase
        .from("trip_packing_items")
        .insert([
          {
            trip_id: tripId,
            title: input.title.trim(),
            category: input.category,
            owner: input.owner,
            is_packed: false,
          },
        ])
        .select()
        .single();
      if (error) throw error;
      return data as TripPackingItem;
    },
    onSuccess: (created) => {
      queryClient.setQueryData<TripPackingItem[]>(queryKey, (old = []) =>
        old.some((i) => String(i.id) === String(created.id))
          ? old
          : [...old, created]
      );
      queryClient.invalidateQueries({ queryKey });
    },
  });

  const toggleItemMutation = useMutation({
    mutationFn: async ({
      id,
      is_packed,
    }: {
      id: number | string;
      is_packed: boolean;
    }) => {
      const { error } = await supabase
        .from("trip_packing_items")
        .update({ is_packed })
        .eq("id", id);
      if (error) throw error;
    },
    onMutate: async ({ id, is_packed }) => {
      await queryClient.cancelQueries({ queryKey });
      const previous = queryClient.getQueryData<TripPackingItem[]>(queryKey);
      queryClient.setQueryData<TripPackingItem[]>(queryKey, (old = []) =>
        old.map((item) =>
          String(item.id) === String(id) ? { ...item, is_packed } : item
        )
      );
      return { previous };
    },
    onError: (_err, _vars, ctx) => {
      if (ctx?.previous) queryClient.setQueryData(queryKey, ctx.previous);
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey });
    },
  });

  const deleteItemMutation = useMutation({
    mutationFn: async (id: number | string) => {
      const { error } = await supabase
        .from("trip_packing_items")
        .delete()
        .eq("id", id);
      if (error) throw error;
    },
    onMutate: async (id) => {
      await queryClient.cancelQueries({ queryKey });
      const previous = queryClient.getQueryData<TripPackingItem[]>(queryKey);
      queryClient.setQueryData<TripPackingItem[]>(queryKey, (old = []) =>
        old.filter((item) => String(item.id) !== String(id))
      );
      return { previous };
    },
    onError: (_err, _id, ctx) => {
      if (ctx?.previous) queryClient.setQueryData(queryKey, ctx.previous);
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey });
    },
  });

  return {
    items: query.data ?? [],
    isLoading: query.isLoading,
    addItem: addItemMutation.mutateAsync,
    isAdding: addItemMutation.isPending,
    toggleItem: toggleItemMutation.mutate,
    deleteItem: deleteItemMutation.mutateAsync,
    isDeleting: deleteItemMutation.isPending,
  };
}

// ============================================================================
// Hook 3: `useTripPlans(tripId)` — Planes y sitios que ver
// ============================================================================
async function fetchTripPlans(tripId: string): Promise<TripPlan[]> {
  const { data, error } = await supabase
    .from("trip_plans")
    .select("*")
    .eq("trip_id", tripId)
    .order("day_date", { ascending: true, nullsFirst: false })
    .order("time_slot", { ascending: true, nullsFirst: false })
    .order("created_at", { ascending: true });
  if (error) throw error;
  return (data as TripPlan[]) ?? [];
}

export function useTripPlans(tripId: string) {
  const queryClient = useQueryClient();
  const queryKey = ["trip_plans", tripId] as const;

  const query = useQuery({
    queryKey,
    queryFn: () => fetchTripPlans(tripId),
    enabled: Boolean(tripId),
  });

  const savePlanMutation = useMutation({
    mutationFn: async (input: {
      id?: number | string;
      day_date: string | null;
      time_slot: string | null;
      title: string;
      category: string;
      location_name: string | null;
      notes: string | null;
    }) => {
      if (input.id !== undefined) {
        const { data, error } = await supabase
          .from("trip_plans")
          .update({
            day_date: input.day_date,
            time_slot: input.time_slot,
            title: input.title.trim(),
            category: input.category,
            location_name: input.location_name,
            notes: input.notes,
          })
          .eq("id", input.id)
          .select()
          .single();
        if (error) throw error;
        return data as TripPlan;
      }

      const { data, error } = await supabase
        .from("trip_plans")
        .insert([
          {
            trip_id: tripId,
            day_date: input.day_date,
            time_slot: input.time_slot,
            title: input.title.trim(),
            category: input.category,
            location_name: input.location_name,
            notes: input.notes,
            is_done: false,
          },
        ])
        .select()
        .single();
      if (error) throw error;
      return data as TripPlan;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey });
    },
  });

  const togglePlanDoneMutation = useMutation({
    mutationFn: async ({
      id,
      is_done,
    }: {
      id: number | string;
      is_done: boolean;
    }) => {
      const { error } = await supabase
        .from("trip_plans")
        .update({ is_done })
        .eq("id", id);
      if (error) throw error;
    },
    onMutate: async ({ id, is_done }) => {
      await queryClient.cancelQueries({ queryKey });
      const previous = queryClient.getQueryData<TripPlan[]>(queryKey);
      queryClient.setQueryData<TripPlan[]>(queryKey, (old = []) =>
        old.map((p) => (String(p.id) === String(id) ? { ...p, is_done } : p))
      );
      return { previous };
    },
    onError: (_err, _vars, ctx) => {
      if (ctx?.previous) queryClient.setQueryData(queryKey, ctx.previous);
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey });
    },
  });

  const deletePlanMutation = useMutation({
    mutationFn: async (id: number | string) => {
      const { error } = await supabase.from("trip_plans").delete().eq("id", id);
      if (error) throw error;
    },
    onMutate: async (id) => {
      await queryClient.cancelQueries({ queryKey });
      const previous = queryClient.getQueryData<TripPlan[]>(queryKey);
      queryClient.setQueryData<TripPlan[]>(queryKey, (old = []) =>
        old.filter((p) => String(p.id) !== String(id))
      );
      return { previous };
    },
    onError: (_err, _id, ctx) => {
      if (ctx?.previous) queryClient.setQueryData(queryKey, ctx.previous);
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey });
    },
  });

  return {
    plans: query.data ?? [],
    isLoading: query.isLoading,
    savePlan: savePlanMutation.mutateAsync,
    isSavingPlan: savePlanMutation.isPending,
    togglePlanDone: togglePlanDoneMutation.mutate,
    deletePlan: deletePlanMutation.mutateAsync,
    isDeletingPlan: deletePlanMutation.isPending,
  };
}

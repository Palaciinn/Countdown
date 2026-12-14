import { useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { supabase } from "../lib/supabase";

const TABLE_TO_QUERY_KEYS: Record<string, string[][]> = {
  partner_status: [["partner_status"]],
  recados: [["recados"], ["recados", "pending"]],
  eventos: [["eventos"], ["next_event"]],
  menu_semanal: [["menu_semanal"], ["menu_hoy"]],
  media_galeria: [["media_galeria"], ["recuerdo_hoy"]],
  compra_items: [["compra_items"]],
  tareas_hogar: [["tareas_hogar"]],
  recetas: [["recetas"]],
  gastos: [["gastos"]],
  wishlist_items: [["wishlist_items"]],
  daily_game_scores: [["daily_game_scores"]],
  app_settings: [["app_settings"]],
  trip_passes: [["trip_passes"]],
};

/**
 * Suscripción única centralizada a Supabase Realtime para toda la SPA.
 * Invalida las claves exactas de TanStack Query sin provocar flashes ni recargas.
 */
export function useRealtimeSync() {
  const queryClient = useQueryClient();

  useEffect(() => {
    const channel = supabase.channel("homeos_v2_realtime");

    for (const [table, queryKeys] of Object.entries(TABLE_TO_QUERY_KEYS)) {
      channel.on(
        "postgres_changes",
        { event: "*", schema: "public", table },
        () => {
          for (const key of queryKeys) {
            queryClient.invalidateQueries({ queryKey: key });
          }
        }
      );
    }

    channel.subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [queryClient]);
}

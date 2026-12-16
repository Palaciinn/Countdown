import { useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import type { RealtimeChannel } from "@supabase/supabase-js";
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
  trips: [["trips"]],
  trip_packing_items: [["trip_packing_items"]],
  trip_plans: [["trip_plans"]],
};

/**
 * Suscripción única centralizada a Supabase Realtime para toda la SPA.
 * Además detecta la vuelta a primer plano en iOS PWA (`visibilitychange`,
 * `pageshow`, `focus`, `online`) para refrescar inmediatamente `app_settings`
 * y reconectar el canal Realtime si iOS suspendió el WebSocket en segundo plano.
 */
export function useRealtimeSync() {
  const queryClient = useQueryClient();

  useEffect(() => {
    let channel: RealtimeChannel | null = null;
    let lastResumeTs = 0;

    const createAndSubscribe = () => {
      const next = supabase.channel("homeos_v2_realtime");

      for (const [table, queryKeys] of Object.entries(TABLE_TO_QUERY_KEYS)) {
        next.on(
          "postgres_changes",
          { event: "*", schema: "public", table },
          () => {
            for (const key of queryKeys) {
              queryClient.invalidateQueries({ queryKey: key });
            }
          }
        );
      }

      next.subscribe();
      channel = next;
    };

    const ensureRealtimeAlive = () => {
      const state = channel?.state;
      if (!channel || (state !== "joined" && state !== "joining")) {
        if (channel) {
          supabase.removeChannel(channel);
          channel = null;
        }
        createAndSubscribe();
      }
    };

    const handleResume = () => {
      const now = Date.now();
      // Evita duplicar peticiones cuando visibilitychange + pageshow + focus disparan juntos
      if (now - lastResumeTs < 250) return;
      lastResumeTs = now;

      // Refetch inmediato de app_settings para mostrar tarjeta de regalo en <300ms
      queryClient.refetchQueries({ queryKey: ["app_settings"] });
      // Invalidar claves críticas sincronizadas entre ambos dispositivos
      queryClient.invalidateQueries({ queryKey: ["trip_passes"] });
      queryClient.invalidateQueries({ queryKey: ["trips"] });
      queryClient.invalidateQueries({ queryKey: ["trip_packing_items"] });
      queryClient.invalidateQueries({ queryKey: ["trip_plans"] });
      queryClient.invalidateQueries({ queryKey: ["partner_status"] });
      queryClient.invalidateQueries({ queryKey: ["estados"] });
      queryClient.invalidateQueries({ queryKey: ["recados"] });
      queryClient.invalidateQueries({ queryKey: ["recados", "pending"] });

      // Reconectar canal Realtime si iOS lo cerró en segundo plano
      ensureRealtimeAlive();
    };

    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        handleResume();
      }
    };

    createAndSubscribe();

    document.addEventListener("visibilitychange", onVisibilityChange);
    window.addEventListener("pageshow", handleResume);
    window.addEventListener("focus", handleResume);
    window.addEventListener("online", handleResume);

    return () => {
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.removeEventListener("pageshow", handleResume);
      window.removeEventListener("focus", handleResume);
      window.removeEventListener("online", handleResume);
      if (channel) {
        supabase.removeChannel(channel);
        channel = null;
      }
    };
  }, [queryClient]);
}

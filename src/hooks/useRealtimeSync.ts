import { useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import type { RealtimeChannel } from "@supabase/supabase-js";
import { supabase } from "../lib/supabase";

/**
 * Mapa completo de tablas de Supabase -> `queryKey` prefijos de TanStack Query.
 * Al invalidar un prefijo (ej. `["gastos"]`), TanStack Query invalida y refresca
 * todas las queries activas con ese prefijo (`["gastos", year, month]`, etc.).
 */
const TABLE_TO_QUERY_KEYS: Record<string, readonly (readonly string[])[]> = {
  // Hoy & Configuración
  partner_status: [["partner_status"]],
  app_settings: [["app_settings"]],
  anniversary_steps: [["anniversary_steps"]],

  // Hogar
  compra_items: [["compra_items"]],
  tareas_hogar: [["tareas_hogar"]],
  recados: [["recados"], ["recados", "pending"]],
  menu_semanal: [["menu_semanal"], ["menu_hoy"]],
  recetas: [["recetas"]],
  gastos: [["gastos"]],

  // Nosotros & Viajes
  wishlist_items: [["wishlist_items"]],
  media_galeria: [["media_galeria"], ["recuerdo_hoy"], ["trip_summary_counts"]],
  eventos: [["eventos"], ["next_event"]],
  trips: [["trips"]],
  trip_passes: [["trip_passes"]],
  trip_packing_items: [["trip_packing_items"], ["trip_summary_counts"]],
  trip_plans: [["trip_plans"]],

  // Ocio
  daily_game_scores: [["daily_game_scores"]],
};

/**
 * Suscripción única centralizada a Supabase Realtime para toda la SPA.
 * - Escucha `postgres_changes` (`event: "*"`, `schema: "public"`) en todas las tablas.
 * - Detecta desconexiones silenciosas de WebSocket en iOS PWA (`CHANNEL_ERROR`,
 *   `TIMED_OUT`, `CLOSED`, `!realtime.isConnected()`) y reconecta automáticamente.
 * - Al volver a primer plano (`visibilitychange`, `pageshow`, `focus`, `online`),
 *   invalida todas las queries activas (`refetchType: "active"`) para sincronizar
 *   al instante Hogar, Hoy, Nosotros, Ocio y Viajes.
 */
export function useRealtimeSync() {
  const queryClient = useQueryClient();

  useEffect(() => {
    let channel: RealtimeChannel | null = null;
    let channelSeq = 0;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let isSubscribed = false;
    let hadLostConnection = false;
    let lastResumeTs = 0;
    let lastHiddenAt = 0;
    let disposed = false;

    const clearReconnectTimer = () => {
      if (reconnectTimer !== null) {
        clearTimeout(reconnectTimer);
        reconnectTimer = null;
      }
    };

    const scheduleReconnect = () => {
      if (disposed || reconnectTimer !== null) return;
      if (document.visibilityState === "hidden") return;
      reconnectTimer = setTimeout(() => {
        reconnectTimer = null;
        if (!disposed) {
          createAndSubscribe();
        }
      }, 2500);
    };

    const createAndSubscribe = () => {
      if (disposed) return;
      clearReconnectTimer();

      if (channel) {
        const staleChannel = channel;
        channel = null;
        isSubscribed = false;
        void supabase.removeChannel(staleChannel);
      }

      if (!supabase.realtime.isConnected()) {
        supabase.realtime.connect();
      }

      const topic = `acasa_os_realtime_${++channelSeq}`;
      const next = supabase.channel(topic);

      for (const [table, queryKeys] of Object.entries(TABLE_TO_QUERY_KEYS)) {
        next.on(
          "postgres_changes",
          { event: "*", schema: "public", table },
          () => {
            for (const key of queryKeys) {
              queryClient.invalidateQueries({
                queryKey: [...key],
                refetchType: "active",
              });
            }
          }
        );
      }

      channel = next;

      next.subscribe((status, err) => {
        // Ignora eventos de canales anteriores ya reemplazados
        if (disposed || channel !== next) return;

        if (status === "SUBSCRIBED") {
          isSubscribed = true;
          if (hadLostConnection) {
            hadLostConnection = false;
            queryClient.invalidateQueries({ refetchType: "active" });
          }
          return;
        }

        if (
          status === "CHANNEL_ERROR" ||
          status === "TIMED_OUT" ||
          status === "CLOSED"
        ) {
          isSubscribed = false;
          hadLostConnection = true;
          console.warn("[Realtime] Canal interrumpido, reconectando…", {
            status,
            err,
          });
          scheduleReconnect();
        }
      });
    };

    const ensureRealtimeAlive = (forceReconnect = false) => {
      const socketAlive = supabase.realtime.isConnected();
      const state = channel?.state;
      const healthy =
        !forceReconnect &&
        socketAlive &&
        isSubscribed &&
        Boolean(channel) &&
        (state === "joined" || state === "joining");

      if (!healthy) {
        hadLostConnection = true;
        createAndSubscribe();
      }
    };

    const handleResume = (forceReconnect = false) => {
      const now = Date.now();
      // Evita duplicar ráfagas cuando visibilitychange + pageshow + focus disparan juntos
      if (now - lastResumeTs < 250) return;
      lastResumeTs = now;

      // 1. Refetch inmediato de app_settings (regalo sorpresa / tema de temporada)
      queryClient.refetchQueries({ queryKey: ["app_settings"] });
      // 2. Refresca todas las queries activas en la vista abierta (Hogar, Hoy, Nosotros, Ocio)
      queryClient.invalidateQueries({ refetchType: "active" });
      // 3. Verifica/reconecta el canal Realtime si iOS suspendió el WebSocket
      ensureRealtimeAlive(forceReconnect);
    };

    const onVisibilityChange = () => {
      if (document.visibilityState === "hidden") {
        lastHiddenAt = Date.now();
        return;
      }
      if (document.visibilityState === "visible") {
        // Si iOS mantuvo la app en segundo plano >4s, forzamos reconexión limpia del socket
        const wasHiddenLong =
          lastHiddenAt > 0 && Date.now() - lastHiddenAt > 4000;
        lastHiddenAt = 0;
        handleResume(wasHiddenLong);
      }
    };

    const onPageShow = () => handleResume(true);
    const onFocus = () => handleResume(false);
    const onOnline = () => handleResume(true);

    createAndSubscribe();

    document.addEventListener("visibilitychange", onVisibilityChange);
    window.addEventListener("pageshow", onPageShow);
    window.addEventListener("focus", onFocus);
    window.addEventListener("online", onOnline);

    return () => {
      disposed = true;
      clearReconnectTimer();
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.removeEventListener("pageshow", onPageShow);
      window.removeEventListener("focus", onFocus);
      window.removeEventListener("online", onOnline);
      if (channel) {
        void supabase.removeChannel(channel);
        channel = null;
      }
    };
  }, [queryClient]);
}

import { Navigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { useAppSettings } from "../hooks/useAppSettings";

/**
 * Alias retrocompatible `#/viaje` → `#/viajes/rumania-2027?tab=cartera`
 * con blindaje estricto anti-spoiler para Lily antes de canjear el regalo.
 */
export function ViajePage() {
  const { playerDbName } = useAuth();
  const { settings } = useAppSettings();

  const isAngel = playerDbName === "Angel";
  if (!isAngel && !settings.gift_claimed) {
    return <Navigate to="/" replace />;
  }

  return <Navigate to="/viajes/rumania-2027?tab=cartera" replace />;
}

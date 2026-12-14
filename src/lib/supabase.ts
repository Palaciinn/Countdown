import { createClient } from "@supabase/supabase-js";

export const SUPABASE_URL = "https://bdgivulpjwzlnjgmwazm.supabase.co";
export const SUPABASE_ANON_KEY =
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImJkZ2l2dWxwand6bG5qZ213YXptIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NTM4ODU4OTUsImV4cCI6MjA2OTQ2MTg5NX0.tWxMsaPa_4XHXJhZUpL_QKxxGYrkhCrI_L_qZr9ILsc";

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

export type PlayerKey = "angel" | "lily";
export type PlayerDbName = "Angel" | "Lily";

export function toDbPlayerName(name: string | null | undefined): PlayerDbName | null {
  const n = String(name ?? "").toLowerCase();
  if (n === "angel") return "Angel";
  if (n === "lily") return "Lily";
  return null;
}

export function toPlayerKey(name: string | null | undefined): PlayerKey | null {
  const n = String(name ?? "").toLowerCase();
  if (n === "angel") return "angel";
  if (n === "lily") return "lily";
  return null;
}

/**
 * Resuelve rutas de assets públicos (`fotos/...`, `videos/...`, `icons/...`, `legacy/...`)
 * respetando `base: '/Countdown/'` de Vite.
 */
export function assetUrl(relativePath: string): string {
  const base = import.meta.env.BASE_URL || "/";
  const clean = relativePath.replace(/^(\.\/|\/)/, "");
  return `${base}${clean}`;
}

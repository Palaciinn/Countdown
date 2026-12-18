import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "../lib/supabase";
import {
  extractPhotoDate,
  extractSupabaseErrorMessage,
  MEDIA_GALERIA_BUCKET,
  uploadPhotoToGaleria,
} from "../lib/mediaUpload";
import { compressImageToWebP } from "../components/nosotros/nosotrosTypes";

/**
 * Desbloqueo automático silencioso del Día Especial:
 * Sábado 19 de diciembre de 2026 a las 09:00 CET.
 */
export const ANNIVERSARY_UNLOCK_AT = new Date("2026-12-19T09:00:00+01:00");
export const ANNIVERSARY_UNLOCK_MS = ANNIVERSARY_UNLOCK_AT.getTime();

/**
 * Estado reactivo de desbloqueo del Día Especial:
 * - `true` cuando `now >= ANNIVERSARY_UNLOCK_AT` o cuando `anniversaryStarted === true` (override Admin).
 * - Se actualiza automáticamente al llegar exactamente a las 09:00 y al volver la PWA a primer plano
 *   (`visibilitychange`, `focus`, `pageshow`), sin requerir recarga manual.
 */
export function useAnniversaryUnlocked(anniversaryStarted: boolean): boolean {
  const [nowMs, setNowMs] = useState(() => Date.now());
  const isUnlocked = anniversaryStarted || nowMs >= ANNIVERSARY_UNLOCK_MS;

  useEffect(() => {
    if (isUnlocked) return;

    const refresh = () => setNowMs(Date.now());
    const remaining = Math.max(0, ANNIVERSARY_UNLOCK_MS - Date.now());

    // Timeout exacto hasta las 09:00 (con tope seguro de 32 bits) + intervalo de respaldo
    const exactTimeout =
      remaining <= 2_147_483_647
        ? window.setTimeout(refresh, remaining + 250)
        : null;
    const fallbackInterval = window.setInterval(refresh, 15_000);

    const onVisibility = () => {
      if (document.visibilityState === "visible") refresh();
    };

    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("focus", refresh);
    window.addEventListener("pageshow", refresh);

    return () => {
      if (exactTimeout !== null) window.clearTimeout(exactTimeout);
      window.clearInterval(fallbackInterval);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("focus", refresh);
      window.removeEventListener("pageshow", refresh);
    };
  }, [isUnlocked]);

  return isUnlocked;
}

export type AnniversaryUnlockMode = "instant" | "time" | "manual";

export interface ExtraPlace {
  name: string;
  subtitle: string;
  maps_url: string;
  image_url?: string;
}

export interface AnniversaryStep {
  id: number | string;
  step_number: number;
  title: string;
  message: string;
  unlock_mode: AnniversaryUnlockMode;
  unlock_at: string | null;
  is_manually_unlocked: boolean;
  is_revealed: boolean;
  requires_prev_photo: boolean;
  skip_photo_gate: boolean;
  photo_prompt: string;
  asset_url: string;
  ticket_url: string;
  asset_is_ticket: boolean;
  location_name: string;
  maps_url: string;
  extra_places: ExtraPlace[];
  memory_photo_url: string;
}

export const FALLBACK_STEP3_PLACES: readonly ExtraPlace[] = [
  {
    name: "Marisquería Tony",
    subtitle: "¿Unas coquinas?",
    maps_url: "https://maps.app.goo.gl/yUx3NZ8TZsUwJEYc7",
  },
  {
    name: "CroquetArte",
    subtitle: "¿Probamos las mejores croquetas de Zaragoza?",
    maps_url: "https://maps.app.goo.gl/D2GsCoRRWvTm2M947",
  },
];

type RawRow = Record<string, unknown>;

function normalizeUnlockMode(raw: unknown): AnniversaryUnlockMode {
  if (raw === "instant" || raw === "time" || raw === "manual") return raw;
  return "manual";
}

function normalizeExtraPlaces(raw: unknown): ExtraPlace[] {
  let arr: unknown = raw;
  if (typeof raw === "string") {
    try {
      arr = JSON.parse(raw);
    } catch {
      return [];
    }
  }
  if (!Array.isArray(arr)) return [];
  const result: ExtraPlace[] = [];
  for (const item of arr) {
    if (!item || typeof item !== "object") continue;
    const o = item as Record<string, unknown>;
    const name = String(o.name ?? o.title ?? o.nombre ?? "").trim();
    if (!name) continue;
    const subtitle = String(
      o.subtitle ?? o.description ?? o.tagline ?? o.nota ?? ""
    ).trim();
    const maps_url = String(o.maps_url ?? o.url ?? o.maps ?? "").trim();
    const image_url = String(o.image_url ?? o.image ?? "").trim();
    result.push({
      name,
      subtitle,
      maps_url,
      ...(image_url ? { image_url } : {}),
    });
  }
  return result;
}

function normalizeStep(row: RawRow): AnniversaryStep {
  return {
    id: (row.id as number | string) ?? Number(row.step_number ?? 0),
    step_number: Number(row.step_number ?? 0),
    title: String(row.title ?? ""),
    message: String(row.message ?? ""),
    unlock_mode: normalizeUnlockMode(row.unlock_mode),
    unlock_at: row.unlock_at ? String(row.unlock_at) : null,
    is_manually_unlocked: Boolean(row.is_manually_unlocked),
    is_revealed: Boolean(row.is_revealed),
    requires_prev_photo: Boolean(row.requires_prev_photo),
    skip_photo_gate: Boolean(row.skip_photo_gate),
    photo_prompt: String(row.photo_prompt ?? ""),
    asset_url: String(row.asset_url ?? "").trim(),
    ticket_url: String(row.ticket_url ?? "").trim(),
    asset_is_ticket: Boolean(row.asset_is_ticket),
    location_name: String(row.location_name ?? "").trim(),
    maps_url: String(row.maps_url ?? "").trim(),
    extra_places: normalizeExtraPlaces(row.extra_places),
    memory_photo_url: String(row.memory_photo_url ?? "").trim(),
  };
}

async function fetchAnniversarySteps(): Promise<AnniversaryStep[]> {
  const { data, error } = await supabase
    .from("anniversary_steps")
    .select("*")
    .order("step_number", { ascending: true });

  if (error) {
    console.error("[useAnniversary] Error cargando anniversary_steps:", error);
    throw error;
  }

  return ((data ?? []) as RawRow[]).map(normalizeStep);
}

export type StepUnlockState =
  | "revealed"
  | "ready_to_reveal"
  | "manual_early_ready"
  | "needs_prev_photo"
  | "waiting_time"
  | "waiting_prev_step";

export interface EvaluatedStep {
  step: AnniversaryStep;
  prevStep: AnniversaryStep | null;
  unlockAtMs: number | null;
  isBeforeScheduledTime: boolean;
  prevRevealed: boolean;
  prevPhotoSatisfied: boolean;
  state: StepUnlockState;
}

/**
 * Evalúa el estado exacto de cada regalo (1..8):
 *  - `instant` (Regalo 1): revelado automáticamente en cuanto el día está desbloqueado (09:00 o Angel).
 *  - `time` (Regalos 2, 5, 6 y 7): muestra hora y contador; solo se abre cuando
 *    `now >= unlock_at` (o `is_manually_unlocked` por Angel) + regalo anterior revelado y con foto.
 *  - `manual` (Regalos 3, 4 y 8): muestra siempre hora y contador, y permite a Lily
 *    pulsar "Desbloquear ahora" antes de hora en cuanto el regalo anterior esté revelado
 *    y tenga su foto subida (o `skip_photo_gate`).
 */
export function evaluateAnniversarySteps(
  steps: readonly AnniversaryStep[],
  nowMs: number,
  autoRevealStep1 = true
): EvaluatedStep[] {
  const byNumber = new Map<number, AnniversaryStep>();
  for (const s of steps) byNumber.set(s.step_number, s);

  const isStepEffectivelyRevealed = (s: AnniversaryStep | null): boolean => {
    if (!s) return false;
    if (s.is_revealed) return true;
    return autoRevealStep1 && (s.step_number === 1 || s.unlock_mode === "instant");
  };

  return steps.map((step) => {
    const prevStep =
      step.step_number > 1 ? byNumber.get(step.step_number - 1) ?? null : null;

    const unlockAtMs = step.unlock_at ? new Date(step.unlock_at).getTime() : null;
    const validUnlockMs =
      unlockAtMs !== null && Number.isFinite(unlockAtMs) ? unlockAtMs : null;

    const isBeforeScheduledTime =
      validUnlockMs !== null && nowMs < validUnlockMs;

    const prevRevealed =
      step.step_number === 1 || isStepEffectivelyRevealed(prevStep);

    const prevPhotoSatisfied =
      step.step_number === 1 ||
      !step.requires_prev_photo ||
      step.skip_photo_gate ||
      Boolean(prevStep?.memory_photo_url);

    let state: StepUnlockState;
    if (isStepEffectivelyRevealed(step)) {
      state = "revealed";
    } else if (step.unlock_mode === "instant") {
      state = "ready_to_reveal";
    } else if (step.unlock_mode === "time") {
      // Regalos 2, 5, 6 y 7: estrictamente por horario (salvo override de Angel) + regalo anterior con foto
      const timeReached = !isBeforeScheduledTime || step.is_manually_unlocked;
      if (!timeReached) {
        state = "waiting_time";
      } else if (!prevRevealed) {
        state = "waiting_prev_step";
      } else if (!prevPhotoSatisfied) {
        state = "needs_prev_photo";
      } else {
        state = "ready_to_reveal";
      }
    } else {
      // Regalos 3, 4 y 8 (`manual`): muestran contador, pero Lily puede abrir antes si completó el anterior
      if (!prevRevealed) {
        state = "waiting_prev_step";
      } else if (!prevPhotoSatisfied) {
        state = "needs_prev_photo";
      } else if (isBeforeScheduledTime && !step.is_manually_unlocked) {
        state = "manual_early_ready";
      } else {
        state = "ready_to_reveal";
      }
    }

    return {
      step,
      prevStep,
      unlockAtMs: validUnlockMs,
      isBeforeScheduledTime,
      prevRevealed,
      prevPhotoSatisfied,
      state,
    };
  });
}

export function formatLiveCountdown(diffMs: number): string {
  const abs = Math.max(0, diffMs);
  const totalSec = Math.floor(abs / 1000);
  const days = Math.floor(totalSec / 86400);
  const hours = Math.floor((totalSec % 86400) / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  const hh = String(hours).padStart(2, "0");
  const mm = String(mins).padStart(2, "0");
  const ss = String(secs).padStart(2, "0");
  return days > 0 ? `${days}d ${hh}:${mm}:${ss}` : `${hh}:${mm}:${ss}`;
}

export function formatShortHour(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleTimeString("es-ES", {
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function useAnniversary() {
  const queryClient = useQueryClient();

  const query = useQuery({
    queryKey: ["anniversary_steps"],
    queryFn: fetchAnniversarySteps,
  });

  const steps = query.data ?? [];

  const patchStepCache = (
    stepNumber: number,
    patch: Partial<AnniversaryStep>
  ) => {
    queryClient.setQueryData<AnniversaryStep[]>(
      ["anniversary_steps"],
      (old = []) =>
        old.map((s) =>
          s.step_number === stepNumber ? { ...s, ...patch } : s
        )
    );
  };

  // Revelar un regalo listo ("Descubrir regalo" / "Desbloquear ahora")
  const revealStepMutation = useMutation({
    mutationFn: async (stepNumber: number) => {
      const { error } = await supabase
        .from("anniversary_steps")
        .update({ is_revealed: true })
        .eq("step_number", stepNumber);
      if (error) throw new Error(extractSupabaseErrorMessage(error));
    },
    onMutate: async (stepNumber) => {
      await queryClient.cancelQueries({ queryKey: ["anniversary_steps"] });
      const prev = queryClient.getQueryData<AnniversaryStep[]>([
        "anniversary_steps",
      ]);
      patchStepCache(stepNumber, { is_revealed: true });
      return { prev };
    },
    onError: (_err, _num, ctx) => {
      if (ctx?.prev) {
        queryClient.setQueryData(["anniversary_steps"], ctx.prev);
      }
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ["anniversary_steps"] });
    },
  });

  // Override manual por Angel para paradas con hora
  const manualUnlockMutation = useMutation({
    mutationFn: async (stepNumber: number) => {
      const { error } = await supabase
        .from("anniversary_steps")
        .update({ is_manually_unlocked: true })
        .eq("step_number", stepNumber);
      if (error) throw new Error(extractSupabaseErrorMessage(error));
    },
    onMutate: async (stepNumber) => {
      await queryClient.cancelQueries({ queryKey: ["anniversary_steps"] });
      const prev = queryClient.getQueryData<AnniversaryStep[]>([
        "anniversary_steps",
      ]);
      patchStepCache(stepNumber, { is_manually_unlocked: true });
      return { prev };
    },
    onError: (_err, _num, ctx) => {
      if (ctx?.prev) {
        queryClient.setQueryData(["anniversary_steps"], ctx.prev);
      }
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ["anniversary_steps"] });
    },
  });

  // Salvavidas "Saltar foto" (Angel)
  const toggleSkipPhotoMutation = useMutation({
    mutationFn: async ({
      stepNumber,
      skip,
    }: {
      stepNumber: number;
      skip: boolean;
    }) => {
      const { error } = await supabase
        .from("anniversary_steps")
        .update({ skip_photo_gate: skip })
        .eq("step_number", stepNumber);
      if (error) throw new Error(extractSupabaseErrorMessage(error));
    },
    onMutate: async ({ stepNumber, skip }) => {
      await queryClient.cancelQueries({ queryKey: ["anniversary_steps"] });
      const prev = queryClient.getQueryData<AnniversaryStep[]>([
        "anniversary_steps",
      ]);
      patchStepCache(stepNumber, { skip_photo_gate: skip });
      return { prev };
    },
    onError: (_err, _vars, ctx) => {
      if (ctx?.prev) {
        queryClient.setQueryData(["anniversary_steps"], ctx.prev);
      }
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ["anniversary_steps"] });
    },
  });

  // Subir foto de portada del monumento/lugar -> `asset_url` (WebP optimizado)
  const uploadCoverMutation = useMutation({
    mutationFn: async ({
      step,
      file,
    }: {
      step: AnniversaryStep;
      file: File;
    }): Promise<string> => {
      let payload: Blob | File = file;
      let ext =
        file.name
          .split(".")
          .pop()
          ?.toLowerCase()
          .replace(/[^a-z0-9]/g, "") || "jpg";
      let contentType = file.type || "image/jpeg";

      if (file.type.startsWith("image/")) {
        const compressed = await compressImageToWebP(file, {
          maxWidth: 1600,
          quality: 0.85,
        });
        payload = compressed.blob;
        ext = compressed.ext;
        contentType = compressed.mime;
      }

      const filePath = `aniversario/step-${step.step_number}-cover-${Date.now()}.${ext}`;
      const { error: stErr } = await supabase.storage
        .from(MEDIA_GALERIA_BUCKET)
        .upload(filePath, payload, { contentType, upsert: true });

      if (stErr) {
        console.error("[useAnniversary] Error subiendo portada:", stErr);
        throw new Error(extractSupabaseErrorMessage(stErr));
      }

      const { data: pub } = supabase.storage
        .from(MEDIA_GALERIA_BUCKET)
        .getPublicUrl(filePath);
      const url = `${pub?.publicUrl || ""}?v=${Date.now()}`;

      const { error: dbErr } = await supabase
        .from("anniversary_steps")
        .update({ asset_url: url })
        .eq("step_number", step.step_number);

      if (dbErr) {
        console.error("[useAnniversary] Error guardando asset_url:", dbErr);
        throw new Error(extractSupabaseErrorMessage(dbErr));
      }

      return url;
    },
    onSuccess: (url, { step }) => {
      patchStepCache(step.step_number, { asset_url: url });
      queryClient.invalidateQueries({ queryKey: ["anniversary_steps"] });
    },
  });

  // Subir entrada PNG sin pérdida -> `ticket_url` (nitidez 100% para QR/barras)
  const uploadTicketMutation = useMutation({
    mutationFn: async ({
      step,
      file,
    }: {
      step: AnniversaryStep;
      file: File;
    }): Promise<string> => {
      const ext =
        file.name
          .split(".")
          .pop()
          ?.toLowerCase()
          .replace(/[^a-z0-9]/g, "") || "png";
      const contentType = file.type || "image/png";

      const filePath = `aniversario/step-${step.step_number}-ticket-${Date.now()}.${ext}`;
      const { error: stErr } = await supabase.storage
        .from(MEDIA_GALERIA_BUCKET)
        .upload(filePath, file, { contentType, upsert: true });

      if (stErr) {
        console.error("[useAnniversary] Error subiendo entrada:", stErr);
        throw new Error(extractSupabaseErrorMessage(stErr));
      }

      const { data: pub } = supabase.storage
        .from(MEDIA_GALERIA_BUCKET)
        .getPublicUrl(filePath);
      const url = `${pub?.publicUrl || ""}?v=${Date.now()}`;

      const { error: dbErr } = await supabase
        .from("anniversary_steps")
        .update({ ticket_url: url })
        .eq("step_number", step.step_number);

      if (dbErr) {
        console.error("[useAnniversary] Error guardando ticket_url:", dbErr);
        throw new Error(extractSupabaseErrorMessage(dbErr));
      }

      return url;
    },
    onSuccess: (url, { step }) => {
      patchStepCache(step.step_number, { ticket_url: url });
      queryClient.invalidateQueries({ queryKey: ["anniversary_steps"] });
    },
  });

  // Subir foto a un sitio recomendado dentro de `extra_places` (Parada 3)
  const uploadExtraPlaceImageMutation = useMutation({
    mutationFn: async ({
      step,
      placeIndex,
      file,
    }: {
      step: AnniversaryStep;
      placeIndex: number;
      file: File;
    }): Promise<ExtraPlace[]> => {
      let payload: Blob | File = file;
      let ext =
        file.name
          .split(".")
          .pop()
          ?.toLowerCase()
          .replace(/[^a-z0-9]/g, "") || "jpg";
      let contentType = file.type || "image/jpeg";

      if (file.type.startsWith("image/")) {
        const compressed = await compressImageToWebP(file, {
          maxWidth: 1600,
          quality: 0.85,
        });
        payload = compressed.blob;
        ext = compressed.ext;
        contentType = compressed.mime;
      }

      const filePath = `aniversario/step-${step.step_number}-place-${placeIndex}-${Date.now()}.${ext}`;
      const { error: stErr } = await supabase.storage
        .from(MEDIA_GALERIA_BUCKET)
        .upload(filePath, payload, { contentType, upsert: true });

      if (stErr) {
        console.error("[useAnniversary] Error subiendo foto de sitio:", stErr);
        throw new Error(extractSupabaseErrorMessage(stErr));
      }

      const { data: pub } = supabase.storage
        .from(MEDIA_GALERIA_BUCKET)
        .getPublicUrl(filePath);
      const url = `${pub?.publicUrl || ""}?v=${Date.now()}`;

      const basePlaces: ExtraPlace[] =
        step.extra_places.length > 0
          ? step.extra_places.map((p) => ({ ...p }))
          : FALLBACK_STEP3_PLACES.map((p) => ({ ...p }));

      if (!basePlaces[placeIndex]) {
        throw new Error("Sitio recomendado no encontrado");
      }

      basePlaces[placeIndex] = {
        ...basePlaces[placeIndex],
        image_url: url,
      };

      const { error: dbErr } = await supabase
        .from("anniversary_steps")
        .update({ extra_places: basePlaces })
        .eq("step_number", step.step_number);

      if (dbErr) {
        console.error("[useAnniversary] Error actualizando extra_places:", dbErr);
        throw new Error(extractSupabaseErrorMessage(dbErr));
      }

      return basePlaces;
    },
    onSuccess: (updatedPlaces, { step }) => {
      patchStepCache(step.step_number, { extra_places: updatedPlaces });
      queryClient.invalidateQueries({ queryKey: ["anniversary_steps"] });
    },
  });

  // Subir foto recuerdo de una parada (EXIF + WebP + etiqueta "Aniversario" + pie opcional)
  // Si es Parada 8, además activa `app_settings.gift_unlocked = true`
  const uploadMemoryPhotoMutation = useMutation({
    mutationFn: async ({
      step,
      file,
      author,
      caption = "",
    }: {
      step: AnniversaryStep;
      file: File;
      author: string;
      caption?: string;
    }): Promise<string> => {
      const { date } = await extractPhotoDate(file);
      const uploaded = await uploadPhotoToGaleria({
        file,
        author,
        takenAt: date,
        description: caption.trim(),
        allowEmptyDescription: true,
        ubicacion: step.location_name || "Día Especial",
        etiqueta: "Aniversario",
      });

      const { error: dbErr } = await supabase
        .from("anniversary_steps")
        .update({ memory_photo_url: uploaded.publicUrl })
        .eq("step_number", step.step_number);

      if (dbErr) {
        console.error(
          "[useAnniversary] Error guardando memory_photo_url:",
          dbErr
        );
        throw new Error(extractSupabaseErrorMessage(dbErr));
      }

      if (step.step_number === 8) {
        const { error: giftErr } = await supabase
          .from("app_settings")
          .update({ gift_unlocked: true })
          .eq("id", 1);
        if (giftErr) {
          console.error(
            "[useAnniversary] Error activando gift_unlocked en Parada 8:",
            giftErr
          );
          throw new Error(extractSupabaseErrorMessage(giftErr));
        }
      }

      return uploaded.publicUrl;
    },
    onSuccess: (url, { step }) => {
      patchStepCache(step.step_number, { memory_photo_url: url });
      queryClient.invalidateQueries({ queryKey: ["anniversary_steps"] });
      queryClient.invalidateQueries({ queryKey: ["media_galeria"] });
      queryClient.invalidateQueries({ queryKey: ["recuerdo_hoy"] });
      if (step.step_number === 8) {
        queryClient.invalidateQueries({ queryKey: ["app_settings"] });
      }
    },
  });

  // Resetear Día Especial (Admin):
  // - `app_settings.anniversary_started = false`
  // - Regalos 2–8: `is_revealed = false`, `is_manually_unlocked = false`, `skip_photo_gate = false`, `memory_photo_url = ''`
  // - Regalo 1: limpia `memory_photo_url = ''` (permanece abierto automáticamente al desbloquearse el día)
  // - Conserva intactos `asset_url`, `ticket_url` y `extra_places`
  const resetAnniversaryMutation = useMutation({
    mutationFn: async () => {
      const { error: settingsErr } = await supabase
        .from("app_settings")
        .update({
          anniversary_started: false,
          anniversary_started_at: null,
          anniversary_archived: false,
        })
        .eq("id", 1);

      if (settingsErr) {
        throw new Error(extractSupabaseErrorMessage(settingsErr));
      }

      const { error: step1Err } = await supabase
        .from("anniversary_steps")
        .update({
          is_manually_unlocked: false,
          skip_photo_gate: false,
          memory_photo_url: "",
        })
        .eq("step_number", 1);

      if (step1Err) {
        throw new Error(extractSupabaseErrorMessage(step1Err));
      }

      const { error: stepsErr } = await supabase
        .from("anniversary_steps")
        .update({
          is_manually_unlocked: false,
          is_revealed: false,
          skip_photo_gate: false,
          memory_photo_url: "",
        })
        .gte("step_number", 2);

      if (stepsErr) {
        throw new Error(extractSupabaseErrorMessage(stepsErr));
      }
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ["app_settings"] });
      queryClient.invalidateQueries({ queryKey: ["anniversary_steps"] });
    },
  });

  return {
    steps,
    isLoading: query.isLoading,
    revealStep: revealStepMutation.mutateAsync,
    isRevealing: revealStepMutation.isPending,
    manualUnlockStep: manualUnlockMutation.mutateAsync,
    isUnlocking: manualUnlockMutation.isPending,
    toggleSkipPhotoGate: toggleSkipPhotoMutation.mutateAsync,
    uploadStepCover: uploadCoverMutation.mutateAsync,
    uploadStepTicket: uploadTicketMutation.mutateAsync,
    uploadExtraPlaceImage: uploadExtraPlaceImageMutation.mutateAsync,
    uploadStepMemoryPhoto: uploadMemoryPhotoMutation.mutateAsync,
    isUploadingMemory: uploadMemoryPhotoMutation.isPending,
    resetAnniversary: resetAnniversaryMutation.mutateAsync,
    isResetting: resetAnniversaryMutation.isPending,
  };
}

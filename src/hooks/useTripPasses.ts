import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "../lib/supabase";

export type TripLegKey =
  | "iryo_ida"
  | "vuelo_ida"
  | "vuelo_vuelta"
  | "iryo_vuelta";

export type RawTripPassRow = Record<string, unknown>;

export interface TripPass {
  id: string | number;
  trip_id: string;
  legKey: TripLegKey | string;
  sortOrder: number;
  title: string;
  carrier: string;
  transportType: "train" | "flight";
  originCode: string;
  originCity: string;
  destinationCode: string;
  destinationCity: string;
  departure_date: string;
  departure_time: string;
  arrival_time: string;
  ref_code: string;
  details: string;
  isLocked: boolean;
  unlockNote: string;
  documentUrl: string | null;
  pkpassUrl: string | null;
}

export interface TripPassEditInput {
  departure_date?: string;
  departure_time?: string;
  arrival_time?: string;
  ref_code?: string;
  details?: string;
  is_locked?: boolean;
  unlock_note?: string;
}

const LEG_ORDER: readonly TripLegKey[] = [
  "iryo_ida",
  "vuelo_ida",
  "vuelo_vuelta",
  "iryo_vuelta",
];

const LEG_DEFAULTS: Record<
  TripLegKey,
  {
    sortOrder: number;
    title: string;
    carrier: string;
    transportType: "train" | "flight";
    originCode: string;
    originCity: string;
    destinationCode: string;
    destinationCity: string;
    departure_date: string;
  }
> = {
  iryo_ida: {
    sortOrder: 1,
    title: "Iryo Ida",
    carrier: "iryo",
    transportType: "train",
    originCode: "ZAZ",
    originCity: "Zaragoza",
    destinationCode: "MAD",
    destinationCity: "Madrid",
    departure_date: "28 dic 2026",
  },
  vuelo_ida: {
    sortOrder: 2,
    title: "Wizz Air Ida",
    carrier: "Wizz Air",
    transportType: "flight",
    originCode: "MAD",
    originCity: "Madrid",
    destinationCode: "OTP",
    destinationCity: "Bucarest",
    departure_date: "28 dic 2026",
  },
  vuelo_vuelta: {
    sortOrder: 3,
    title: "Wizz Air Vuelta",
    carrier: "Wizz Air",
    transportType: "flight",
    originCode: "OTP",
    originCity: "Bucarest",
    destinationCode: "MAD",
    destinationCity: "Madrid",
    departure_date: "7 ene 2027",
  },
  iryo_vuelta: {
    sortOrder: 4,
    title: "Iryo Vuelta",
    carrier: "iryo",
    transportType: "train",
    originCode: "MAD",
    originCity: "Madrid",
    destinationCode: "ZAZ",
    destinationCity: "Zaragoza",
    departure_date: "7 ene 2027",
  },
};

function firstString(
  raw: RawTripPassRow,
  keys: readonly string[],
  fallback = ""
): string {
  for (const k of keys) {
    const val = raw[k];
    if (typeof val === "string" && val.trim().length > 0) {
      return val.trim();
    }
    if (typeof val === "number" && Number.isFinite(val)) {
      return String(val);
    }
  }
  return fallback;
}

function detectLegKey(raw: RawTripPassRow): TripLegKey | string {
  const candidates = [
    raw.id,
    raw.slug,
    raw.leg_key,
    raw.pass_key,
    raw.key,
    raw.code,
  ];
  for (const c of candidates) {
    const s = String(c ?? "").trim().toLowerCase();
    if (
      s === "iryo_ida" ||
      s === "vuelo_ida" ||
      s === "vuelo_vuelta" ||
      s === "iryo_vuelta"
    ) {
      return s;
    }
  }
  return String(raw.id ?? raw.slug ?? "tramo");
}

function normalizeTripPass(raw: RawTripPassRow, idx = 0): TripPass {
  const legKey = detectLegKey(raw);
  const defaults =
    LEG_DEFAULTS[legKey as TripLegKey] ?? {
      sortOrder: idx + 1,
      title: `Tramo ${idx + 1}`,
      carrier: "Transporte",
      transportType: "flight" as const,
      originCode: "ORG",
      originCity: "Origen",
      destinationCode: "DST",
      destinationCity: "Destino",
      departure_date: "",
    };

  const id = (raw.id as string | number) ?? legKey;

  const rawOrder = Number(
    raw.sort_order ?? raw.orden ?? raw.order_index ?? raw.position
  );
  const sortOrder = Number.isFinite(rawOrder) ? rawOrder : defaults.sortOrder;

  const rawType = firstString(raw, [
    "transport_type",
    "type",
    "tipo",
    "mode",
  ]).toLowerCase();
  const transportType: "train" | "flight" =
    rawType.includes("train") ||
    rawType.includes("tren") ||
    rawType.includes("iryo")
      ? "train"
      : rawType.includes("flight") ||
        rawType.includes("vuelo") ||
        rawType.includes("plane")
      ? "flight"
      : defaults.transportType;

  return {
    id,
    trip_id: firstString(raw, ["trip_id"], "rumania-2027"),
    legKey,
    sortOrder,
    title: firstString(
      raw,
      ["title", "titulo", "name", "nombre", "label"],
      defaults.title
    ),
    carrier: firstString(
      raw,
      ["carrier", "provider", "airline", "operador", "compania", "company"],
      defaults.carrier
    ),
    transportType,
    originCode: firstString(
      raw,
      ["origin_code", "from_code", "origen_code", "codigo_origen"],
      defaults.originCode
    ).toUpperCase(),
    originCity: firstString(
      raw,
      ["origin_city", "origin", "origen", "from_city"],
      defaults.originCity
    ),
    destinationCode: firstString(
      raw,
      ["destination_code", "dest_code", "to_code", "destino_code"],
      defaults.destinationCode
    ).toUpperCase(),
    destinationCity: firstString(
      raw,
      ["destination_city", "destination", "destino", "to_city"],
      defaults.destinationCity
    ),
    departure_date: firstString(
      raw,
      ["departure_date", "travel_date", "date_label", "fecha"],
      defaults.departure_date
    ),
    departure_time: firstString(raw, [
      "departure_time",
      "time_label",
      "horario",
      "hora_salida",
    ]),
    arrival_time: firstString(raw, ["arrival_time", "hora_llegada"]),
    ref_code: firstString(raw, ["ref_code", "locator", "localizador"]),
    details: firstString(raw, ["details", "notes", "notas", "seat_info"]),
    isLocked: Boolean(raw.is_locked),
    unlockNote: firstString(
      raw,
      ["unlock_note", "locked_note"],
      "Check-in y tarjeta disponibles 24h antes"
    ),
    documentUrl:
      typeof raw.document_url === "string" && raw.document_url.trim()
        ? raw.document_url.trim()
        : null,
    pkpassUrl:
      typeof raw.pkpass_url === "string" && raw.pkpass_url.trim()
        ? raw.pkpass_url.trim()
        : null,
  };
}

function sortPasses(rows: TripPass[]): TripPass[] {
  return [...rows].sort((a, b) => {
    if (a.sortOrder !== b.sortOrder) return a.sortOrder - b.sortOrder;
    const ia = LEG_ORDER.indexOf(a.legKey as TripLegKey);
    const ib = LEG_ORDER.indexOf(b.legKey as TripLegKey);
    return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
  });
}

export function isImageDocumentUrl(url: string | null | undefined): boolean {
  if (!url) return false;
  const clean = url.split("?")[0].toLowerCase();
  return /\.(png|jpe?g|webp|gif|avif|heic)$/.test(clean);
}

function inferDocumentMimeAndExt(file: File): { mime: string; ext: string } {
  const lowerName = file.name.toLowerCase();
  const extFromName =
    lowerName.split(".").pop()?.replace(/[^a-z0-9]/g, "") || "";
  if (file.type === "application/pdf" || extFromName === "pdf") {
    return { mime: "application/pdf", ext: "pdf" };
  }
  if (file.type === "image/png" || extFromName === "png") {
    return { mime: "image/png", ext: "png" };
  }
  if (file.type === "image/webp" || extFromName === "webp") {
    return { mime: "image/webp", ext: "webp" };
  }
  if (
    file.type === "image/jpeg" ||
    extFromName === "jpg" ||
    extFromName === "jpeg"
  ) {
    return { mime: "image/jpeg", ext: "jpg" };
  }
  return {
    mime: file.type || "application/octet-stream",
    ext: extFromName || "bin",
  };
}

async function fetchTripPasses(): Promise<TripPass[]> {
  const { data, error } = await supabase.from("trip_passes").select("*");
  if (error) throw error;
  return sortPasses(
    ((data ?? []) as RawTripPassRow[]).map((r, i) => normalizeTripPass(r, i))
  );
}

export function useTripPasses(tripId?: string) {
  const queryClient = useQueryClient();

  const query = useQuery({
    queryKey: ["trip_passes"],
    queryFn: fetchTripPasses,
    staleTime: 30_000,
  });

  const allPasses = query.data ?? [];
  const filteredPasses = tripId
    ? allPasses.filter((p) => p.trip_id === tripId)
    : allPasses;

  const patchCacheRow = (updated: TripPass) => {
    queryClient.setQueryData<TripPass[]>(["trip_passes"], (old = []) =>
      sortPasses(
        old.map((row) =>
          String(row.id) === String(updated.id) ? updated : row
        )
      )
    );
  };

  // Editar tramo en Supabase usando los nombres exactos de columna
  const updatePassMutation = useMutation({
    mutationFn: async ({
      pass,
      input,
    }: {
      pass: TripPass;
      input: TripPassEditInput;
    }): Promise<TripPass> => {
      const patch: Record<string, unknown> = {};

      if (input.departure_date !== undefined) {
        patch.departure_date = input.departure_date.trim();
      }
      if (input.departure_time !== undefined) {
        patch.departure_time = input.departure_time.trim();
      }
      if (input.arrival_time !== undefined) {
        patch.arrival_time = input.arrival_time.trim();
      }
      if (input.ref_code !== undefined) {
        patch.ref_code = input.ref_code.trim().toUpperCase();
      }
      if (input.details !== undefined) {
        patch.details = input.details.trim();
      }
      if (input.is_locked !== undefined) {
        patch.is_locked = input.is_locked;
      }
      if (input.unlock_note !== undefined) {
        patch.unlock_note = input.unlock_note.trim();
      }

      const { data, error } = await supabase
        .from("trip_passes")
        .update(patch)
        .eq("id", pass.id)
        .select()
        .single();

      if (error) throw error;
      return normalizeTripPass(data as RawTripPassRow);
    },
    onSuccess: (updated) => {
      patchCacheRow(updated);
      queryClient.invalidateQueries({ queryKey: ["trip_passes"] });
    },
  });

  // Subir documento PDF o imagen al bucket `viaje`
  const uploadDocumentMutation = useMutation({
    mutationFn: async ({
      pass,
      file,
    }: {
      pass: TripPass;
      file: File;
    }): Promise<TripPass> => {
      const { mime, ext } = inferDocumentMimeAndExt(file);
      const storagePath = `${pass.legKey}/billete.${ext}`;

      const { error: uploadErr } = await supabase.storage
        .from("viaje")
        .upload(storagePath, file, {
          contentType: mime,
          upsert: true,
        });
      if (uploadErr) throw uploadErr;

      const { data: pub } = supabase.storage
        .from("viaje")
        .getPublicUrl(storagePath);
      const publicUrl = `${pub.publicUrl}?v=${Date.now()}`;

      const { data, error: dbErr } = await supabase
        .from("trip_passes")
        .update({ document_url: publicUrl })
        .eq("id", pass.id)
        .select()
        .single();
      if (dbErr) throw dbErr;

      return normalizeTripPass(data as RawTripPassRow);
    },
    onSuccess: (updated) => {
      patchCacheRow(updated);
      queryClient.invalidateQueries({ queryKey: ["trip_passes"] });
    },
  });

  // Subir archivo Apple Wallet `.pkpass` forzando `application/vnd.apple.pkpass` + cache-buster
  const uploadPkpassMutation = useMutation({
    mutationFn: async ({
      pass,
      file,
    }: {
      pass: TripPass;
      file: File;
    }): Promise<TripPass> => {
      const storagePath = `${pass.legKey}/pass.pkpass`;

      const { error: uploadErr } = await supabase.storage
        .from("viaje")
        .upload(storagePath, file, {
          contentType: "application/vnd.apple.pkpass",
          upsert: true,
        });
      if (uploadErr) throw uploadErr;

      const { data: pub } = supabase.storage
        .from("viaje")
        .getPublicUrl(storagePath);
      const publicUrl = `${pub.publicUrl}?v=${Date.now()}`;

      const { data, error: dbErr } = await supabase
        .from("trip_passes")
        .update({ pkpass_url: publicUrl })
        .eq("id", pass.id)
        .select()
        .single();
      if (dbErr) throw dbErr;

      return normalizeTripPass(data as RawTripPassRow);
    },
    onSuccess: (updated) => {
      patchCacheRow(updated);
      queryClient.invalidateQueries({ queryKey: ["trip_passes"] });
    },
  });

  return {
    passes: filteredPasses,
    allPasses,
    isLoading: query.isLoading,
    updatePass: updatePassMutation.mutateAsync,
    isUpdatingPass: updatePassMutation.isPending,
    uploadDocument: uploadDocumentMutation.mutateAsync,
    isUploadingDocument: uploadDocumentMutation.isPending,
    uploadPkpass: uploadPkpassMutation.mutateAsync,
    isUploadingPkpass: uploadPkpassMutation.isPending,
  };
}

import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowRight,
  Check,
  ChevronRight,
  Clock,
  Dices,
  EyeOff,
  Gift,
  Heart,
  LogIn,
  LogOut,
  MessageSquareHeart,
  Moon,
  Plane,
  Play,
  Plus,
  RefreshCw,
  SlidersHorizontal,
  Sparkles,
  Sun,
  UtensilsCrossed,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "../context/AuthContext";
import { useTheme } from "../context/ThemeContext";
import { useAppSettings } from "../hooks/useAppSettings";
import {
  evaluateAnniversarySteps,
  formatLiveCountdown,
  useAnniversary,
  useAnniversaryUnlocked,
} from "../hooks/useAnniversary";
import {
  getBannerIconConfig,
  resolveBannerVisual,
} from "../lib/bannerPresets";
import { HigDrawer } from "../components/HigDrawer";
import { AdminDrawer } from "../components/AdminDrawer";
import {
  getEventIconConfig,
  type EventIconId,
} from "../components/nosotros/nosotrosTypes";
import {
  assetUrl,
  supabase,
  toDbPlayerName,
  type PlayerDbName,
} from "../lib/supabase";
import {
  APP_VERSION,
  COUPLE_PHRASES,
  FIXED_BIRTHDAYS,
  FORMSPREE_URL,
  getLocalDateKey,
  getNextAnnualDateMs,
  getTodayIsoDay,
  MILESTONES,
  MOOD_PRESETS,
  TOTAL_MOOD_VIDEOS,
} from "../lib/constants";

// ============================================================================
// Tipos de datos (esquema Supabase intacto)
// ============================================================================
interface PartnerStatusRow {
  player_name: PlayerDbName;
  mood_emoji: string;
  mood_label: string;
  video_index: number | null;
  updated_at: string | null;
}

interface NextEventData {
  id: string | number;
  titulo: string;
  fechaMs: number;
  fijo: boolean;
  icono: EventIconId;
}

interface MenuHoyData {
  comida: string;
  cena: string;
}

interface RecuerdoHoyData {
  id: string | number;
  publicUrl: string;
  description: string;
  created_at: string | null;
}

interface RecadoRow {
  id: number;
  nombre: string;
  texto: string;
  completado: boolean;
}

// ============================================================================
// Helpers puros
// ============================================================================
const STATUS_CACHE_KEY = "homeos:partner_status_cache";

const DEFAULT_STATUSES: Record<PlayerDbName, PartnerStatusRow> = {
  Angel: {
    player_name: "Angel",
    mood_emoji: "✨",
    mood_label: "Disponible",
    video_index: null,
    updated_at: null,
  },
  Lily: {
    player_name: "Lily",
    mood_emoji: "🌸",
    mood_label: "Disponible",
    video_index: null,
    updated_at: null,
  },
};

function readCachedStatuses(): Record<PlayerDbName, PartnerStatusRow> {
  try {
    const raw = localStorage.getItem(STATUS_CACHE_KEY);
    if (!raw) return DEFAULT_STATUSES;
    const parsed = JSON.parse(raw) as Partial<Record<PlayerDbName, PartnerStatusRow>>;
    return {
      Angel: { ...DEFAULT_STATUSES.Angel, ...parsed.Angel },
      Lily: { ...DEFAULT_STATUSES.Lily, ...parsed.Lily },
    };
  } catch {
    return DEFAULT_STATUSES;
  }
}

function getAvatarForPlayer(key: string): string {
  const lower = key.toLowerCase();
  try {
    const saved = localStorage.getItem(`user:${lower}:avatar`);
    if (saved) return saved;
  } catch {}
  return assetUrl(lower === "lily" ? "fotos/2.png" : "fotos/1.png");
}

function formatRelativeTime(isoString: string | null): string {
  if (!isoString) return "Sin actualizar";
  const ts = new Date(isoString).getTime();
  if (!Number.isFinite(ts)) return "";
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return "Ahora";
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `Hace ${diffMin} min`;
  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) return `Hace ${diffHours} h`;
  const diffDays = Math.floor(diffHours / 24);
  return diffDays === 1 ? "Ayer" : `Hace ${diffDays} d`;
}

function splitDuration(ms: number) {
  const abs = Math.max(0, Math.abs(ms));
  return {
    days: Math.floor(abs / 86_400_000),
    hours: Math.floor((abs % 86_400_000) / 3_600_000),
    minutes: Math.floor((abs % 3_600_000) / 60_000),
    seconds: Math.floor((abs % 60_000) / 1_000),
  };
}

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function getDailySeedHash(date = new Date()): number {
  const key = getLocalDateKey(date);
  let hash = 2166136261;
  for (let i = 0; i < key.length; i++) {
    hash ^= key.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

// ============================================================================
// Consultas TanStack Query
// ============================================================================
async function fetchPartnerStatuses(): Promise<Record<PlayerDbName, PartnerStatusRow>> {
  const map: Record<PlayerDbName, PartnerStatusRow> = {
    Angel: { ...DEFAULT_STATUSES.Angel },
    Lily: { ...DEFAULT_STATUSES.Lily },
  };

  const { data, error } = await supabase.from("partner_status").select("*");
  if (error) {
    return readCachedStatuses();
  }

  for (const row of data ?? []) {
    const key = toDbPlayerName(row.player_name);
    if (!key) continue;
    const vidNum = Number(row.video_index);
    map[key] = {
      player_name: key,
      mood_emoji: row.mood_emoji || (key === "Lily" ? "🌸" : "✨"),
      mood_label: row.mood_label || "Disponible",
      video_index: Number.isInteger(vidNum) && vidNum >= 1 ? vidNum : null,
      updated_at: row.updated_at || null,
    };
  }

  try {
    localStorage.setItem(STATUS_CACHE_KEY, JSON.stringify(map));
  } catch {}

  return map;
}

async function fetchNextEvent(): Promise<NextEventData | null> {
  const nowMs = Date.now();
  const candidates: NextEventData[] = FIXED_BIRTHDAYS.map((b) => ({
    id: b.id,
    titulo: b.titulo,
    fechaMs: getNextAnnualDateMs(b.month, b.day),
    fijo: true,
    icono: "cake",
  }));

  try {
    const { data, error } = await supabase
      .from("eventos")
      .select("*")
      .order("fecha", { ascending: true });

    if (!error && Array.isArray(data)) {
      for (const ev of data) {
        let ms = Number(ev.fecha);
        if (!Number.isFinite(ms)) continue;
        if (ev.fijo && ms <= nowMs) {
          const d = new Date(ms);
          ms = getNextAnnualDateMs(d.getMonth(), d.getDate());
        }
        if (ms > nowMs) {
          candidates.push({
            id: ev.id,
            titulo: ev.titulo,
            fechaMs: ms,
            fijo: Boolean(ev.fijo),
            icono: getEventIconConfig(ev.icono, "calendar").id,
          });
        }
      }
    }
  } catch {}

  candidates.sort((a, b) => a.fechaMs - b.fechaMs);
  return candidates[0] ?? null;
}

async function fetchMenuHoy(): Promise<MenuHoyData> {
  const todayIso = getTodayIsoDay();
  const { data, error } = await supabase
    .from("menu_semanal")
    .select("tipo, plato")
    .eq("dia_semana", todayIso);

  if (error || !Array.isArray(data)) return { comida: "", cena: "" };
  return {
    comida: data.find((r) => r.tipo === "comida")?.plato?.trim() || "",
    cena: data.find((r) => r.tipo === "cena")?.plato?.trim() || "",
  };
}

async function fetchRecuerdoHoy(
  allowLockedTripPhotos: boolean
): Promise<RecuerdoHoyData | null> {
  const { data, error } = await supabase
    .from("media_galeria")
    .select("id, file_path, file_type, description, created_at, trip_id")
    .eq("file_type", "image")
    .order("id", { ascending: true });

  if (error || !Array.isArray(data) || data.length === 0) return null;

  const eligible = allowLockedTripPhotos
    ? data
    : data.filter((item) => item.trip_id !== "rumania-2027");
  if (eligible.length === 0) return null;

  const idx = getDailySeedHash() % eligible.length;
  const item = eligible[idx];
  const { data: pub } = supabase.storage.from("galeria").getPublicUrl(item.file_path);
  if (!pub?.publicUrl) return null;

  return {
    id: item.id,
    publicUrl: pub.publicUrl,
    description: item.description?.trim() || "Vuelve a ver este momento",
    created_at: item.created_at ?? null,
  };
}

async function fetchPendingRecados(): Promise<RecadoRow[]> {
  const { data, error } = await supabase
    .from("recados")
    .select("*")
    .eq("completado", false)
    .order("id", { ascending: true });

  if (error) throw error;
  return (data as RecadoRow[]) ?? [];
}

// ============================================================================
// Componente Principal: HoyPage
// ============================================================================
export function HoyPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { playerKey, playerDbName, isAuthenticated, logout } = useAuth();
  const { theme, setTheme } = useTheme();
  const { settings } = useAppSettings();
  const isAdmin = playerDbName === "Angel";
  const [adminOpen, setAdminOpen] = useState(false);

  // Reloj vivo sincronizado al segundo
  const [nowMs, setNowMs] = useState(() => Date.now());
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const tick = () => {
      const now = Date.now();
      setNowMs(now);
      timer = setTimeout(tick, 1000 - (now % 1000) + 15);
    };
    tick();
    return () => clearTimeout(timer);
  }, []);

  // Queries en paralelo con TanStack Query
  const { data: statuses = DEFAULT_STATUSES } = useQuery({
    queryKey: ["partner_status"],
    queryFn: fetchPartnerStatuses,
    initialData: readCachedStatuses,
  });

  const { data: nextEvent } = useQuery({
    queryKey: ["next_event"],
    queryFn: fetchNextEvent,
  });

  const { data: menuHoy } = useQuery({
    queryKey: ["menu_hoy", getTodayIsoDay()],
    queryFn: fetchMenuHoy,
  });

  const allowLockedTripPhotos = isAdmin || settings.gift_claimed;
  const { data: recuerdoHoy } = useQuery({
    queryKey: ["recuerdo_hoy", getLocalDateKey(), allowLockedTripPhotos],
    queryFn: () => fetchRecuerdoHoy(allowLockedTripPhotos),
  });

  const { data: recados = [] } = useQuery({
    queryKey: ["recados", "pending"],
    queryFn: fetchPendingRecados,
  });

  const { steps: anniversarySteps } = useAnniversary();
  const isAnniversaryUnlocked = useAnniversaryUnlocked(
    settings.anniversary_started
  );
  const showAnniversaryCard =
    !settings.anniversary_archived && (isAdmin || isAnniversaryUnlocked);
  const anniversarySummary = useMemo(() => {
    if (!showAnniversaryCard) return null;
    const evaluated = evaluateAnniversarySteps(
      anniversarySteps,
      nowMs,
      isAnniversaryUnlocked || isAdmin
    );
    const total = evaluated.length || 8;
    const revealedCount = evaluated.filter((e) => e.state === "revealed").length;
    const readyStep = evaluated.find(
      (e) => e.state === "ready_to_reveal" || e.state === "manual_early_ready"
    );
    const needsPhotoStep = evaluated.find((e) => e.state === "needs_prev_photo");
    const nextTimedStep = evaluated.find(
      (e) => !e.step.is_revealed && e.isBeforeScheduledTime && e.unlockAtMs !== null
    );

    const progressPct = Math.round((revealedCount / total) * 100);
    let statusLine = `${revealedCount} de ${total} regalos descubiertos`;

    if (!isAnniversaryUnlocked) {
      statusLine = `${total} regalos preparados`;
    } else if (readyStep) {
      statusLine = `Regalo ${readyStep.step.step_number} listo para abrir`;
    } else if (needsPhotoStep) {
      statusLine = `Sube la foto del regalo ${needsPhotoStep.step.step_number - 1} para abrir el ${needsPhotoStep.step.step_number}`;
    } else if (nextTimedStep && nextTimedStep.unlockAtMs !== null) {
      statusLine = `Próximo regalo en ${formatLiveCountdown(
        nextTimedStep.unlockAtMs - nowMs
      )}`;
    } else if (revealedCount >= total && total > 0) {
      statusLine = `¡Los ${total} regalos descubiertos!`;
    }

    const ctaLabel =
      isAnniversaryUnlocked && revealedCount > 1
        ? "Continuar nuestro día"
        : "Entrar a nuestro día";

    return {
      revealedCount,
      total,
      progressPct,
      statusLine,
      ctaLabel,
      hasCountdown: Boolean(
        isAnniversaryUnlocked &&
          !readyStep &&
          !needsPhotoStep &&
          nextTimedStep &&
          nextTimedStep.unlockAtMs !== null
      ),
    };
  }, [showAnniversaryCard, anniversarySteps, nowMs, isAnniversaryUnlocked, isAdmin]);

  // Carrusel contador (Vista 1 / Vista 2)
  const carouselRef = useRef<HTMLDivElement>(null);
  const [activeSlide, setActiveSlide] = useState(0);
  const [primaryMilestone, setPrimaryMilestone] = useState<"together" | "living">("together");

  const handleCarouselScroll = () => {
    const el = carouselRef.current;
    if (!el || el.clientWidth === 0) return;
    setActiveSlide(Math.round(el.scrollLeft / el.clientWidth));
  };

  const scrollToSlide = (idx: number) => {
    const el = carouselRef.current;
    if (!el) return;
    el.scrollTo({ left: idx * el.clientWidth, behavior: "smooth" });
  };

  // Frase rotativa (esencia original)
  const [phraseIdx, setPhraseIdx] = useState(() =>
    Math.floor(Math.random() * COUPLE_PHRASES.length)
  );
  const nextPhrase = () => {
    setPhraseIdx((prev) => {
      let n = Math.floor(Math.random() * COUPLE_PHRASES.length);
      if (n === prev) n = (prev + 1) % COUPLE_PHRASES.length;
      return n;
    });
  };
  useEffect(() => {
    const id = setInterval(nextPhrase, 60_000);
    return () => clearInterval(id);
  }, []);

  // Filtro de recados
  const [recadoFilter, setRecadoFilter] = useState<"all" | "Angel" | "Lily">("all");
  const [completingIds, setCompletingIds] = useState<Set<number>>(() => new Set());

  const filteredRecados = useMemo(() => {
    if (recadoFilter === "all") return recados;
    return recados.filter((r) => r.nombre === recadoFilter);
  }, [recados, recadoFilter]);

  // Drawers
  const [profileOpen, setProfileOpen] = useState(false);
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const [moodOpen, setMoodOpen] = useState(false);
  const [partnerViewerName, setPartnerViewerName] = useState<PlayerDbName | null>(null);
  const [addRecadoOpen, setAddRecadoOpen] = useState(false);

  // Estado del Drawer de Mood personal
  const [draftEmoji, setDraftEmoji] = useState("🏠");
  const [draftLabel, setDraftLabel] = useState("");
  const [draftVideo, setDraftVideo] = useState<number | null>(null);

  const openMyMoodDrawer = (name: PlayerDbName) => {
    const current = statuses[name];
    setDraftEmoji(current?.mood_emoji || "🏠");
    setDraftLabel(current?.mood_label || "");
    setDraftVideo(current?.video_index ?? null);
    setMoodOpen(true);
  };

  const saveMoodMutation = useMutation({
    mutationFn: async () => {
      if (!playerDbName) throw new Error("Inicia sesión para actualizar tu estado");
      const payload: PartnerStatusRow = {
        player_name: playerDbName,
        mood_emoji: draftEmoji,
        mood_label: draftLabel.trim() || "Disponible",
        video_index: draftVideo,
        updated_at: new Date().toISOString(),
      };

      const { error: upsertErr } = await supabase
        .from("partner_status")
        .upsert(payload, { onConflict: "player_name" });

      if (upsertErr) {
        const { data: existing } = await supabase
          .from("partner_status")
          .select("player_name")
          .eq("player_name", playerDbName)
          .maybeSingle();

        if (existing) {
          const { error: updErr } = await supabase
            .from("partner_status")
            .update({
              mood_emoji: payload.mood_emoji,
              mood_label: payload.mood_label,
              video_index: payload.video_index,
              updated_at: payload.updated_at,
            })
            .eq("player_name", playerDbName);
          if (updErr) throw updErr;
        } else {
          const { error: insErr } = await supabase.from("partner_status").insert(payload);
          if (insErr) throw insErr;
        }
      }
      return payload;
    },
    onSuccess: (payload) => {
      queryClient.setQueryData<Record<PlayerDbName, PartnerStatusRow>>(
        ["partner_status"],
        (prev) => {
          const next = { ...(prev ?? DEFAULT_STATUSES), [payload.player_name]: payload };
          try {
            localStorage.setItem(STATUS_CACHE_KEY, JSON.stringify(next));
          } catch {}
          return next;
        }
      );
      setMoodOpen(false);
      toast.success("Estado actualizado");
    },
    onError: () => {
      toast.error("No se pudo guardar el estado");
    },
  });

  // Mutaciones de Recados
  const completeRecadoMutation = useMutation({
    mutationFn: async (id: number) => {
      const { error } = await supabase
        .from("recados")
        .update({ completado: true })
        .eq("id", id);
      if (error) throw error;
      return id;
    },
    onMutate: (id) => {
      setCompletingIds((prev) => new Set(prev).add(id));
    },
    onSuccess: (id) => {
      toast.success("Pendiente completado");
      setTimeout(() => {
        queryClient.setQueryData<RecadoRow[]>(["recados", "pending"], (prev) =>
          (prev ?? []).filter((r) => r.id !== id)
        );
        setCompletingIds((prev) => {
          const next = new Set(prev);
          next.delete(id);
          return next;
        });
      }, 280);
    },
    onError: (_err, id) => {
      setCompletingIds((prev) => {
        const next = new Set(prev);
        next.delete(id);
        return next;
      });
      toast.error("No se pudo actualizar el pendiente");
    },
  });

  const [newRecadoOwner, setNewRecadoOwner] = useState<PlayerDbName>("Angel");
  const [newRecadoText, setNewRecadoText] = useState("");

  const createRecadoMutation = useMutation({
    mutationFn: async ({ nombre, texto }: { nombre: PlayerDbName; texto: string }) => {
      const { data, error } = await supabase
        .from("recados")
        .insert([{ nombre, texto, completado: false }])
        .select()
        .single();
      if (error) throw error;
      return data as RecadoRow;
    },
    onSuccess: (created) => {
      queryClient.setQueryData<RecadoRow[]>(["recados", "pending"], (prev) => [
        ...(prev ?? []),
        created,
      ]);
      setNewRecadoText("");
      setAddRecadoOpen(false);
      toast.success("Pendiente añadido");
    },
    onError: () => {
      toast.error("No se pudo guardar el pendiente");
    },
  });

  // Feedback form (Formspree)
  const [fbCategory, setFbCategory] = useState("idea");
  const [fbMessage, setFbMessage] = useState("");
  const [fbSending, setFbSending] = useState(false);

  const handleFeedbackSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!fbMessage.trim()) return;
    setFbSending(true);
    try {
      const formData = new FormData();
      formData.append("name", playerDbName ?? "Invitado");
      formData.append("category", fbCategory);
      formData.append("message", fbMessage.trim());

      const res = await fetch(FORMSPREE_URL, {
        method: "POST",
        body: formData,
        headers: { Accept: "application/json" },
      });
      if (!res.ok) throw new Error("Error Formspree");
      setFbMessage("");
      setFeedbackOpen(false);
      toast.success("¡Gracias por tu feedback!");
    } catch {
      toast.error("No se pudo enviar el feedback");
    } finally {
      setFbSending(false);
    }
  };

  // Forzar actualización PWA
  const handleForceUpdate = async () => {
    try {
      if ("serviceWorker" in navigator) {
        const regs = await navigator.serviceWorker.getRegistrations();
        await Promise.all(regs.map((r) => r.update()));
      }
      toast.success("Buscando la última versión…");
      setTimeout(() => window.location.reload(), 500);
    } catch {
      window.location.reload();
    }
  };

  // Cálculos de fechas/contadores
  const todayHeaderLabel = useMemo(
    () =>
      new Date().toLocaleDateString("es-ES", {
        weekday: "long",
        day: "numeric",
        month: "long",
      }),
    []
  );

  const primaryM = MILESTONES[primaryMilestone];
  const secondaryM =
    primaryMilestone === "together" ? MILESTONES.living : MILESTONES.together;
  const primaryDiff = nowMs - primaryM.timestamp;
  const secondaryDiff = nowMs - secondaryM.timestamp;
  const pDur = splitDuration(primaryDiff);
  const sDur = splitDuration(secondaryDiff);

  const evDur = nextEvent ? splitDuration(nextEvent.fechaMs - nowMs) : null;
  const hasMenuHoy = Boolean(menuHoy?.comida || menuHoy?.cena);
  const myAvatar = getAvatarForPlayer(playerKey ?? "angel");
  const viewerStatus = partnerViewerName ? statuses[partnerViewerName] : null;

  return (
    <div className="flex flex-col gap-5">
      {/* 1. Cabecera Superior */}
      <header className="flex items-end justify-between gap-3 pt-1">
        <div className="min-w-0">
          <p className="text-[12px] font-semibold tracking-wider text-[var(--hig-label-secondary)] uppercase">
            {todayHeaderLabel}
          </p>
          <h1 className="text-[34px] leading-tight font-bold tracking-tight text-[var(--hig-label)]">
            Hoy
          </h1>
        </div>

        <button
          type="button"
          onClick={() => setProfileOpen(true)}
          aria-label="Perfil y ajustes"
          className="relative flex h-[44px] w-[44px] shrink-0 items-center justify-center rounded-full transition active:scale-92"
        >
          <img
            src={myAvatar}
            alt="Tu perfil"
            className="h-[38px] w-[38px] rounded-full border border-[var(--hig-border)] bg-[var(--hig-surface)] object-cover shadow-sm"
          />
          <span
            aria-hidden="true"
            className={`absolute right-0.5 bottom-0.5 h-3 w-3 rounded-full border-2 border-[var(--hig-bg)] ${
              isAuthenticated ? "bg-[var(--hig-green)]" : "bg-[var(--hig-label-tertiary)]"
            }`}
          />
        </button>
      </header>

      {/* 2. Status Pills en Tiempo Real (partner_status) */}
      <section aria-label="Estado de pareja en tiempo real" className="grid grid-cols-2 gap-2.5">
        {(["Angel", "Lily"] as const).map((name) => {
          const item = statuses[name];
          const isMe = playerDbName === name;
          const ringColor = name === "Lily" ? "var(--hig-pink)" : "var(--hig-accent)";
          return (
            <button
              key={name}
              type="button"
              onClick={() => {
                if (isMe) openMyMoodDrawer(name);
                else setPartnerViewerName(name);
              }}
              className={`hig-card flex min-h-[58px] w-full min-w-0 items-center gap-2.5 px-3 py-2 text-left transition active:scale-[0.97] ${
                isMe ? "ring-1 ring-[var(--hig-accent-soft)]" : ""
              }`}
            >
              <span className="relative h-9 w-9 shrink-0">
                <img
                  src={getAvatarForPlayer(name)}
                  alt={name}
                  className="h-9 w-9 rounded-full border-2 border-[var(--hig-surface)] object-cover"
                  style={{ boxShadow: `0 0 0 1.5px ${ringColor}` }}
                />
                <span
                  aria-hidden="true"
                  className="absolute -right-1 -bottom-1 flex h-5 w-5 items-center justify-center rounded-full border border-[var(--hig-border)] bg-[var(--hig-surface)] text-[11px] leading-none shadow-xs"
                >
                  {item.mood_emoji}
                </span>
              </span>

              <span className="flex min-w-0 flex-1 flex-col">
                <span className="flex items-center gap-1">
                  <span className="text-[12px] font-semibold text-[var(--hig-label-secondary)]">
                    {isMe ? `${name} (Tú)` : name}
                  </span>
                  {item.video_index && (
                    <span className="inline-flex h-3.5 w-3.5 items-center justify-center rounded-full bg-[var(--hig-pink-soft)] text-[var(--hig-pink)]">
                      <Play className="h-2 w-2 fill-current" />
                    </span>
                  )}
                </span>
                <span className="truncate text-[13px] font-semibold text-[var(--hig-label)]">
                  {item.mood_label}
                </span>
                <span className="text-[11px] text-[var(--hig-label-tertiary)]">
                  {formatRelativeTime(item.updated_at)}
                </span>
              </span>
            </button>
          );
        })}
      </section>

      {/* 2a-0. Tarjeta Hero Nuestro Día Especial (Aniversario 19 dic 09:00 — oculta para Lily antes de hora) */}
      {showAnniversaryCard && anniversarySummary && (
        <div className="mt-2 mb-1 border-b border-black/[0.06] pb-6 dark:border-white/[0.08]">
          <section
            aria-label="Nuestro Día Especial"
            className="grand-final-shimmer relative flex w-full flex-col gap-4 overflow-hidden rounded-3xl border border-[#D4AF37]/40 bg-white p-5 text-[#1D1D1F] shadow-[0_12px_34px_rgba(225,29,72,0.10)] dark:border-[#D4AF37]/30 dark:bg-[#1C1C1E] dark:text-white dark:shadow-[0_14px_40px_rgba(212,175,55,0.08)]"
            style={{
              backgroundImage:
                theme === "dark"
                  ? "radial-gradient(circle at 92% 8%, rgba(212, 175, 55, 0.16), transparent 54%), radial-gradient(circle at 8% 92%, rgba(255, 55, 95, 0.16), transparent 56%)"
                  : "radial-gradient(circle at 92% 8%, rgba(212, 175, 55, 0.18), transparent 54%), radial-gradient(circle at 8% 92%, rgba(225, 29, 72, 0.11), transparent 56%)",
            }}
          >
            {/* Fila superior: pill Aniversario + badge Oculto para Lily (solo Angel antes de 09:00) */}
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1 rounded-full border border-[#D4AF37]/40 bg-[#D4AF37]/15 px-2.5 py-0.5 text-[10.5px] font-extrabold tracking-[0.12em] text-[#9A7400] uppercase dark:border-[#D4AF37]/35 dark:bg-[#D4AF37]/20 dark:text-[#F5D061]">
                <span>✦ ANIVERSARIO</span>
              </span>

            {isAdmin && !isAnniversaryUnlocked && (
              <span className="inline-flex items-center gap-1 rounded-full bg-[#FF9500]/16 px-2.5 py-0.5 text-[10.5px] font-bold text-[#C93400] dark:text-[#FF9F0A]">
                <EyeOff className="h-3 w-3" />
                <span>Oculto para Lily</span>
              </span>
            )}
          </div>

          {/* Título protagonista + icono con halo suave */}
          <div className="flex items-center gap-3.5">
            <div className="relative flex shrink-0 items-center justify-center">
              <span
                aria-hidden="true"
                className="gift-halo-breathe pointer-events-none absolute -inset-2 rounded-full bg-gradient-to-br from-[#FF2D55]/30 to-[#D4AF37]/30 blur-md"
              />
              <span className="relative flex h-13 w-13 items-center justify-center rounded-[16px] border border-[#D4AF37]/30 bg-gradient-to-br from-[#FF2D55]/14 to-[#D4AF37]/22 text-[#E11D48] shadow-xs dark:text-[#FF375F]">
                <Heart className="h-6 w-6 fill-current" />
              </span>
            </div>

            <div className="min-w-0 flex-1">
              <h2 className="m-0 text-[22px] leading-tight font-bold tracking-tight text-[#1D1D1F] dark:text-white">
                Nuestro Día Especial
              </h2>
              <p className="tabular-nums m-0 mt-1 inline-flex max-w-full items-center gap-1.5 text-[13.5px] font-medium text-[#6E6E73] dark:text-[#AEAEB2]">
                {anniversarySummary.hasCountdown && (
                  <Clock className="h-3.5 w-3.5 shrink-0 text-[#E11D48] dark:text-[#FF375F]" />
                )}
                <span className="truncate">{anniversarySummary.statusLine}</span>
              </p>
            </div>
          </div>

          {/* Barra de progreso integrada cuando ya está activo */}
          {isAnniversaryUnlocked && (
            <div className="flex flex-col gap-1.5 rounded-2xl border border-black/[0.05] bg-black/[0.03] px-3.5 py-2.5 dark:border-white/[0.07] dark:bg-white/[0.04]">
              <div className="flex items-center justify-between gap-2 text-[12px]">
                <span className="tabular-nums font-semibold text-[#1D1D1F] dark:text-white/90">
                  {anniversarySummary.revealedCount} de {anniversarySummary.total} regalos descubiertos
                </span>
                <span className="tabular-nums font-bold text-[#9A7400] dark:text-[#F5D061]">
                  {anniversarySummary.progressPct}%
                </span>
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-black/[0.08] dark:bg-white/[0.10]">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-[#E11D48] via-[#F43F5E] to-[#D4AF37] transition-all duration-500"
                  style={{
                    width: `${Math.max(
                      anniversarySummary.revealedCount > 0 ? 10 : 0,
                      anniversarySummary.progressPct
                    )}%`,
                  }}
                />
              </div>
            </div>
          )}

          {/* Botón CTA protagonista integrado */}
          <button
            type="button"
            onClick={() => {
              const go = () => navigate("/dia-especial");
              const reducedMotion = window.matchMedia?.(
                "(prefers-reduced-motion: reduce)"
              ).matches;
              const docWithVT = document as Document & {
                startViewTransition?: (cb: () => void) => unknown;
              };
              if (
                typeof docWithVT.startViewTransition === "function" &&
                !reducedMotion
              ) {
                try {
                  docWithVT.startViewTransition(go);
                  return;
                } catch {}
              }
              go();
            }}
            className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-[#E11D48] via-[#F43F5E] to-[#D4AF37] px-4 text-[15px] font-semibold text-white shadow-[0_8px_22px_rgba(225,29,72,0.22)] transition active:scale-[0.985]"
          >
            <span>{anniversarySummary.ctaLabel}</span>
            <ArrowRight className="h-4 w-4 stroke-[2.4]" />
          </button>
          </section>
        </div>
      )}

      {/* 2a. Tarjeta de Regalo pendiente de abrir (cuando gift_unlocked && !gift_claimed) */}
      {settings.gift_unlocked && !settings.gift_claimed && (
        <section
          aria-label="Regalo pendiente"
          className="relative overflow-hidden rounded-[20px] border border-black/[0.06] bg-white p-4 text-[#1D1D1F] shadow-[0_10px_30px_rgba(0,0,0,0.06)] dark:border-white/10 dark:bg-[#1C1C1E] dark:text-white dark:shadow-lg"
          style={{
            backgroundImage:
              theme === "dark"
                ? "radial-gradient(circle at 92% 10%, rgba(255, 255, 255, 0.06), transparent 55%)"
                : "radial-gradient(circle at 92% 10%, rgba(212, 175, 55, 0.14), transparent 58%)",
          }}
        >
          <div className="flex items-center gap-3.5">
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-[14px] border border-black/[0.05] bg-[#F2F2F7] text-[#1D1D1F] dark:border-white/12 dark:bg-white/[0.08] dark:text-white">
              <Gift className="h-6 w-6 stroke-[1.7]" />
            </span>
            <div className="min-w-0 flex-1">
              <h2 className="m-0 text-[16px] leading-snug font-semibold tracking-tight text-[#1D1D1F] dark:text-white">
                Tienes un regalo esperando
              </h2>
              <p className="m-0 mt-0.5 text-[13px] text-[#6E6E73] dark:text-[#8E8E93]">
                Para Lily · De Angel
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              const go = () => navigate("/abrir-regalo");
              const reducedMotion = window.matchMedia?.(
                "(prefers-reduced-motion: reduce)"
              ).matches;
              const docWithVT = document as Document & {
                startViewTransition?: (cb: () => void) => unknown;
              };
              if (
                typeof docWithVT.startViewTransition === "function" &&
                !reducedMotion
              ) {
                try {
                  docWithVT.startViewTransition(go);
                  return;
                } catch {}
              }
              go();
            }}
            className="mt-3.5 min-h-[46px] w-full rounded-[13px] bg-[#1D1D1F] px-4 text-[15px] font-semibold text-white transition active:scale-[0.985] dark:bg-white dark:text-black"
          >
            Abrir regalo
          </button>
        </section>
      )}

      {/* 2b. Banner Sorpresa Especial (controlado por Admin en Realtime) */}
      {(() => {
        const bannerTitle = settings.special_banner_title.trim();
        const bannerText = settings.special_banner_text.trim();
        if (!settings.special_banner_enabled || (!bannerTitle && !bannerText)) {
          return null;
        }
        const hasBoth = Boolean(bannerTitle && bannerText);
        const visual = resolveBannerVisual(
          settings.special_banner_gradient,
          settings.season_theme,
          theme
        );
        const BannerIcon = getBannerIconConfig(settings.special_banner_icon).Icon;

        return (
          <section
            aria-label="Mensaje especial"
            className="hig-card relative overflow-hidden p-4"
            style={{
              backgroundImage: visual.backgroundImage,
              borderColor: visual.borderColor,
            }}
          >
            <div
              className={`flex gap-3 ${
                hasBoth ? "items-start" : "items-center"
              }`}
            >
              <span
                className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px] bg-[var(--hig-surface)]/85 shadow-xs ${visual.iconClass}`}
              >
                <BannerIcon className="h-5 w-5" />
              </span>
              <div className="min-w-0 flex-1">
                {bannerTitle.length > 0 && (
                  <h2 className="m-0 text-[16px] leading-snug font-bold text-[var(--hig-label)]">
                    {bannerTitle}
                  </h2>
                )}
                {bannerText.length > 0 && (
                  <p
                    className={`m-0 text-[14px] leading-relaxed text-[var(--hig-label-secondary)] ${
                      bannerTitle.length > 0 ? "mt-0.5" : ""
                    }`}
                  >
                    {bannerText}
                  </p>
                )}
              </div>
            </div>
          </section>
        );
      })()}

      {/* 3. Widget Contador Compacto Deslizable (2 Vistas) */}
      <section aria-label="Contadores principales" className="flex flex-col gap-2">
        <div
          ref={carouselRef}
          onScroll={handleCarouselScroll}
          className="no-scrollbar flex snap-x snap-mandatory gap-3 overflow-x-auto rounded-2xl"
        >
          {/* Vista 1: Tiempo juntos / Viviendo juntos */}
          <article className="min-w-full shrink-0 snap-center snap-always">
            <div
              className="hig-card relative flex min-h-[196px] flex-col justify-between gap-3 overflow-hidden p-4"
              style={{
                backgroundImage: "var(--hig-season-glow)",
              }}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[12px] font-semibold text-[var(--hig-label-secondary)]">
                  {primaryM.title}
                </span>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                    settings.season_theme === "christmas"
                      ? "bg-[var(--hig-season-gold-soft)] text-[var(--hig-season-gold)]"
                      : "bg-[var(--hig-pink-soft)] text-[var(--hig-pink)]"
                  }`}
                >
                  {primaryDiff >= 0 ? primaryM.badge : "Muy pronto"}
                </span>
              </div>

              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <div className="flex items-baseline gap-1.5">
                  <span className="tabular-nums text-[38px] leading-none font-bold tracking-tight text-[var(--hig-label)]">
                    {pDur.days}
                  </span>
                  <span className="text-[15px] font-semibold text-[var(--hig-label-secondary)]">
                    {pDur.days === 1 ? "día" : "días"}
                  </span>
                </div>
                <span className="tabular-nums rounded-full bg-[var(--hig-fill-subtle)] px-2.5 py-1 text-[14px] font-semibold text-[var(--hig-label-secondary)]">
                  {pad2(pDur.hours)}:{pad2(pDur.minutes)}:{pad2(pDur.seconds)}
                </span>
              </div>

              <button
                type="button"
                onClick={() =>
                  setPrimaryMilestone((m) => (m === "together" ? "living" : "together"))
                }
                className="flex min-h-[46px] w-full items-center justify-between gap-3 rounded-xl border border-[var(--hig-separator)] bg-[var(--hig-fill-subtle)] px-3 py-2 text-left transition active:scale-[0.985]"
              >
                <span className="flex min-w-0 flex-col">
                  <span className="text-[12px] font-semibold text-[var(--hig-label-secondary)]">
                    {secondaryM.title}
                  </span>
                  <span className="text-[11px] text-[var(--hig-label-tertiary)]">
                    {secondaryM.dateLabel}
                  </span>
                </span>
                <span className="tabular-nums whitespace-nowrap text-[15px] font-bold text-[var(--hig-label)]">
                  {secondaryDiff >= 0
                    ? `${sDur.days} ${sDur.days === 1 ? "día" : "días"}`
                    : `Faltan ${sDur.days} d`}
                </span>
              </button>
            </div>
          </article>

          {/* Vista 2: Próximo Evento */}
          <article className="min-w-full shrink-0 snap-center snap-always">
            <div
              className="hig-card relative flex min-h-[196px] flex-col justify-between gap-3 overflow-hidden p-4"
              style={{
                backgroundImage:
                  "radial-gradient(circle at 92% 8%, var(--hig-accent-soft), transparent 52%)",
              }}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[12px] font-semibold text-[var(--hig-label-secondary)]">
                  Próximo evento
                </span>
                <button
                  type="button"
                  onClick={() => navigate("/nosotros?tab=fechas")}
                  className="rounded-full bg-[var(--hig-accent-soft)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--hig-accent)]"
                >
                  Ver todos
                </button>
              </div>

              <div className="flex items-center gap-3">
                {(() => {
                  const cfg = getEventIconConfig(nextEvent?.icono, "calendar");
                  const EvIcon = cfg.Icon;
                  return (
                    <span
                      className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-[13px] ${cfg.tintClass}`}
                    >
                      <EvIcon className="h-5 w-5" />
                    </span>
                  );
                })()}
                <div className="min-w-0 flex-1">
                  <h2 className="truncate text-[20px] font-bold tracking-tight text-[var(--hig-label)]">
                    {nextEvent ? nextEvent.titulo : "Cargando próximo evento…"}
                  </h2>
                  <p className="mt-0.5 text-[13px] text-[var(--hig-label-secondary)]">
                    {nextEvent
                      ? new Date(nextEvent.fechaMs).toLocaleDateString("es-ES", {
                          weekday: "short",
                          day: "numeric",
                          month: "long",
                          year: "numeric",
                        })
                      : "—"}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-4 gap-2">
                {[
                  { val: evDur ? String(evDur.days) : "--", lbl: "Días" },
                  { val: evDur ? pad2(evDur.hours) : "--", lbl: "Horas" },
                  { val: evDur ? pad2(evDur.minutes) : "--", lbl: "Min" },
                  { val: evDur ? pad2(evDur.seconds) : "--", lbl: "Seg" },
                ].map((u) => (
                  <div
                    key={u.lbl}
                    className="flex flex-col items-center justify-center rounded-xl border border-[var(--hig-separator)] bg-[var(--hig-fill-subtle)] py-2"
                  >
                    <span className="tabular-nums text-[20px] leading-tight font-bold text-[var(--hig-label)]">
                      {u.val}
                    </span>
                    <span className="mt-0.5 text-[11px] font-medium text-[var(--hig-label-secondary)]">
                      {u.lbl}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </article>
        </div>

        {/* Puntos del carrusel */}
        <div className="flex items-center justify-center gap-1.5" role="tablist">
          {[0, 1].map((idx) => (
            <button
              key={idx}
              type="button"
              role="tab"
              aria-selected={activeSlide === idx}
              aria-label={idx === 0 ? "Ver contadores de pareja" : "Ver próximo evento"}
              onClick={() => scrollToSlide(idx)}
              className="flex h-6 w-7 items-center justify-center"
            >
              <span
                className={`h-[7px] rounded-full transition-all duration-200 ${
                  activeSlide === idx
                    ? "w-5 bg-[var(--hig-accent)]"
                    : "w-[7px] bg-[var(--hig-fill-strong)]"
                }`}
              />
            </button>
          ))}
        </div>
      </section>

      {/* 3b. Tarjeta Cartera de Viaje a Rumanía (cuando trip_widget_visible = true) */}
      {settings.trip_widget_visible && (
        <button
          type="button"
          onClick={() => navigate("/viaje")}
          className="hig-card relative flex w-full items-center gap-3.5 overflow-hidden p-4 text-left transition active:scale-[0.985]"
          style={{
            backgroundImage:
              "linear-gradient(135deg, rgba(200, 30, 43, 0.13), rgba(212, 175, 55, 0.17))",
            borderColor: "rgba(212, 175, 55, 0.28)",
          }}
        >
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[13px] bg-[var(--hig-surface)]/90 text-[#C81E2B] shadow-xs dark:text-[#FF5E57]">
            <Plane className="h-5 w-5" />
          </span>
          <div className="min-w-0 flex-1">
            <span className="block text-[11px] font-bold tracking-wider text-[var(--hig-label-secondary)] uppercase">
              Cartera de viaje
            </span>
            <span className="block truncate text-[16px] font-bold text-[var(--hig-label)]">
              Viaje a Rumanía · Billetes y Wallet
            </span>
            <span className="tabular-nums block text-[12px] text-[var(--hig-label-secondary)]">
              ZAZ → MAD → OTP · 28 dic – 7 ene
            </span>
          </div>
          <ChevronRight className="h-5 w-5 shrink-0 text-[var(--hig-label-tertiary)]" />
        </button>
      )}

      {/* 4. Tarjeta "Qué comemos hoy" */}
      {hasMenuHoy && (
        <button
          type="button"
          onClick={() => navigate("/hogar?tab=menu")}
          className="hig-card flex w-full flex-col gap-2 p-4 text-left transition active:scale-[0.985]"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-[12px] font-bold tracking-wider text-[var(--hig-label-secondary)] uppercase">
              <UtensilsCrossed className="h-3.5 w-3.5 text-[var(--hig-orange)]" />
              Qué comemos hoy
            </span>
            <ChevronRight className="h-4 w-4 text-[var(--hig-label-tertiary)]" />
          </div>
          <div className="flex flex-col gap-1.5">
            {menuHoy?.comida && (
              <div className="flex items-center gap-2">
                <span className="shrink-0 rounded-full bg-[var(--hig-fill-subtle)] px-2 py-0.5 text-[11px] font-semibold text-[var(--hig-label-secondary)]">
                  Comida
                </span>
                <span className="truncate text-[15px] font-semibold text-[var(--hig-label)]">
                  {menuHoy.comida}
                </span>
              </div>
            )}
            {menuHoy?.cena && (
              <div className="flex items-center gap-2">
                <span className="shrink-0 rounded-full bg-[var(--hig-fill-subtle)] px-2 py-0.5 text-[11px] font-semibold text-[var(--hig-label-secondary)]">
                  Cena
                </span>
                <span className="truncate text-[15px] font-semibold text-[var(--hig-label)]">
                  {menuHoy.cena}
                </span>
              </div>
            )}
          </div>
        </button>
      )}

      {/* 5. Tarjeta "Un recuerdo" */}
      {recuerdoHoy && (
        <button
          type="button"
          onClick={() =>
            navigate(
              `/nosotros?tab=recuerdos&recuerdo=${encodeURIComponent(String(recuerdoHoy.id))}`
            )
          }
          className="hig-card flex w-full items-center gap-3 p-3 text-left transition active:scale-[0.985]"
        >
          <img
            src={recuerdoHoy.publicUrl}
            alt={recuerdoHoy.description}
            loading="lazy"
            decoding="async"
            className="h-16 w-16 shrink-0 rounded-xl bg-[var(--hig-fill)] object-cover"
          />
          <div className="flex min-w-0 flex-1 flex-col gap-0.5">
            <span className="inline-flex items-center gap-1 text-[11px] font-bold tracking-wider text-[var(--hig-pink)] uppercase">
              <Sparkles className="h-3 w-3" />
              Un recuerdo
            </span>
            <span className="truncate text-[15px] font-semibold text-[var(--hig-label)]">
              {recuerdoHoy.description}
            </span>
            {recuerdoHoy.created_at && (
              <span className="text-[12px] text-[var(--hig-label-secondary)]">
                {new Date(recuerdoHoy.created_at).toLocaleDateString("es-ES", {
                  day: "numeric",
                  month: "long",
                  year: "numeric",
                })}
              </span>
            )}
          </div>
          <ChevronRight className="h-4 w-4 shrink-0 text-[var(--hig-label-tertiary)]" />
        </button>
      )}

      {/* 6. Pendientes de hoy (recados) */}
      <section aria-labelledby="hoy-recados-heading" className="flex flex-col gap-2">
        <div className="flex items-center justify-between gap-2 px-1">
          <div className="flex items-center gap-2">
            <h2
              id="hoy-recados-heading"
              className="text-[13px] font-semibold tracking-wider text-[var(--hig-label-secondary)] uppercase"
            >
              Pendientes de hoy
            </h2>
            <span className="tabular-nums inline-flex h-[22px] min-w-[22px] items-center justify-center rounded-full bg-[var(--hig-fill)] px-2 text-[12px] font-bold text-[var(--hig-label-secondary)]">
              {filteredRecados.length}
            </span>
          </div>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => {
                setNewRecadoOwner(playerDbName ?? "Angel");
                setNewRecadoText("");
                setAddRecadoOpen(true);
              }}
              className="inline-flex min-h-[44px] items-center gap-1 px-2 text-[15px] font-semibold text-[var(--hig-accent)] active:opacity-60"
            >
              <Plus className="h-4 w-4" />
              <span>Añadir</span>
            </button>
            <button
              type="button"
              onClick={() => navigate("/hogar?tab=tareas")}
              className="inline-flex min-h-[44px] items-center px-2 text-[15px] font-semibold text-[var(--hig-accent)] active:opacity-60"
            >
              Todos
            </button>
          </div>
        </div>

        {/* Filtro Todos / Angel / Lily */}
        <div
          role="tablist"
          aria-label="Filtrar pendientes"
          className="grid grid-cols-3 gap-0.5 rounded-[10px] bg-[var(--hig-fill)] p-[3px]"
        >
          {(
            [
              { id: "all", label: "Todos" },
              { id: "Angel", label: "Angel" },
              { id: "Lily", label: "Lily" },
            ] as const
          ).map((tab) => {
            const active = recadoFilter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setRecadoFilter(tab.id)}
                className={`min-h-[34px] rounded-[8px] text-[13px] font-semibold transition ${
                  active
                    ? "bg-[var(--hig-surface)] text-[var(--hig-label)] shadow-xs"
                    : "text-[var(--hig-label-secondary)]"
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        <ul className="hig-card overflow-hidden divide-y divide-[var(--hig-separator)]">
          {filteredRecados.length === 0 ? (
            <li className="flex flex-col items-center gap-1.5 px-4 py-6 text-center">
              <Sparkles className="h-5 w-5 text-[var(--hig-green)]" />
              <p className="text-[15px] text-[var(--hig-label-secondary)]">
                Todo al día por hoy
              </p>
            </li>
          ) : (
            filteredRecados.slice(0, 6).map((r) => {
              const isDone = completingIds.has(r.id);
              const isLily = r.nombre.toLowerCase() === "lily";
              return (
                <li
                  key={r.id}
                  className="flex min-h-[52px] items-center gap-2 py-1.5 pr-3 pl-1.5"
                >
                  <button
                    type="button"
                    disabled={isDone}
                    onClick={() => completeRecadoMutation.mutate(r.id)}
                    aria-label={`Completar: ${r.texto}`}
                    className="flex h-[44px] w-[44px] shrink-0 items-center justify-center"
                  >
                    <span
                      className={`flex h-[22px] w-[22px] items-center justify-center rounded-full border-2 transition ${
                        isDone
                          ? "border-[var(--hig-green)] bg-[var(--hig-green)] text-white"
                          : "border-[var(--hig-separator)]"
                      }`}
                    >
                      {isDone && <Check className="h-3.5 w-3.5" strokeWidth={3} />}
                    </span>
                  </button>

                  <span
                    className={`min-w-0 flex-1 text-[16px] break-words transition ${
                      isDone
                        ? "text-[var(--hig-label-tertiary)] line-through"
                        : "text-[var(--hig-label)]"
                    }`}
                  >
                    {r.texto}
                  </span>

                  <span
                    className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                      isLily
                        ? "bg-[var(--hig-pink-soft)] text-[var(--hig-pink)]"
                        : "bg-[var(--hig-accent-soft)] text-[var(--hig-accent)]"
                    }`}
                  >
                    {r.nombre}
                  </span>
                </li>
              );
            })
          )}
          {filteredRecados.length > 6 && (
            <li>
              <button
                type="button"
                onClick={() => navigate("/hogar?tab=tareas")}
                className="flex min-h-[44px] w-full items-center justify-center text-[13px] font-semibold text-[var(--hig-accent)]"
              >
                Ver los {filteredRecados.length} pendientes →
              </button>
            </li>
          )}
        </ul>
      </section>

      {/* 7. Frase Rotativa Discreta (o frase personalizada desde Admin) */}
      {settings.custom_quote.trim() ? (
        <div className="hig-card flex w-full flex-col gap-1.5 p-4 text-left">
          <span className="text-[11px] font-semibold tracking-wider text-[var(--hig-accent)] uppercase">
            Nota especial
          </span>
          <p className="text-[15px] leading-relaxed italic text-[var(--hig-label)]">
            “{settings.custom_quote.trim()}”
          </p>
        </div>
      ) : (
        <button
          type="button"
          onClick={nextPhrase}
          className="hig-card flex w-full flex-col gap-1.5 p-4 text-left transition active:scale-[0.985]"
        >
          <span className="text-[11px] font-semibold tracking-wider text-[var(--hig-label-tertiary)] uppercase">
            Nota del momento
          </span>
          <p className="text-[15px] leading-relaxed italic text-[var(--hig-label)]">
            “{COUPLE_PHRASES[phraseIdx]}”
          </p>
        </button>
      )}

      {/* ====================================================================
          VAUL DRAWER 1: Perfil y Ajustes
          ==================================================================== */}
      <HigDrawer
        open={profileOpen}
        onOpenChange={setProfileOpen}
        title="Perfil y ajustes"
      >
        <div className="flex items-center gap-3 rounded-2xl bg-[var(--hig-fill-subtle)] p-3">
          <img
            src={myAvatar}
            alt="Avatar"
            className="h-[52px] w-[52px] rounded-full border border-[var(--hig-border)] object-cover"
          />
          <div className="min-w-0 flex-1">
            <p className="text-[17px] font-bold text-[var(--hig-label)]">
              {playerDbName ?? "Invitado"}
            </p>
            <p className="text-[13px] text-[var(--hig-label-secondary)]">
              {playerKey
                ? `Sesión activa (@${playerKey})`
                : "Inicia sesión para sincronizar tu estado"}
            </p>
          </div>
          {!isAuthenticated && (
            <button
              type="button"
              onClick={() => {
                setProfileOpen(false);
                navigate("/login?return=/");
              }}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-full bg-[var(--hig-accent)] px-3.5 text-[13px] font-semibold text-white"
            >
              <LogIn className="h-4 w-4" />
              Entrar
            </button>
          )}
        </div>

        {/* Apariencia Claro / Oscuro */}
        <div className="flex flex-col gap-2">
          <span className="text-[13px] font-semibold text-[var(--hig-label-secondary)]">
            Apariencia
          </span>
          <div className="grid grid-cols-2 gap-1 rounded-[10px] bg-[var(--hig-fill)] p-[3px]">
            <button
              type="button"
              onClick={() => {
                if (theme === "light") return;
                setTheme("light");
                toast("Modo claro", { duration: 1200 });
              }}
              className={`inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-[8px] text-[13px] font-semibold transition ${
                theme === "light"
                  ? "bg-[var(--hig-surface)] text-[var(--hig-label)] shadow-xs"
                  : "text-[var(--hig-label-secondary)]"
              }`}
            >
              <Sun className="h-4 w-4" />
              Claro
            </button>
            <button
              type="button"
              onClick={() => {
                if (theme === "dark") return;
                setTheme("dark");
                toast("Modo oscuro", { duration: 1200 });
              }}
              className={`inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-[8px] text-[13px] font-semibold transition ${
                theme === "dark"
                  ? "bg-[var(--hig-surface)] text-[var(--hig-label)] shadow-xs"
                  : "text-[var(--hig-label-secondary)]"
              }`}
            >
              <Moon className="h-4 w-4" />
              Oscuro
            </button>
          </div>
        </div>

        {/* Acciones */}
        <div className="overflow-hidden rounded-2xl border border-[var(--hig-separator)] bg-[var(--hig-fill-subtle)] divide-y divide-[var(--hig-separator)]">
          <button
            type="button"
            onClick={() => {
              setProfileOpen(false);
              setTimeout(() => setFeedbackOpen(true), 150);
            }}
            className="flex min-h-[52px] w-full items-center justify-between px-4 text-[16px] font-medium text-[var(--hig-label)] active:bg-[var(--hig-fill)]"
          >
            <span className="inline-flex items-center gap-3">
              <MessageSquareHeart className="h-5 w-5 text-[var(--hig-pink)]" />
              Enviar feedback
            </span>
            <ChevronRight className="h-4 w-4 text-[var(--hig-label-tertiary)]" />
          </button>

          {isAdmin && (
            <button
              type="button"
              onClick={() => {
                setProfileOpen(false);
                setTimeout(() => setAdminOpen(true), 150);
              }}
              className="flex min-h-[52px] w-full items-center justify-between px-4 text-[16px] font-medium text-[var(--hig-label)] active:bg-[var(--hig-fill)]"
            >
              <span className="inline-flex items-center gap-3">
                <SlidersHorizontal className="h-5 w-5 text-[var(--hig-accent)]" />
                Panel de Admin
              </span>
              <ChevronRight className="h-4 w-4 text-[var(--hig-label-tertiary)]" />
            </button>
          )}

          <button
            type="button"
            onClick={handleForceUpdate}
            className="flex min-h-[52px] w-full items-center justify-between px-4 text-[16px] font-medium text-[var(--hig-label)] active:bg-[var(--hig-fill)]"
          >
            <span className="inline-flex items-center gap-3">
              <RefreshCw className="h-5 w-5 text-[var(--hig-accent)]" />
              Forzar actualización
            </span>
            <ChevronRight className="h-4 w-4 text-[var(--hig-label-tertiary)]" />
          </button>
        </div>

        {isAuthenticated && (
          <button
            type="button"
            onClick={() => {
              setProfileOpen(false);
              logout();
              toast.success("Sesión cerrada");
              navigate("/login", { replace: true });
            }}
            className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-[var(--hig-red)]/15 text-[16px] font-semibold text-[var(--hig-red)] active:opacity-80"
          >
            <LogOut className="h-4 w-4" />
            Cerrar sesión
          </button>
        )}

        <p className="text-center text-[12px] font-medium text-[var(--hig-label-tertiary)]">
          {APP_VERSION}
        </p>
      </HigDrawer>

      {/* ====================================================================
          VAUL DRAWER 2: Feedback (Formspree)
          ==================================================================== */}
      <HigDrawer
        open={feedbackOpen}
        onOpenChange={setFeedbackOpen}
        title="Enviar feedback"
        footer={
          <button
            type="submit"
            form="feedback-drawer-form"
            disabled={fbSending}
            className="min-h-[48px] w-full rounded-xl bg-[var(--hig-pink)] text-[16px] font-semibold text-white active:scale-[0.98] disabled:opacity-50"
          >
            {fbSending ? "Enviando…" : "Enviar feedback"}
          </button>
        }
      >
        <form id="feedback-drawer-form" onSubmit={handleFeedbackSubmit} className="flex flex-col gap-4">
          <div className="flex flex-col gap-2">
            <label
              htmlFor="fb-cat"
              className="text-[13px] font-semibold text-[var(--hig-label-secondary)]"
            >
              Tipo
            </label>
            <select
              id="fb-cat"
              value={fbCategory}
              onChange={(e) => setFbCategory(e.target.value)}
              className="min-h-[44px] w-full rounded-xl border border-[var(--hig-separator)] bg-[var(--hig-fill-subtle)] px-3 text-[16px] text-[var(--hig-label)]"
            >
              <option value="idea">Idea nueva</option>
              <option value="bug">He encontrado un error</option>
              <option value="love">Me encanta esto</option>
              <option value="other">Otra cosa</option>
            </select>
          </div>

          <div className="flex flex-col gap-2">
            <label
              htmlFor="fb-msg"
              className="text-[13px] font-semibold text-[var(--hig-label-secondary)]"
            >
              Mensaje
            </label>
            <textarea
              id="fb-msg"
              required
              rows={4}
              value={fbMessage}
              onChange={(e) => setFbMessage(e.target.value)}
              placeholder="Cuéntame qué mejorar o qué idea nueva añadimos…"
              className="w-full rounded-xl border border-[var(--hig-separator)] bg-[var(--hig-fill-subtle)] p-3 text-[16px] text-[var(--hig-label)] placeholder:text-[var(--hig-label-tertiary)]"
            />
          </div>
        </form>
      </HigDrawer>

      {/* ====================================================================
          VAUL DRAWER 3: Actualizar Mi Estado (partner_status + clips videos/)
          ==================================================================== */}
      <HigDrawer
        open={moodOpen}
        onOpenChange={setMoodOpen}
        title={playerDbName ? `Estado de ${playerDbName}` : "Actualizar estado"}
        footer={
          <button
            type="button"
            disabled={saveMoodMutation.isPending}
            onClick={() => saveMoodMutation.mutate()}
            className="min-h-[48px] w-full rounded-xl bg-[var(--hig-accent)] text-[16px] font-semibold text-white active:scale-[0.98] disabled:opacity-50"
          >
            {saveMoodMutation.isPending ? "Guardando…" : "Actualizar estado"}
          </button>
        }
      >
        <div className="grid grid-cols-2 gap-2">
          {MOOD_PRESETS.map((preset) => {
            const selected = draftEmoji === preset.emoji;
            return (
              <button
                key={preset.label}
                type="button"
                onClick={() => {
                  setDraftEmoji(preset.emoji);
                  setDraftLabel(preset.label);
                }}
                className={`flex min-h-[44px] items-center gap-2 rounded-xl border px-3 text-left text-[13px] font-semibold transition active:scale-96 ${
                  selected
                    ? "border-[var(--hig-accent)] bg-[var(--hig-accent-soft)] text-[var(--hig-accent)]"
                    : "border-[var(--hig-separator)] bg-[var(--hig-fill-subtle)] text-[var(--hig-label)]"
                }`}
              >
                <span className="text-[18px] leading-none">{preset.emoji}</span>
                <span className="truncate">{preset.label}</span>
              </button>
            );
          })}
        </div>

        <div className="flex flex-col gap-2">
          <label
            htmlFor="mood-label-input"
            className="text-[13px] font-semibold text-[var(--hig-label-secondary)]"
          >
            Mensaje de estado
          </label>
          <input
            id="mood-label-input"
            type="text"
            maxLength={40}
            value={draftLabel}
            onChange={(e) => setDraftLabel(e.target.value)}
            placeholder="¿Cómo estás o qué haces ahora?"
            className="min-h-[44px] w-full rounded-xl border border-[var(--hig-separator)] bg-[var(--hig-fill-subtle)] px-3 text-[16px] text-[var(--hig-label)]"
          />
        </div>

        <div className="flex flex-col gap-2.5 rounded-2xl border border-[var(--hig-separator)] bg-[var(--hig-fill-subtle)] p-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[13px] font-semibold text-[var(--hig-label-secondary)]">
              Clip de ánimo (opcional)
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  let next = Math.floor(Math.random() * TOTAL_MOOD_VIDEOS) + 1;
                  if (next === draftVideo) next = (next % TOTAL_MOOD_VIDEOS) + 1;
                  setDraftVideo(next);
                }}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-full bg-[var(--hig-accent-soft)] px-3 text-[13px] font-semibold text-[var(--hig-accent)]"
              >
                <Dices className="h-4 w-4" />
                Clip aleatorio
              </button>
              {draftVideo && (
                <button
                  type="button"
                  onClick={() => setDraftVideo(null)}
                  aria-label="Quitar clip"
                  className="inline-flex h-[36px] w-[36px] items-center justify-center rounded-full bg-[var(--hig-fill)] text-[var(--hig-label-secondary)]"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>
          </div>

          {draftVideo && (
            <div className="aspect-[16/10] w-full overflow-hidden rounded-xl bg-black">
              <video
                key={draftVideo}
                src={assetUrl(`videos/${draftVideo}.mp4`)}
                autoPlay
                muted
                loop
                playsInline
                className="h-full w-full object-cover"
              />
            </div>
          )}
        </div>
      </HigDrawer>

      {/* ====================================================================
          VAUL DRAWER 4: Ver Estado de Pareja
          ==================================================================== */}
      <HigDrawer
        open={partnerViewerName !== null}
        onOpenChange={(open) => {
          if (!open) setPartnerViewerName(null);
        }}
        title={partnerViewerName ? `Estado de ${partnerViewerName}` : "Estado"}
      >
        {viewerStatus && (
          <>
            <div className="flex items-center gap-3.5 rounded-2xl bg-[var(--hig-fill-subtle)] p-3.5">
              <span className="text-[32px] leading-none">{viewerStatus.mood_emoji}</span>
              <div className="min-w-0">
                <p className="text-[17px] font-bold text-[var(--hig-label)]">
                  {viewerStatus.mood_label}
                </p>
                <p className="text-[13px] text-[var(--hig-label-secondary)]">
                  {formatRelativeTime(viewerStatus.updated_at)}
                </p>
              </div>
            </div>

            {viewerStatus.video_index && (
              <div className="aspect-[16/10] w-full overflow-hidden rounded-xl bg-black">
                <video
                  key={viewerStatus.video_index}
                  src={assetUrl(`videos/${viewerStatus.video_index}.mp4`)}
                  autoPlay
                  muted
                  loop
                  playsInline
                  className="h-full w-full object-cover"
                />
              </div>
            )}

            {!isAuthenticated && (
              <button
                type="button"
                onClick={() => {
                  setPartnerViewerName(null);
                  navigate("/login?return=/");
                }}
                className="min-h-[46px] w-full rounded-xl bg-[var(--hig-accent-soft)] text-[15px] font-semibold text-[var(--hig-accent)]"
              >
                Iniciar sesión para actualizar tu estado
              </button>
            )}
          </>
        )}
      </HigDrawer>

      {/* ====================================================================
          VAUL DRAWER 5: Nuevo Pendiente Rápido (recados)
          ==================================================================== */}
      <HigDrawer
        open={addRecadoOpen}
        onOpenChange={setAddRecadoOpen}
        title="Nuevo pendiente"
        headerRight={
          <button
            type="button"
            onClick={() => setAddRecadoOpen(false)}
            className="inline-flex min-h-[44px] items-center px-2 text-[16px] font-medium text-[var(--hig-accent)]"
          >
            Cancelar
          </button>
        }
        footer={
          <button
            type="submit"
            form="quick-recado-form"
            disabled={createRecadoMutation.isPending}
            className="min-h-[48px] w-full rounded-xl bg-[var(--hig-accent)] text-[16px] font-semibold text-white active:scale-[0.98] disabled:opacity-50"
          >
            {createRecadoMutation.isPending ? "Guardando…" : "Añadir pendiente"}
          </button>
        }
      >
        <form
          id="quick-recado-form"
          onSubmit={(e) => {
            e.preventDefault();
            const clean = newRecadoText.trim();
            if (!clean) {
              toast.error("Escribe qué queda pendiente");
              return;
            }
            createRecadoMutation.mutate({ nombre: newRecadoOwner, texto: clean });
          }}
          className="flex flex-col gap-4"
        >
          <div className="flex flex-col gap-2">
            <span className="text-[13px] font-semibold text-[var(--hig-label-secondary)]">
              Asignado a
            </span>
            <div className="grid grid-cols-2 gap-1 rounded-[10px] bg-[var(--hig-fill)] p-[3px]">
              {(["Angel", "Lily"] as const).map((owner) => {
                const active = newRecadoOwner === owner;
                return (
                  <button
                    key={owner}
                    type="button"
                    onClick={() => setNewRecadoOwner(owner)}
                    className={`min-h-[38px] rounded-[8px] text-[13px] font-semibold transition ${
                      active
                        ? "bg-[var(--hig-surface)] text-[var(--hig-label)] shadow-xs"
                        : "text-[var(--hig-label-secondary)]"
                    }`}
                  >
                    {owner}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex flex-col gap-2">
            <label
              htmlFor="quick-recado-input"
              className="text-[13px] font-semibold text-[var(--hig-label-secondary)]"
            >
              ¿Qué hay que hacer?
            </label>
            <input
              id="quick-recado-input"
              type="text"
              maxLength={140}
              required
              autoFocus
              value={newRecadoText}
              onChange={(e) => setNewRecadoText(e.target.value)}
              placeholder="Ej. Comprar café, recoger paquete…"
              className="min-h-[46px] w-full rounded-xl border border-[var(--hig-separator)] bg-[var(--hig-fill-subtle)] px-3.5 text-[16px] text-[var(--hig-label)] placeholder:text-[var(--hig-label-tertiary)]"
            />
          </div>
        </form>
      </HigDrawer>

      {/* VAUL DRAWER 6: Panel de Admin (estrictamente solo Angel) */}
      {isAdmin && (
        <AdminDrawer open={adminOpen} onOpenChange={setAdminOpen} />
      )}
    </div>
  );
}

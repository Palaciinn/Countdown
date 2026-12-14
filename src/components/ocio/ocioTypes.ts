import {
  evaluateGuess,
  normalizeSpanish,
  type LetterState,
} from "../../data/palabraData";
import {
  supabase,
  toDbPlayerName,
  type PlayerDbName,
} from "../../lib/supabase";

export type GameType = "palabra_del_dia" | "apalabras";

export interface DailyGameScoreRow {
  id: number | string;
  game_type: GameType | string;
  game_date: string; // YYYY-MM-DD
  player_name: PlayerDbName | string;
  solved: boolean;
  attempts: number;
  hints: number;
  share_grid: string | null;
  created_at?: string | null;
}

export interface LocalWordProgress {
  date: string;
  guesses: string[];
  status: "playing" | "won" | "lost";
}

export interface DuelStats {
  angelWins: number;
  lilyWins: number;
  draws: number;
  streak: number;
}

export interface ParsedApalabrasResult {
  attempts: number | null;
  hints: number | null;
  solved: boolean | null;
  shareGrid: string;
}

const WORD_STORAGE_PREFIX = "homeos:palabra_progress:";

export function getWordStorageKey(dateStr: string): string {
  return `${WORD_STORAGE_PREFIX}${dateStr}`;
}

export function loadLocalWordProgress(dateStr: string): LocalWordProgress {
  try {
    // Limpiar días anteriores
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const k = localStorage.key(i);
      if (k && k.startsWith(WORD_STORAGE_PREFIX) && k !== getWordStorageKey(dateStr)) {
        localStorage.removeItem(k);
      }
    }

    const raw = localStorage.getItem(getWordStorageKey(dateStr));
    if (!raw) return { date: dateStr, guesses: [], status: "playing" };
    const parsed = JSON.parse(raw) as Partial<LocalWordProgress>;
    if (parsed.date !== dateStr || !Array.isArray(parsed.guesses)) {
      return { date: dateStr, guesses: [], status: "playing" };
    }

    const guesses = parsed.guesses
      .map((g) => normalizeSpanish(String(g)))
      .filter((g) => g.length === 5)
      .slice(0, 6);
    const status =
      parsed.status === "won" || parsed.status === "lost"
        ? parsed.status
        : "playing";
    return { date: dateStr, guesses, status };
  } catch {
    return { date: dateStr, guesses: [], status: "playing" };
  }
}

export function saveLocalWordProgress(progress: LocalWordProgress) {
  try {
    localStorage.setItem(getWordStorageKey(progress.date), JSON.stringify(progress));
  } catch {}
}

export function buildShareGrid(guesses: string[], targetWord: string): string {
  const emojiMap: Record<LetterState, string> = {
    correct: "🟩",
    present: "🟨",
    absent: "⬛",
  };
  return guesses
    .map((g) =>
      evaluateGuess(g, targetWord)
        .map((st) => emojiMap[st])
        .join("")
    )
    .join("\n");
}

export async function fetchAllDailyScores(): Promise<DailyGameScoreRow[]> {
  const { data, error } = await supabase
    .from("daily_game_scores")
    .select("*")
    .order("game_date", { ascending: false });
  if (error) throw error;
  return (data as DailyGameScoreRow[]) ?? [];
}

export async function upsertDailyScore(params: {
  gameType: GameType;
  gameDate: string;
  playerName: PlayerDbName;
  solved: boolean;
  attempts: number;
  hints?: number;
  shareGrid?: string | null;
}): Promise<DailyGameScoreRow> {
  const payload = {
    game_type: params.gameType,
    game_date: params.gameDate,
    player_name: params.playerName,
    solved: Boolean(params.solved),
    attempts: Math.max(1, Math.round(params.attempts) || 1),
    hints: Math.max(0, Math.round(params.hints ?? 0) || 0),
    share_grid: params.shareGrid || null,
  };

  const { data, error } = await supabase
    .from("daily_game_scores")
    .upsert(payload, { onConflict: "game_type,game_date,player_name" })
    .select()
    .single();

  if (error) throw error;
  return data as DailyGameScoreRow;
}

function addDaysToLocalDateStr(dateStr: string, deltaDays: number): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(y, (m || 1) - 1, (d || 1) + deltaDays);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(
    2,
    "0"
  )}-${String(dt.getDate()).padStart(2, "0")}`;
}

function comparePairWinner(
  a: DailyGameScoreRow,
  b: DailyGameScoreRow
): "Angel" | "Lily" | "draw" {
  // Resuelto siempre gana a no resuelto
  if (a.solved && !b.solved) return "Angel";
  if (!a.solved && b.solved) return "Lily";
  if (!a.solved && !b.solved) return "draw";

  // Ambos resueltos: menos intentos gana
  const aAtt = Number(a.attempts) || 99;
  const bAtt = Number(b.attempts) || 99;
  if (aAtt < bAtt) return "Angel";
  if (bAtt < aAtt) return "Lily";

  // Desempate por pistas (Apalabras)
  const aHints = Number(a.hints) || 0;
  const bHints = Number(b.hints) || 0;
  if (aHints < bHints) return "Angel";
  if (bHints < aHints) return "Lily";

  return "draw";
}

export function computeDuelStats(
  scores: DailyGameScoreRow[],
  todayStr: string
): DuelStats {
  const pairs = new Map<
    string,
    Partial<Record<PlayerDbName, DailyGameScoreRow>>
  >();
  const datePlayers = new Map<string, Set<PlayerDbName>>();

  for (const row of scores) {
    const player = toDbPlayerName(row.player_name);
    if (!player || !row.game_date) continue;

    const pairKey = `${row.game_type}::${row.game_date}`;
    if (!pairs.has(pairKey)) pairs.set(pairKey, {});
    pairs.get(pairKey)![player] = row;

    if (!datePlayers.has(row.game_date)) datePlayers.set(row.game_date, new Set());
    datePlayers.get(row.game_date)!.add(player);
  }

  let angelWins = 0;
  let lilyWins = 0;
  let draws = 0;

  for (const pair of pairs.values()) {
    if (!pair.Angel || !pair.Lily) continue;
    const winner = comparePairWinner(pair.Angel, pair.Lily);
    if (winner === "Angel") angelWins++;
    else if (winner === "Lily") lilyWins++;
    else draws++;
  }

  // Racha de días consecutivos donde ambos jugaron al menos un reto
  const bothPlayedDates = new Set<string>();
  for (const [dStr, set] of datePlayers.entries()) {
    if (set.has("Angel") && set.has("Lily")) {
      bothPlayedDates.add(dStr);
    }
  }

  let streak = 0;
  let cursor = bothPlayedDates.has(todayStr)
    ? todayStr
    : addDaysToLocalDateStr(todayStr, -1);

  while (bothPlayedDates.has(cursor)) {
    streak++;
    cursor = addDaysToLocalDateStr(cursor, -1);
  }

  return { angelWins, lilyWins, draws, streak };
}

export function getTodayScoresForGame(
  scores: DailyGameScoreRow[],
  gameType: GameType,
  todayStr: string
): Partial<Record<PlayerDbName, DailyGameScoreRow>> {
  const map: Partial<Record<PlayerDbName, DailyGameScoreRow>> = {};
  for (const row of scores) {
    if (row.game_type !== gameType || row.game_date !== todayStr) continue;
    const player = toDbPlayerName(row.player_name);
    if (player) map[player] = row;
  }
  return map;
}

export function parseApalabrasText(rawText: string): ParsedApalabrasResult | null {
  const text = rawText.trim();
  if (!text) return null;

  let attempts: number | null = null;
  let hints: number | null = null;
  let solved: boolean | null = null;

  // Intentos: "12 intentos", "en 8 intentos", "Intentos: 15", "3/6", "🎯 14"
  const mAttempts =
    text.match(/(?:en\s+)?(\d{1,3})\s*(?:intentos?|palabras?|pasos?|turnos?)/i) ||
    text.match(/intentos?\s*[:\-]?\s*(\d{1,3})/i) ||
    text.match(/(\d{1,2})\s*\/\s*\d{1,2}/) ||
    text.match(/[🎯🔁]\s*(\d{1,3})/);

  if (mAttempts) {
    attempts = Math.max(1, parseInt(mAttempts[1], 10));
  }

  // Pistas: "sin pistas", "2 pistas", "Pistas: 1", "💡 3"
  if (/sin\s+pistas?|0\s+pistas?/i.test(text)) {
    hints = 0;
  } else {
    const mHints =
      text.match(/(\d{1,2})\s*pistas?/i) ||
      text.match(/pistas?\s*[:\-]?\s*(\d{1,2})/i) ||
      text.match(/💡\s*(\d{1,2})/);
    if (mHints) {
      hints = Math.max(0, parseInt(mHints[1], 10));
    }
  }

  // ¿Acertado?
  if (/no\s+(?:lo\s+)?(?:consegu|acert|adivin)|rendid|❌|X\/\d+/i.test(text)) {
    solved = false;
  } else if (/acert|adivin|consegu|resuelt|gan[eé]|encontr|✅|🏆|🎉|🟢/i.test(text)) {
    solved = true;
  } else if (attempts !== null) {
    solved = true;
  }

  // Extraer cuadrícula de emojis si existe
  const gridLines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => /[🟩🟨⬛⬜🟥🟧🟦🟢🟡🔴⚪🔵]/.test(l));

  const shareGrid =
    gridLines.length > 0 ? gridLines.join("\n").slice(0, 400) : text.slice(0, 280);

  if (attempts === null && hints === null && solved === null) {
    return null;
  }

  return { attempts, hints, solved, shareGrid };
}

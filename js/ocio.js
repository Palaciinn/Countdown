// ==========================================================================
// Home OS — Módulo Ocio (ocio.html)
// Duelo y Rachas Realtime + La Palabra del Día (5×6) + Apalabras Tracker
// ==========================================================================

import { supabase, currentPlayerName } from "../auth.js";
import { mountTabBar, createBottomSheet, showToast } from "./nav.js";
import {
  normalizeSpanish,
  isValidGuess,
  getDailyWord,
  evaluateGuess,
} from "./palabra-data.js";

// ==========================================================================
// Constantes
// ==========================================================================
const OCIO_CACHE_KEY = "homeos_cache_ocio";
const MAX_ATTEMPTS = 6;
const WORD_LENGTH = 5;
const KEYBOARD_ROWS = [
  ["Q", "W", "E", "R", "T", "Y", "U", "I", "O", "P"],
  ["A", "S", "D", "F", "G", "H", "J", "K", "L", "Ñ"],
  ["ENTER", "Z", "X", "C", "V", "B", "N", "M", "BACK"],
];

const KEY_PRIORITY = { absent: 1, present: 2, correct: 3 };
const EMOJI_MAP = { correct: "🟩", present: "🟨", absent: "⬛" };

// ==========================================================================
// Utilidades de fecha y usuario
// ==========================================================================
function getLocalDateStr(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function addDaysToLocalDateStr(dateStr, deltaDays) {
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(y, m - 1, d + deltaDays);
  return getLocalDateStr(dt);
}

function toDbPlayerName(name) {
  const n = String(name || "").toLowerCase();
  if (n === "angel") return "Angel";
  if (n === "lily") return "Lily";
  return null;
}

function formatReadableToday(date = new Date()) {
  return date.toLocaleDateString("es-ES", {
    weekday: "long",
    day: "numeric",
    month: "long",
  });
}

// ==========================================================================
// Estado en memoria
// ==========================================================================
const TODAY_STR = getLocalDateStr();
const TARGET_WORD = getDailyWord(TODAY_STR);

const state = {
  scores: [],
  wordOpen: false,
  isRevealing: false,
  guesses: [], // palabras ya evaluadas (string[])
  currentInput: "",
  wordStatus: "playing", // 'playing' | 'won' | 'lost'
  apalabrasAttempts: 10,
  apalabrasHints: 0,
  apalabrasGrid: "",
  pendingAuthIntent: null, // 'word' | 'apalabras'
};

let apalabrasSheet = null;
let authPromptSheet = null;
let realtimeChannel = null;
let autoSyncAttempted = false;

// ==========================================================================
// Persistencia local del progreso de La Palabra del Día
// ==========================================================================
function getWordStorageKey(dateStr = TODAY_STR) {
  return `homeos:palabra_progress:${dateStr}`;
}

function loadLocalWordProgress() {
  try {
    // Limpiar claves antiguas de días pasados
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const k = localStorage.key(i);
      if (k && k.startsWith("homeos:palabra_progress:") && k !== getWordStorageKey()) {
        localStorage.removeItem(k);
      }
    }

    const raw = localStorage.getItem(getWordStorageKey());
    if (!raw) return;
    const parsed = JSON.parse(raw);
    if (parsed?.date !== TODAY_STR || !Array.isArray(parsed.guesses)) return;

    state.guesses = parsed.guesses
      .map((w) => normalizeSpanish(w))
      .filter((w) => w.length === WORD_LENGTH)
      .slice(0, MAX_ATTEMPTS);

    if (state.guesses.includes(TARGET_WORD)) {
      state.wordStatus = "won";
    } else if (state.guesses.length >= MAX_ATTEMPTS) {
      state.wordStatus = "lost";
    } else {
      state.wordStatus = "playing";
    }
  } catch {}
}

function saveLocalWordProgress() {
  try {
    localStorage.setItem(
      getWordStorageKey(),
      JSON.stringify({
        date: TODAY_STR,
        guesses: state.guesses,
        status: state.wordStatus,
      })
    );
  } catch {}
}

function buildShareGrid(guesses) {
  return guesses
    .map((g) => evaluateGuess(g, TARGET_WORD).map((s) => EMOJI_MAP[s]).join(""))
    .join("\n");
}

function buildLoginReturnUrl() {
  return "login.html?return=ocio.html";
}

function rememberReturnPath() {
  try {
    localStorage.setItem(
      "postLoginRedirect",
      location.pathname + location.search + location.hash
    );
  } catch {}
}

function syncAuthBannerUI() {
  const banner = document.getElementById("ocio-auth-banner");
  const bannerBtn = document.getElementById("ocio-auth-banner-btn");
  const sheetLoginBtn = document.getElementById("sheet-ocio-auth-login");
  const loginHref = buildLoginReturnUrl();
  const hasSession = Boolean(toDbPlayerName(currentPlayerName()));

  if (banner) banner.hidden = hasSession;
  if (bannerBtn) bannerBtn.href = loginHref;
  if (sheetLoginBtn) sheetLoginBtn.href = loginHref;
}

function openAuthPromptSheet(intent) {
  state.pendingAuthIntent = intent;
  const msgEl = document.getElementById("sheet-ocio-auth-msg");
  const localBtn = document.getElementById("sheet-ocio-auth-local");

  if (intent === "apalabras") {
    if (msgEl) {
      msgEl.textContent =
        "Necesitas iniciar sesión como Angel o Lily para registrar tu puntuación de Apalabras en el duelo.";
    }
    if (localBtn) localBtn.hidden = true;
  } else {
    if (msgEl) {
      msgEl.textContent =
        "Inicia sesión como Angel o Lily para guardar tu partida en el duelo y sumar a vuestra racha. Si juegas sin sesión, se guardará en local hasta que entres.";
    }
    if (localBtn) localBtn.hidden = false;
  }

  syncAuthBannerUI();
  authPromptSheet?.open();
}

function initAuthPromptSheet() {
  const sheetEl = document.getElementById("sheet-ocio-auth");
  const backdropEl = document.getElementById("sheet-backdrop-ocio-auth");
  authPromptSheet = createBottomSheet(sheetEl, backdropEl);

  document.getElementById("ocio-auth-banner-btn")?.addEventListener("click", rememberReturnPath);
  document.getElementById("sheet-ocio-auth-login")?.addEventListener("click", rememberReturnPath);

  document.getElementById("sheet-ocio-auth-local")?.addEventListener("click", () => {
    const intent = state.pendingAuthIntent;
    authPromptSheet?.close();
    if (intent === "word") {
      openWordOverlay();
    }
  });

  syncAuthBannerUI();
}

// ==========================================================================
// 1. Supabase `daily_game_scores` + Duelo Histórico + Rachas + Auto-Sync
// ==========================================================================
async function syncLocalWordIfNeeded() {
  if (autoSyncAttempted) return;
  const myDbName = toDbPlayerName(currentPlayerName());
  if (!myDbName) return;
  if (state.wordStatus === "playing" || state.guesses.length === 0) return;

  const existing = getTodayScoresByGame("palabra_del_dia")[myDbName];
  if (existing) {
    autoSyncAttempted = true;
    return;
  }

  autoSyncAttempted = true;
  const res = await upsertDailyScore({
    gameType: "palabra_del_dia",
    solved: state.wordStatus === "won",
    attempts: state.guesses.length,
    hints: 0,
    shareGrid: buildShareGrid(state.guesses),
  });

  if (res.ok) {
    showToast("Tu partida de hoy se sincronizó con el duelo ✓");
  }
}

function saveOcioCache() {
  try {
    localStorage.setItem(OCIO_CACHE_KEY, JSON.stringify({ scores: state.scores }));
  } catch {}
}

function hydrateOcioFromCache() {
  try {
    const raw = localStorage.getItem(OCIO_CACHE_KEY);
    if (!raw) return;
    const snap = JSON.parse(raw);
    if (Array.isArray(snap.scores)) {
      state.scores = snap.scores;
      renderDuelSummary();
      renderTodayCards();
    }
  } catch {}
}

async function loadDailyScores() {
  try {
    const { data, error } = await supabase
      .from("daily_game_scores")
      .select("*")
      .order("game_date", { ascending: false });

    if (error) throw error;
    state.scores = data || [];
    saveOcioCache();
  } catch (err) {
    console.warn("Error cargando daily_game_scores:", err);
  }

  renderDuelSummary();
  renderTodayCards();
  await syncLocalWordIfNeeded();
}

async function upsertDailyScore({ gameType, solved, attempts, hints = 0, shareGrid = "" }) {
  const playerName = toDbPlayerName(currentPlayerName());
  if (!playerName) {
    return { ok: false, reason: "no-auth" };
  }

  const payload = {
    game_type: gameType,
    game_date: TODAY_STR,
    player_name: playerName,
    solved: Boolean(solved),
    attempts: Math.max(1, Number(attempts) || 1),
    hints: Math.max(0, Number(hints) || 0),
    share_grid: shareGrid || null,
  };

  try {
    const { data, error } = await supabase
      .from("daily_game_scores")
      .upsert(payload, { onConflict: "game_type,game_date,player_name" })
      .select()
      .single();

    if (error) throw error;

    // Actualizar estado local inmediatamente
    if (data) {
      const idx = state.scores.findIndex(
        (s) =>
          s.game_type === data.game_type &&
          s.game_date === data.game_date &&
          s.player_name === data.player_name
      );
      if (idx >= 0) state.scores[idx] = data;
      else state.scores.unshift(data);
    }

    saveOcioCache();
    renderDuelSummary();
    renderTodayCards();
    return { ok: true };
  } catch (err) {
    console.error("Error guardando daily_game_scores:", err);
    return { ok: false, reason: "error" };
  }
}

function getTodayScoresByGame(gameType) {
  const out = { Angel: null, Lily: null };
  for (const row of state.scores) {
    if (row.game_type === gameType && row.game_date === TODAY_STR) {
      const p = toDbPlayerName(row.player_name);
      if (p) out[p] = row;
    }
  }
  return out;
}

function renderDuelSummary() {
  // Agrupar por (game_type, game_date) para contar victorias y empates
  const rounds = new Map();
  const datePlayers = new Map();

  for (const row of state.scores) {
    const p = toDbPlayerName(row.player_name);
    if (!p) continue;

    const roundKey = `${row.game_type}|${row.game_date}`;
    if (!rounds.has(roundKey)) rounds.set(roundKey, {});
    rounds.get(roundKey)[p] = row;

    if (!datePlayers.has(row.game_date)) datePlayers.set(row.game_date, new Set());
    datePlayers.get(row.game_date).add(p);
  }

  let angelWins = 0;
  let lilyWins = 0;
  let draws = 0;

  for (const pair of rounds.values()) {
    const a = pair.Angel;
    const l = pair.Lily;
    if (!a || !l) continue;

    if (a.solved && !l.solved) {
      angelWins++;
    } else if (!a.solved && l.solved) {
      lilyWins++;
    } else if (!a.solved && !l.solved) {
      draws++;
    } else {
      const aAtt = Number(a.attempts) || 999;
      const lAtt = Number(l.attempts) || 999;
      if (aAtt < lAtt) {
        angelWins++;
      } else if (lAtt < aAtt) {
        lilyWins++;
      } else {
        const aHints = Number(a.hints) || 0;
        const lHints = Number(l.hints) || 0;
        if (aHints < lHints) angelWins++;
        else if (lHints < aHints) lilyWins++;
        else draws++;
      }
    }
  }

  // Racha de días consecutivos jugando juntos (hoy o desde ayer si hoy aún está en curso)
  const bothPlayedDates = new Set();
  for (const [dStr, set] of datePlayers.entries()) {
    if (set.has("Angel") && set.has("Lily")) {
      bothPlayedDates.add(dStr);
    }
  }

  let streak = 0;
  let cursor = bothPlayedDates.has(TODAY_STR)
    ? TODAY_STR
    : addDaysToLocalDateStr(TODAY_STR, -1);

  while (bothPlayedDates.has(cursor)) {
    streak++;
    cursor = addDaysToLocalDateStr(cursor, -1);
  }

  const angelEl = document.getElementById("duel-wins-angel");
  const lilyEl = document.getElementById("duel-wins-lily");
  const drawsEl = document.getElementById("duel-draws");
  const streakEl = document.getElementById("duel-streak-pill");

  if (angelEl) angelEl.textContent = String(angelWins);
  if (lilyEl) lilyEl.textContent = String(lilyWins);
  if (drawsEl) drawsEl.textContent = String(draws);
  if (streakEl) {
    streakEl.textContent = `🔥 ${streak} ${streak === 1 ? "día juntos" : "días juntos"}`;
  }
}

function renderTodayCards() {
  const myDbName = toDbPlayerName(currentPlayerName());
  const partnerDbName = myDbName === "Angel" ? "Lily" : myDbName === "Lily" ? "Angel" : null;

  // --- Reto 1: La Palabra del Día ---
  const wordToday = getTodayScoresByGame("palabra_del_dia");

  for (const p of ["Angel", "Lily"]) {
    const el = document.getElementById(`word-status-${p.toLowerCase()}`);
    if (!el) continue;
    const row = wordToday[p];
    if (row) {
      el.textContent = row.solved ? `${row.attempts}/6 ✅` : "X/6 ❌";
      el.classList.remove("player-score-pill__val--pending");
    } else if (myDbName === p && state.wordStatus !== "playing") {
      el.textContent =
        state.wordStatus === "won" ? `${state.guesses.length}/6 ✅` : "X/6 ❌";
      el.classList.remove("player-score-pill__val--pending");
    } else {
      el.textContent = "Pendiente";
      el.classList.add("player-score-pill__val--pending");
    }
  }

  const iFinishedWord =
    state.wordStatus !== "playing" || Boolean(myDbName && wordToday[myDbName]);
  const partnerFinishedWord = Boolean(
    partnerDbName
      ? wordToday[partnerDbName]
      : wordToday.Angel || wordToday.Lily
  );

  const spoilerNote = document.getElementById("word-spoiler-note");
  const compareBox = document.getElementById("word-compare-box");
  const gridAngelEl = document.getElementById("word-grid-angel");
  const gridLilyEl = document.getElementById("word-grid-lily");
  const playBtn = document.getElementById("open-word-game-btn");

  if (playBtn) {
    playBtn.textContent = iFinishedWord ? "Ver mi partida" : "Jugar hoy";
  }

  if (spoilerNote && compareBox) {
    const localGrid =
      state.wordStatus !== "playing" && state.guesses.length > 0
        ? buildShareGrid(state.guesses)
        : "";
    const angelGrid =
      wordToday.Angel?.share_grid || (myDbName === "Angel" ? localGrid : "");
    const lilyGrid =
      wordToday.Lily?.share_grid || (myDbName === "Lily" ? localGrid : "");
    const hasRevealableGrid = Boolean(angelGrid || lilyGrid);

    if (!iFinishedWord && partnerFinishedWord) {
      spoilerNote.hidden = false;
      compareBox.hidden = true;
    } else if (iFinishedWord && hasRevealableGrid) {
      spoilerNote.hidden = true;
      compareBox.hidden = false;

      if (gridAngelEl) gridAngelEl.textContent = angelGrid || "—";
      if (gridLilyEl) gridLilyEl.textContent = lilyGrid || "—";
    } else {
      spoilerNote.hidden = true;
      compareBox.hidden = true;
    }
  }

  // --- Reto 2: Apalabras ---
  const apaToday = getTodayScoresByGame("apalabras");

  for (const p of ["Angel", "Lily"]) {
    const el = document.getElementById(`apalabras-status-${p.toLowerCase()}`);
    if (!el) continue;
    const row = apaToday[p];
    if (row) {
      const hintsSuffix = Number(row.hints) > 0 ? ` · ${row.hints}p` : "";
      el.textContent = row.solved
        ? `${row.attempts} ${row.attempts === 1 ? "intento" : "intentos"}${hintsSuffix}`
        : `No acertado (${row.attempts})`;
      el.classList.remove("player-score-pill__val--pending");
    } else {
      el.textContent = "Pendiente";
      el.classList.add("player-score-pill__val--pending");
    }
  }

  const apaBtn = document.getElementById("open-apalabras-sheet-btn");
  if (apaBtn) {
    apaBtn.textContent = myDbName && apaToday[myDbName] ? "Editar" : "Anotar";
  }
}

// ==========================================================================
// 2. Motor Nativo "La Palabra del Día" (5×6 + Teclado QWERTY con Ñ)
// ==========================================================================
function buildWordBoardDOM() {
  const board = document.getElementById("word-board");
  if (!board) return;
  board.innerHTML = "";

  for (let r = 0; r < MAX_ATTEMPTS; r++) {
    const rowEl = document.createElement("div");
    rowEl.className = "word-row";
    rowEl.dataset.row = String(r);

    for (let c = 0; c < WORD_LENGTH; c++) {
      const tile = document.createElement("div");
      tile.className = "word-tile";
      tile.dataset.col = String(c);
      rowEl.appendChild(tile);
    }

    board.appendChild(rowEl);
  }
}

function buildKeyboardDOM() {
  const kb = document.getElementById("word-keyboard");
  if (!kb) return;
  kb.innerHTML = "";

  for (const row of KEYBOARD_ROWS) {
    const rowEl = document.createElement("div");
    rowEl.className = "kb-row";

    for (const key of row) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `kb-key${key === "ENTER" || key === "BACK" ? " kb-key--wide" : ""}`;
      btn.dataset.key = key;
      btn.textContent = key === "BACK" ? "⌫" : key;
      btn.setAttribute(
        "aria-label",
        key === "BACK" ? "Borrar" : key === "ENTER" ? "Enviar palabra" : key
      );
      btn.addEventListener("click", () => handleWordKey(key));
      rowEl.appendChild(btn);
    }

    kb.appendChild(rowEl);
  }
}

function renderWordBoardStatic() {
  const board = document.getElementById("word-board");
  if (!board) return;

  const keyStates = Object.create(null);

  for (let r = 0; r < MAX_ATTEMPTS; r++) {
    const rowEl = board.children[r];
    if (!rowEl) continue;

    const committed = state.guesses[r];
    const evalStates = committed ? evaluateGuess(committed, TARGET_WORD) : null;

    for (let c = 0; c < WORD_LENGTH; c++) {
      const tile = rowEl.children[c];
      tile.className = "word-tile";
      tile.style.animationDelay = "";

      if (committed) {
        const ch = committed[c];
        const st = evalStates[c];
        tile.textContent = ch;
        tile.classList.add(`word-tile--${st}`);

        if (!keyStates[ch] || KEY_PRIORITY[st] > KEY_PRIORITY[keyStates[ch]]) {
          keyStates[ch] = st;
        }
      } else if (r === state.guesses.length && state.wordStatus === "playing") {
        const ch = state.currentInput[c] || "";
        tile.textContent = ch;
        if (ch) tile.classList.add("is-filled");
      } else {
        tile.textContent = "";
      }
    }
  }

  // Sincronizar colores del teclado
  document.querySelectorAll("#word-keyboard .kb-key[data-key]").forEach((btn) => {
    btn.classList.remove("kb-key--correct", "kb-key--present", "kb-key--absent");
    const st = keyStates[btn.dataset.key];
    if (st) btn.classList.add(`kb-key--${st}`);
  });

  renderWordResultBanner();
}

function renderWordResultBanner() {
  const banner = document.getElementById("word-result-banner");
  const titleEl = document.getElementById("word-result-title");
  const subEl = document.getElementById("word-result-sub");
  if (!banner) return;

  if (state.wordStatus === "playing") {
    banner.hidden = true;
    return;
  }

  banner.hidden = false;
  if (state.wordStatus === "won") {
    const n = state.guesses.length;
    if (titleEl) titleEl.textContent = `¡Acertaste en ${n}/6! 🎉`;
    if (subEl) subEl.textContent = `La palabra de hoy era ${TARGET_WORD}.`;
  } else {
    if (titleEl) titleEl.textContent = "Casi lo consigues hoy";
    if (subEl) subEl.textContent = `La palabra de hoy era ${TARGET_WORD}.`;
  }
}

function shakeCurrentRow(message) {
  const board = document.getElementById("word-board");
  const rowEl = board?.children[state.guesses.length];
  if (rowEl) {
    rowEl.classList.remove("is-shaking");
    void rowEl.offsetWidth;
    rowEl.classList.add("is-shaking");
  }
  if (message) showToast(message, 1800);
}

function handleWordKey(rawKey) {
  if (!state.wordOpen || state.wordStatus !== "playing" || state.isRevealing) return;

  if (rawKey === "BACK") {
    if (state.currentInput.length > 0) {
      state.currentInput = state.currentInput.slice(0, -1);
      renderWordBoardStatic();
    }
    return;
  }

  if (rawKey === "ENTER") {
    submitCurrentWordGuess();
    return;
  }

  const ch = normalizeSpanish(rawKey);
  if (ch.length === 1 && state.currentInput.length < WORD_LENGTH) {
    state.currentInput += ch;
    renderWordBoardStatic();
  }
}

async function submitCurrentWordGuess() {
  if (state.currentInput.length < WORD_LENGTH) {
    shakeCurrentRow("Faltan letras");
    return;
  }

  const guess = normalizeSpanish(state.currentInput);
  if (!isValidGuess(guess)) {
    shakeCurrentRow("Palabra no válida");
    return;
  }

  const rowIndex = state.guesses.length;
  const evalStates = evaluateGuess(guess, TARGET_WORD);
  const board = document.getElementById("word-board");
  const rowEl = board?.children[rowIndex];

  state.isRevealing = true;
  state.guesses.push(guess);
  state.currentInput = "";

  // Animación flip escalonada fila por fila
  if (rowEl) {
    for (let c = 0; c < WORD_LENGTH; c++) {
      const tile = rowEl.children[c];
      const st = evalStates[c];
      tile.textContent = guess[c];
      tile.style.animationDelay = `${c * 110}ms`;
      tile.classList.remove("is-filled");
      tile.classList.add("is-flipping");
      setTimeout(() => {
        tile.classList.add(`word-tile--${st}`);
      }, c * 110 + 200);
    }
  }

  const won = guess === TARGET_WORD;
  const lost = !won && state.guesses.length >= MAX_ATTEMPTS;

  setTimeout(async () => {
    state.isRevealing = false;
    if (won) state.wordStatus = "won";
    else if (lost) state.wordStatus = "lost";

    saveLocalWordProgress();
    renderWordBoardStatic();

    if (won && rowEl) {
      for (let c = 0; c < WORD_LENGTH; c++) {
        const tile = rowEl.children[c];
        tile.style.animationDelay = `${c * 70}ms`;
        tile.classList.add("is-win");
      }
    }

    if (won || lost) {
      const shareGrid = buildShareGrid(state.guesses);
      const res = await upsertDailyScore({
        gameType: "palabra_del_dia",
        solved: won,
        attempts: state.guesses.length,
        hints: 0,
        shareGrid,
      });

      if (res.ok) {
        showToast(won ? "¡Resultado guardado! 🏆" : "Partida registrada");
      } else if (res.reason === "no-auth") {
        showToast("Inicia sesión para guardar en el duelo");
      }
    }
  }, WORD_LENGTH * 110 + 360);
}

function openWordOverlay() {
  const overlay = document.getElementById("word-overlay");
  if (!overlay) return;
  state.wordOpen = true;
  renderWordBoardStatic();
  overlay.classList.add("is-open");
  overlay.setAttribute("aria-hidden", "false");
  document.body.classList.add("hig-sheet-open");
}

function closeWordOverlay() {
  const overlay = document.getElementById("word-overlay");
  if (!overlay) return;
  state.wordOpen = false;
  overlay.classList.remove("is-open");
  overlay.setAttribute("aria-hidden", "true");
  document.body.classList.remove("hig-sheet-open");
  renderTodayCards();
}

function initWordGame() {
  const overlayDate = document.getElementById("word-overlay-date");
  if (overlayDate) overlayDate.textContent = formatReadableToday();

  buildWordBoardDOM();
  buildKeyboardDOM();
  loadLocalWordProgress();
  renderWordBoardStatic();

  document.getElementById("open-word-game-btn")?.addEventListener("click", () => {
    if (!toDbPlayerName(currentPlayerName()) && state.wordStatus === "playing") {
      openAuthPromptSheet("word");
      return;
    }
    openWordOverlay();
  });
  document.getElementById("close-word-overlay")?.addEventListener("click", closeWordOverlay);

  // Copiar resultado con emojis
  document.getElementById("word-copy-btn")?.addEventListener("click", async () => {
    const scoreStr =
      state.wordStatus === "won" ? `${state.guesses.length}/6` : "X/6";
    const text = `La Palabra del Día (${TODAY_STR}) ${scoreStr}\n${buildShareGrid(
      state.guesses
    )}`;

    try {
      await navigator.clipboard.writeText(text);
      showToast("Resultado copiado al portapapeles ✓");
    } catch {
      showToast("No se pudo copiar automáticamente");
    }
  });

  // Soporte de teclado físico (A-Z, Ñ, Enter, Backspace, Escape)
  document.addEventListener("keydown", (e) => {
    if (!state.wordOpen) return;
    if (e.metaKey || e.ctrlKey || e.altKey) return;

    if (e.key === "Escape") {
      e.preventDefault();
      closeWordOverlay();
    } else if (e.key === "Enter") {
      e.preventDefault();
      handleWordKey("ENTER");
    } else if (e.key === "Backspace") {
      e.preventDefault();
      handleWordKey("BACK");
    } else if (/^[a-zA-ZñÑáéíóúÁÉÍÓÚüÜ]$/.test(e.key)) {
      e.preventDefault();
      handleWordKey(e.key);
    }
  });
}

// ==========================================================================
// 3. Apalabras Tracker + Auto-Parser + Bottom Sheet
// ==========================================================================
function parseApalabrasText(rawText) {
  const text = String(rawText || "").trim();
  if (!text) return null;

  let attempts = null;
  let hints = null;
  let solved = null;

  // Intentos: "12 intentos", "en 8 intentos", "Intentos: 15", "3/6", "🎯 14"
  const mAttempts =
    text.match(/(?:en\s+)?(\d{1,3})\s*(?:intentos?|palabras?|pasos?|turnos?)/i) ||
    text.match(/intentos?\s*[:\-]?\s*(\d{1,3})/i) ||
    text.match(/(\d{1,2})\s*\/\s*\d{1,2}/) ||
    text.match(/[🎯🔁]\s*(\d{1,3})/);

  if (mAttempts) {
    attempts = parseInt(mAttempts[1], 10);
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
      hints = parseInt(mHints[1], 10);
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

function syncApalabrasSteppersUI() {
  const attEl = document.getElementById("apalabras-attempts-val");
  const hintsEl = document.getElementById("apalabras-hints-val");
  if (attEl) attEl.textContent = String(state.apalabrasAttempts);
  if (hintsEl) hintsEl.textContent = String(state.apalabrasHints);
}

function openApalabrasSheet() {
  const myDbName = toDbPlayerName(currentPlayerName());
  const existing = myDbName ? getTodayScoresByGame("apalabras")[myDbName] : null;

  const pasteEl = document.getElementById("apalabras-paste");
  const statusEl = document.getElementById("apalabras-parser-status");
  const solvedEl = document.getElementById("apalabras-solved");
  const loginCta = document.getElementById("apalabras-login-cta");
  const submitBtn = document.getElementById("apalabras-submit-btn");

  if (pasteEl) pasteEl.value = "";
  if (statusEl) {
    statusEl.hidden = true;
    statusEl.textContent = "";
  }

  state.apalabrasAttempts = existing ? Number(existing.attempts) || 10 : 10;
  state.apalabrasHints = existing ? Number(existing.hints) || 0 : 0;
  state.apalabrasGrid = existing?.share_grid || "";
  if (solvedEl) solvedEl.checked = existing ? Boolean(existing.solved) : true;

  if (loginCta) loginCta.hidden = Boolean(myDbName);
  if (submitBtn) submitBtn.disabled = !myDbName;

  syncApalabrasSteppersUI();
  apalabrasSheet?.open();
}

function initApalabrasSheet() {
  const sheetEl = document.getElementById("sheet-apalabras");
  const backdropEl = document.getElementById("sheet-backdrop-apalabras");
  apalabrasSheet = createBottomSheet(sheetEl, backdropEl);

  document
    .getElementById("open-apalabras-sheet-btn")
    ?.addEventListener("click", () => {
      if (!toDbPlayerName(currentPlayerName())) {
        openAuthPromptSheet("apalabras");
        return;
      }
      openApalabrasSheet();
    });

  const pasteEl = document.getElementById("apalabras-paste");
  const statusEl = document.getElementById("apalabras-parser-status");
  const solvedEl = document.getElementById("apalabras-solved");

  const applyParsedFromTextarea = () => {
    const parsed = parseApalabrasText(pasteEl?.value || "");
    if (!parsed) {
      if (statusEl) statusEl.hidden = true;
      return;
    }

    const detectedParts = [];
    if (parsed.attempts !== null && parsed.attempts > 0) {
      state.apalabrasAttempts = Math.min(999, parsed.attempts);
      detectedParts.push(`${state.apalabrasAttempts} intentos`);
    }
    if (parsed.hints !== null) {
      state.apalabrasHints = Math.max(0, Math.min(99, parsed.hints));
      detectedParts.push(`${state.apalabrasHints} pistas`);
    }
    if (parsed.solved !== null && solvedEl) {
      solvedEl.checked = parsed.solved;
      detectedParts.push(parsed.solved ? "acertado" : "no acertado");
    }
    state.apalabrasGrid = parsed.shareGrid || "";

    syncApalabrasSteppersUI();
    if (statusEl && detectedParts.length > 0) {
      statusEl.textContent = `✓ Detectado automáticamente: ${detectedParts.join(" · ")}`;
      statusEl.hidden = false;
    }
  };

  pasteEl?.addEventListener("input", applyParsedFromTextarea);

  document.getElementById("apalabras-paste-btn")?.addEventListener("click", async () => {
    if (!navigator.clipboard?.readText) {
      showToast("Mantén pulsado en el cuadro para pegar");
      pasteEl?.focus();
      return;
    }
    try {
      const clip = await navigator.clipboard.readText();
      if (clip && pasteEl) {
        pasteEl.value = clip;
        applyParsedFromTextarea();
        showToast("Texto pegado ✓");
      } else {
        showToast("El portapapeles está vacío");
      }
    } catch {
      showToast("Mantén pulsado en el cuadro para pegar");
      pasteEl?.focus();
    }
  });

  // Steppers manuales
  document.getElementById("apalabras-attempts-dec")?.addEventListener("click", () => {
    state.apalabrasAttempts = Math.max(1, state.apalabrasAttempts - 1);
    syncApalabrasSteppersUI();
  });
  document.getElementById("apalabras-attempts-inc")?.addEventListener("click", () => {
    state.apalabrasAttempts = Math.min(999, state.apalabrasAttempts + 1);
    syncApalabrasSteppersUI();
  });
  document.getElementById("apalabras-hints-dec")?.addEventListener("click", () => {
    state.apalabrasHints = Math.max(0, state.apalabrasHints - 1);
    syncApalabrasSteppersUI();
  });
  document.getElementById("apalabras-hints-inc")?.addEventListener("click", () => {
    state.apalabrasHints = Math.min(99, state.apalabrasHints + 1);
    syncApalabrasSteppersUI();
  });

  // Guardar en Supabase
  const form = document.getElementById("form-apalabras");
  form?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const submitBtn = document.getElementById("apalabras-submit-btn");
    const solved = Boolean(solvedEl?.checked);

    if (submitBtn) {
      submitBtn.disabled = true;
      submitBtn.textContent = "Guardando…";
    }

    const res = await upsertDailyScore({
      gameType: "apalabras",
      solved,
      attempts: state.apalabrasAttempts,
      hints: state.apalabrasHints,
      shareGrid: state.apalabrasGrid || (pasteEl?.value.trim().slice(0, 280) || ""),
    });

    if (submitBtn) {
      submitBtn.disabled = false;
      submitBtn.textContent = "Guardar resultado";
    }

    if (res.ok) {
      apalabrasSheet?.close();
      showToast("Resultado de Apalabras guardado ✓");
    } else if (res.reason === "no-auth") {
      showToast("Inicia sesión para guardar tu resultado");
    } else {
      showToast("No se pudo guardar el resultado");
    }
  });
}

// ==========================================================================
// 4. Realtime en `daily_game_scores`
// ==========================================================================
function initRealtime() {
  try {
    realtimeChannel = supabase
      .channel("ocio_live")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "daily_game_scores" },
        () => loadDailyScores()
      )
      .subscribe();
  } catch (err) {
    console.warn("No se pudo activar Realtime en Ocio:", err);
  }
}

// ==========================================================================
// Arranque del Módulo Ocio
// ==========================================================================
document.addEventListener("DOMContentLoaded", () => {
  const dateEl = document.getElementById("ocio-date");
  if (dateEl) dateEl.textContent = formatReadableToday();

  mountTabBar({ activeTab: "ocio" });
  initAuthPromptSheet();
  initWordGame();
  initApalabrasSheet();
  // Render instantáneo (0ms) desde caché local + revalidación contra Supabase
  hydrateOcioFromCache();
  loadDailyScores();
  initRealtime();
});

window.addEventListener("beforeunload", () => {
  if (realtimeChannel) {
    supabase.removeChannel(realtimeChannel);
  }
});

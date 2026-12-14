// ==========================================================================
// Home OS — Pantalla "Hoy" (index.html)
// ES Module unificado sobre auth.js (sin window.sb ni alert/prompt)
// ==========================================================================

import {
  supabase,
  currentPlayerName,
  logout,
  UNLOCK_WINDOW_MS,
} from "../auth.js";
import {
  mountTabBar,
  createBottomSheet,
  showToast,
  withViewTransition,
} from "./nav.js";
import { fetchProximoEvento } from "../eventos.js";
import { fetchRecados, toggleRecado, createRecado } from "../recados.js";

// ==========================================================================
// Constantes y configuración
// ==========================================================================
const UNLOCK_KEY = "unlockUntilTs";
const STATUS_CACHE_KEY = "homeos:partner_status_cache";
const HOY_CACHE_KEY = "homeos_cache_hoy";
const TOTAL_MOOD_VIDEOS = 15;

// Fechas clave de la pareja (Vista 1 del widget contador)
const MILESTONES = {
  together: {
    key: "together",
    title: "Tiempo juntos",
    badge: "Juntos",
    dateLabel: "Desde el 20 dic 2025",
    timestamp: new Date("2025-12-20T00:00:00").getTime(),
  },
  living: {
    key: "living",
    title: "Viviendo juntos",
    badge: "En casa",
    dateLabel: "Desde el 20 jun 2026",
    timestamp: new Date("2026-06-20T00:00:00").getTime(),
  },
};

const MOOD_PRESETS = [
  { emoji: "🏠", label: "En casa" },
  { emoji: "💼", label: "Trabajando" },
  { emoji: "❤️", label: "Pensando en ti" },
  { emoji: "🛒", label: "De recados" },
  { emoji: "🚗", label: "En camino" },
  { emoji: "🍽️", label: "Cocinando" },
  { emoji: "😴", label: "Descansando" },
  { emoji: "✨", label: "De buen humor" },
];

const COUPLE_PHRASES = [
  "¿Lista para el abrazo más largo del mundo? Yo sí.",
  "No saques la lengua... Te estoy viendo.",
  "Creo que es una buena hora para que me des un beso.",
  "¡Mare que cosa!",
  "Te mataré. (A besos)",
  "Amego, ¿tiene un segarro?",
  "¿Por qué no jugamos un rato a algo?",
  "¿Se te ocurre alguna función nueva? Mándamela en el feedback.",
  "Yo no ronco, respiro fuerte.",
  "Ojalá Marta y Lobato se casen.",
  "Elías, no me olvido de ti...",
  "Deja de absorberme...",
  "En una pelea entre Paco y Maya, ¿quién ganaría?",
  "Debería estar besándote… y no programando.",
  "Ayer soñé con el amor de mi vida... Un GT3.",
];

// Estado en memoria de la pantalla Hoy
const state = {
  primaryMilestone: "together", // 'together' | 'living'
  nextEvent: null,
  recados: [],
  recadosFilter: "all", // 'all' | 'Angel' | 'Lily'
  statuses: {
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
  },
  selectedMoodEmoji: "🏠",
  selectedMoodVideo: null,
};

let tickerTimer = null;
let statusChannel = null;
let moodSheet = null;
let partnerSheet = null;
let profileSheet = null;
let recadoSheet = null;

// ==========================================================================
// Utilidades
// ==========================================================================
function toDbPlayerName(name) {
  const n = String(name || "").toLowerCase();
  if (n === "angel") return "Angel";
  if (n === "lily") return "Lily";
  return null;
}

function getAvatarForPlayer(key) {
  const lower = String(key || "").toLowerCase();
  try {
    const saved = localStorage.getItem(`user:${lower}:avatar`);
    if (saved) return saved;
  } catch {}
  return lower === "lily" ? "fotos/2.png" : "fotos/1.png";
}

function formatTodayHeader(date = new Date()) {
  return date.toLocaleDateString("es-ES", {
    weekday: "long",
    day: "numeric",
    month: "long",
  });
}

function formatRelativeTime(isoString) {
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

function splitDuration(ms) {
  const abs = Math.max(0, Math.abs(ms));
  const days = Math.floor(abs / 86_400_000);
  const hours = Math.floor((abs % 86_400_000) / 3_600_000);
  const minutes = Math.floor((abs % 3_600_000) / 60_000);
  const seconds = Math.floor((abs % 60_000) / 1_000);
  return { days, hours, minutes, seconds };
}

function pad2(n) {
  return String(n).padStart(2, "0");
}

function getLocalDateKey(date = new Date()) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(
    date.getDate()
  ).padStart(2, "0")}`;
}

function readHoyCache() {
  try {
    const raw = localStorage.getItem(HOY_CACHE_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

function writeHoyCache(patch) {
  try {
    const current = readHoyCache();
    localStorage.setItem(HOY_CACHE_KEY, JSON.stringify({ ...current, ...patch }));
  } catch {}
}

function getTimeGreeting(date = new Date()) {
  const h = date.getHours();
  if (h >= 7 && h < 14) return "Buenos días princesa ☀️";
  if (h >= 14 && h < 20) return "Buenas tardes cosa 🌇";
  return "Buenas noches cariño 🌙";
}

// ==========================================================================
// 1. Desbloqueo (30 días) usando Edge Function `check-pass` vía auth.js
// ==========================================================================
function isAppUnlocked() {
  try {
    const raw = localStorage.getItem(UNLOCK_KEY);
    const ts = raw ? parseInt(raw, 10) : 0;
    return Number.isFinite(ts) && Date.now() < ts;
  } catch {
    return false;
  }
}

function setAppUnlocked() {
  try {
    localStorage.setItem(UNLOCK_KEY, String(Date.now() + UNLOCK_WINDOW_MS));
  } catch {}
}

function clearAppUnlock() {
  try {
    localStorage.removeItem(UNLOCK_KEY);
  } catch {}
}

function initUnlockGate() {
  const gate = document.getElementById("unlock-gate");
  const greetingEl = document.getElementById("unlock-greeting");
  const form = document.getElementById("unlock-form");
  const input = document.getElementById("unlock-input");
  const errorEl = document.getElementById("unlock-error");
  const submitBtn = document.getElementById("unlock-submit");
  if (!gate || !form || !input) return;

  if (greetingEl) greetingEl.textContent = getTimeGreeting();

  const syncGate = () => {
    const unlocked = isAppUnlocked();
    gate.classList.toggle("is-hidden", unlocked);
    gate.setAttribute("aria-hidden", String(unlocked));
    document.body.classList.toggle("hig-sheet-open", !unlocked);
  };

  syncGate();

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const pass = input.value.trim();
    if (!pass) {
      if (errorEl) errorEl.textContent = "Introduce la contraseña.";
      return;
    }

    if (errorEl) errorEl.textContent = "";
    if (submitBtn) {
      submitBtn.disabled = true;
      submitBtn.textContent = "Verificando…";
    }

    try {
      const { data, error } = await supabase.functions.invoke("check-pass", {
        body: { pass },
      });
      if (error) throw error;

      if (data?.ok === true) {
        setAppUnlocked();
        input.value = "";
        syncGate();
        showToast("Desbloqueado por 30 días ✓");
      } else {
        if (errorEl) errorEl.textContent = "Contraseña incorrecta. Intenta de nuevo.";
      }
    } catch (err) {
      console.error("Error verificando check-pass:", err);
      if (errorEl) errorEl.textContent = "Error de conexión. Inténtalo de nuevo.";
    } finally {
      if (submitBtn) {
        submitBtn.disabled = false;
        submitBtn.textContent = "Desbloquear";
      }
    }
  });
}

// ==========================================================================
// 2. Cabecera y Bottom Sheet de Perfil / Ajustes
// ==========================================================================
function syncProfileUI() {
  const who = currentPlayerName(); // 'angel' | 'lily' | null
  const dbName = toDbPlayerName(who);
  const avatarSrc = getAvatarForPlayer(who || "angel");

  const headerAvatar = document.getElementById("header-profile-avatar");
  const headerBadge = document.getElementById("header-profile-badge");
  if (headerAvatar) headerAvatar.src = avatarSrc;
  if (headerBadge) {
    headerBadge.classList.toggle("hoy-profile-btn__badge--guest", !who);
  }

  const sheetAvatar = document.getElementById("profile-sheet-avatar");
  const sheetName = document.getElementById("profile-sheet-name");
  const sheetSub = document.getElementById("profile-sheet-sub");
  const authLink = document.getElementById("profile-auth-link");
  const logoutBtn = document.getElementById("profile-logout-btn");

  if (sheetAvatar) sheetAvatar.src = avatarSrc;
  if (sheetName) sheetName.textContent = dbName || "Invitado";
  if (sheetSub) {
    sheetSub.textContent = dbName
      ? `Sesión activa (@${who})`
      : "Inicia sesión para actualizar tu estado";
  }

  if (authLink) {
    authLink.href = dbName ? "user.html" : "login.html";
    const titleEl = authLink.querySelector("[data-auth-link-title]");
    if (titleEl) titleEl.textContent = dbName ? "Mi perfil y reloj de vida" : "Iniciar sesión";
  }

  if (logoutBtn) {
    logoutBtn.hidden = !dbName;
  }
}

function initProfileSheet() {
  const sheetEl = document.getElementById("sheet-profile");
  const backdropEl = document.getElementById("sheet-backdrop-profile");
  const triggerBtn = document.getElementById("open-profile-sheet");
  if (!sheetEl || !triggerBtn) return;

  profileSheet = createBottomSheet(sheetEl, backdropEl);
  syncProfileUI();

  triggerBtn.addEventListener("click", () => {
    syncProfileUI();
    syncThemeSegmentedUI();
    profileSheet?.open();
  });

  // Selector de tema Light / Dark conectado a theme.js
  const themeButtons = sheetEl.querySelectorAll("[data-theme-choice]");
  const syncThemeSegmentedUI = () => {
    const active =
      window.HomeOSTheme?.getTheme?.() ||
      document.documentElement.getAttribute("data-theme") ||
      "light";
    themeButtons.forEach((btn) => {
      const selected = btn.dataset.themeChoice === active;
      btn.setAttribute("aria-selected", String(selected));
      btn.classList.toggle("is-active", selected);
    });
  };

  themeButtons.forEach((btn) => {
    btn.addEventListener("click", () => {
      const choice = btn.dataset.themeChoice;
      withViewTransition(() => {
        window.HomeOSTheme?.applyTheme?.(choice, { persist: true });
        syncThemeSegmentedUI();
      });
    });
  });

  window.addEventListener("homeos:theme-change", syncThemeSegmentedUI);
  syncThemeSegmentedUI();

  // Cerrar sesión
  const logoutBtn = document.getElementById("profile-logout-btn");
  logoutBtn?.addEventListener("click", () => {
    logout();
    syncProfileUI();
    renderStatusPills();
    profileSheet?.close();
    showToast("Sesión cerrada");
  });

  // Bloquear manualmente la app
  const lockBtn = document.getElementById("profile-lock-btn");
  lockBtn?.addEventListener("click", () => {
    clearAppUnlock();
    profileSheet?.close();
    const gate = document.getElementById("unlock-gate");
    if (gate) {
      gate.classList.remove("is-hidden");
      gate.setAttribute("aria-hidden", "false");
      document.body.classList.add("hig-sheet-open");
    }
  });
}

// ==========================================================================
// 3. Status Pills en Tiempo Real (`partner_status` + clips de `videos/`)
// ==========================================================================
function loadStatusCache() {
  try {
    const raw = localStorage.getItem(STATUS_CACHE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw);
    for (const key of ["Angel", "Lily"]) {
      if (parsed?.[key]) {
        state.statuses[key] = { ...state.statuses[key], ...parsed[key] };
      }
    }
  } catch {}
}

function saveStatusCache() {
  try {
    localStorage.setItem(STATUS_CACHE_KEY, JSON.stringify(state.statuses));
  } catch {}
}

function applyStatusRow(row) {
  const key = toDbPlayerName(row?.player_name);
  if (!key) return;
  state.statuses[key] = {
    player_name: key,
    mood_emoji: row.mood_emoji || (key === "Lily" ? "🌸" : "✨"),
    mood_label: row.mood_label || "Disponible",
    video_index:
      Number.isInteger(Number(row.video_index)) && Number(row.video_index) >= 1
        ? Number(row.video_index)
        : null,
    updated_at: row.updated_at || null,
  };
  saveStatusCache();
}

function renderStatusPills() {
  const myDbName = toDbPlayerName(currentPlayerName());

  for (const key of ["Angel", "Lily"]) {
    const lower = key.toLowerCase();
    const pill = document.getElementById(`status-pill-${lower}`);
    if (!pill) continue;

    const item = state.statuses[key];
    const isMe = myDbName === key;
    pill.classList.toggle("status-pill--me", isMe);

    const avatarEl = pill.querySelector("[data-status-avatar]");
    const emojiEl = pill.querySelector("[data-status-emoji]");
    const nameEl = pill.querySelector("[data-status-name]");
    const labelEl = pill.querySelector("[data-status-label]");
    const timeEl = pill.querySelector("[data-status-time]");
    const videoDot = pill.querySelector("[data-status-video-dot]");

    if (avatarEl) avatarEl.src = getAvatarForPlayer(lower);
    if (emojiEl) emojiEl.textContent = item.mood_emoji || "✨";
    if (nameEl) nameEl.textContent = isMe ? `${key} (Tú)` : key;
    if (labelEl) labelEl.textContent = item.mood_label || "Disponible";
    if (timeEl) timeEl.textContent = formatRelativeTime(item.updated_at);
    if (videoDot) videoDot.hidden = !item.video_index;
  }
}

async function fetchPartnerStatuses() {
  try {
    const { data, error } = await supabase.from("partner_status").select("*");
    if (error) {
      console.warn("Fallback partner_status (error consulta):", error);
      return;
    }
    (data || []).forEach(applyStatusRow);
    renderStatusPills();
  } catch (err) {
    console.warn("Fallback partner_status (sin conexión):", err);
  }
}

function subscribePartnerStatus() {
  try {
    statusChannel = supabase
      .channel("partner_status_live")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "partner_status" },
        (payload) => {
          if (payload?.new) {
            applyStatusRow(payload.new);
            renderStatusPills();
          }
        }
      )
      .subscribe();
  } catch (err) {
    console.warn("No se pudo activar Realtime para partner_status:", err);
  }
}

async function saveMyPartnerStatus({ playerName, emoji, label, videoIndex }) {
  const payload = {
    player_name: playerName,
    mood_emoji: emoji,
    mood_label: label,
    video_index: videoIndex,
    updated_at: new Date().toISOString(),
  };

  // Actualización optimista inmediata
  applyStatusRow(payload);
  renderStatusPills();

  try {
    // Intento 1: upsert por player_name
    const { error: upsertErr } = await supabase
      .from("partner_status")
      .upsert(payload, { onConflict: "player_name" });

    if (!upsertErr) return { synced: true };

    // Intento 2 (fallback si player_name no tiene unique constraint): update o insert
    const { data: existing, error: selErr } = await supabase
      .from("partner_status")
      .select("player_name")
      .eq("player_name", playerName)
      .maybeSingle();

    if (selErr) throw selErr;

    if (existing) {
      const { error: updErr } = await supabase
        .from("partner_status")
        .update({
          mood_emoji: payload.mood_emoji,
          mood_label: payload.mood_label,
          video_index: payload.video_index,
          updated_at: payload.updated_at,
        })
        .eq("player_name", playerName);
      if (updErr) throw updErr;
    } else {
      const { error: insErr } = await supabase
        .from("partner_status")
        .insert(payload);
      if (insErr) throw insErr;
    }

    return { synced: true };
  } catch (err) {
    console.warn("Error sincronizando partner_status (usando caché local):", err);
    return { synced: false };
  }
}

function setVideoClipPreview(videoEl, wrapperEl, index) {
  if (!videoEl || !wrapperEl) return;
  if (!index) {
    videoEl.pause();
    videoEl.removeAttribute("src");
    videoEl.load();
    wrapperEl.classList.add("is-hidden");
    return;
  }

  wrapperEl.classList.remove("is-hidden");
  videoEl.muted = true;
  videoEl.loop = true;
  videoEl.playsInline = true;
  videoEl.setAttribute("playsinline", "");
  videoEl.setAttribute("webkit-playsinline", "");
  videoEl.src = `videos/${index}.mp4`;
  videoEl.load();
  videoEl.play().catch(() => {});
}

function initStatusSheets() {
  const moodSheetEl = document.getElementById("sheet-mood");
  const moodBackdrop = document.getElementById("sheet-backdrop-mood");
  const partnerSheetEl = document.getElementById("sheet-partner-status");
  const partnerBackdrop = document.getElementById("sheet-backdrop-partner");

  moodSheet = createBottomSheet(moodSheetEl, moodBackdrop);
  partnerSheet = createBottomSheet(partnerSheetEl, partnerBackdrop);

  const presetGrid = document.getElementById("mood-preset-grid");
  const labelInput = document.getElementById("mood-label-input");
  const previewWrap = document.getElementById("mood-clip-preview");
  const previewVideo = document.getElementById("mood-clip-video");
  const shuffleClipBtn = document.getElementById("mood-clip-shuffle");
  const clearClipBtn = document.getElementById("mood-clip-clear");
  const saveMoodBtn = document.getElementById("save-mood-btn");
  const moodTitleEl = document.getElementById("mood-sheet-title");

  // Render de presets de estado
  const syncSelectedPreset = () => {
    presetGrid?.querySelectorAll(".mood-chip").forEach((chip) => {
      const isMatch = chip.dataset.emoji === state.selectedMoodEmoji;
      chip.classList.toggle("is-selected", isMatch);
    });
  };

  if (presetGrid) {
    presetGrid.innerHTML = "";
    for (const preset of MOOD_PRESETS) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "mood-chip";
      btn.dataset.emoji = preset.emoji;
      btn.dataset.label = preset.label;
      btn.innerHTML = `<span class="mood-chip__emoji">${preset.emoji}</span><span>${preset.label}</span>`;
      btn.addEventListener("click", () => {
        state.selectedMoodEmoji = preset.emoji;
        if (labelInput) labelInput.value = preset.label;
        syncSelectedPreset();
      });
      presetGrid.appendChild(btn);
    }
  }

  shuffleClipBtn?.addEventListener("click", () => {
    let next = Math.floor(Math.random() * TOTAL_MOOD_VIDEOS) + 1;
    if (next === state.selectedMoodVideo) {
      next = (next % TOTAL_MOOD_VIDEOS) + 1;
    }
    state.selectedMoodVideo = next;
    setVideoClipPreview(previewVideo, previewWrap, next);
    if (clearClipBtn) clearClipBtn.hidden = false;
  });

  clearClipBtn?.addEventListener("click", () => {
    state.selectedMoodVideo = null;
    setVideoClipPreview(previewVideo, previewWrap, null);
    clearClipBtn.hidden = true;
  });

  moodSheetEl?.addEventListener("sheet:close", () => {
    previewVideo?.pause();
  });

  const partnerVideo = document.getElementById("partner-clip-video");
  const partnerVideoWrap = document.getElementById("partner-clip-preview");
  partnerSheetEl?.addEventListener("sheet:close", () => {
    partnerVideo?.pause();
  });

  function openMoodEditor(playerName) {
    const current = state.statuses[playerName];
    state.selectedMoodEmoji = current?.mood_emoji || "🏠";
    state.selectedMoodVideo = current?.video_index || null;

    if (moodTitleEl) moodTitleEl.textContent = `Estado de ${playerName}`;
    if (labelInput) labelInput.value = current?.mood_label || "";
    syncSelectedPreset();
    setVideoClipPreview(previewVideo, previewWrap, state.selectedMoodVideo);
    if (clearClipBtn) clearClipBtn.hidden = !state.selectedMoodVideo;

    moodSheet?.open();
  }

  function openPartnerViewer(playerName) {
    const item = state.statuses[playerName];
    const titleEl = document.getElementById("partner-status-title");
    const emojiEl = document.getElementById("partner-status-emoji");
    const labelEl = document.getElementById("partner-status-label");
    const timeEl = document.getElementById("partner-status-time");
    const loginCta = document.getElementById("partner-login-cta");

    if (titleEl) titleEl.textContent = `Estado de ${playerName}`;
    if (emojiEl) emojiEl.textContent = item.mood_emoji || "✨";
    if (labelEl) labelEl.textContent = item.mood_label || "Disponible";
    if (timeEl) timeEl.textContent = formatRelativeTime(item.updated_at);
    if (loginCta) loginCta.hidden = Boolean(currentPlayerName());

    setVideoClipPreview(partnerVideo, partnerVideoWrap, item.video_index);
    partnerSheet?.open();
  }

  // Click en cada pill de estado
  for (const key of ["Angel", "Lily"]) {
    const pill = document.getElementById(`status-pill-${key.toLowerCase()}`);
    pill?.addEventListener("click", () => {
      const myDbName = toDbPlayerName(currentPlayerName());
      if (myDbName === key) {
        openMoodEditor(key);
      } else {
        openPartnerViewer(key);
      }
    });
  }

  saveMoodBtn?.addEventListener("click", async () => {
    const myDbName = toDbPlayerName(currentPlayerName());
    if (!myDbName) {
      moodSheet?.close();
      showToast("Inicia sesión para actualizar tu estado");
      return;
    }

    const label = (labelInput?.value || "").trim() || "Disponible";
    saveMoodBtn.disabled = true;
    saveMoodBtn.textContent = "Guardando…";

    const { synced } = await saveMyPartnerStatus({
      playerName: myDbName,
      emoji: state.selectedMoodEmoji,
      label,
      videoIndex: state.selectedMoodVideo,
    });

    saveMoodBtn.disabled = false;
    saveMoodBtn.textContent = "Actualizar estado";
    moodSheet?.close();
    showToast(synced ? "Estado actualizado ✓" : "Guardado en local (sin conexión)");
  });

  loadStatusCache();
  renderStatusPills();
  subscribePartnerStatus();
}

// ==========================================================================
// 4. Widget Contador Compacto (2 Vistas Deslizables)
// ==========================================================================
function renderCoupleCounter(nowMs) {
  const primary = MILESTONES[state.primaryMilestone];
  const secondary =
    state.primaryMilestone === "together" ? MILESTONES.living : MILESTONES.together;

  const primaryDiff = nowMs - primary.timestamp;
  const secondaryDiff = nowMs - secondary.timestamp;
  const p = splitDuration(primaryDiff);
  const s = splitDuration(secondaryDiff);

  const eyebrowEl = document.getElementById("couple-eyebrow");
  const badgeEl = document.getElementById("couple-badge");
  const daysEl = document.getElementById("couple-days");
  const unitEl = document.getElementById("couple-unit");
  const clockEl = document.getElementById("couple-clock");

  const subTitleEl = document.getElementById("couple-sub-title");
  const subDateEl = document.getElementById("couple-sub-date");
  const subValEl = document.getElementById("couple-sub-value");

  if (eyebrowEl) eyebrowEl.textContent = primary.title;
  if (badgeEl) badgeEl.textContent = primaryDiff >= 0 ? primary.badge : "Muy pronto";
  if (daysEl) daysEl.textContent = String(p.days);
  if (unitEl) unitEl.textContent = p.days === 1 ? "día" : "días";
  if (clockEl) {
    clockEl.textContent = `${pad2(p.hours)}:${pad2(p.minutes)}:${pad2(p.seconds)}`;
  }

  if (subTitleEl) subTitleEl.textContent = secondary.title;
  if (subDateEl) subDateEl.textContent = secondary.dateLabel;
  if (subValEl) {
    subValEl.textContent =
      secondaryDiff >= 0
        ? `${s.days} ${s.days === 1 ? "día" : "días"}`
        : `Faltan ${s.days} d`;
  }
}

function renderNextEventCounter(nowMs) {
  const ev = state.nextEvent;
  if (!ev) return;

  const titleEl = document.getElementById("next-event-title");
  const dateEl = document.getElementById("next-event-date");
  const dEl = document.getElementById("ev-days");
  const hEl = document.getElementById("ev-hours");
  const mEl = document.getElementById("ev-mins");
  const sEl = document.getElementById("ev-secs");

  if (titleEl) titleEl.textContent = `${ev.emoji || "🎉"} ${ev.titulo}`;
  if (dateEl) {
    dateEl.textContent = new Date(ev.fechaMs).toLocaleDateString("es-ES", {
      weekday: "short",
      day: "numeric",
      month: "long",
      year: "numeric",
    });
  }

  const diff = ev.fechaMs - nowMs;
  const t = splitDuration(diff);
  if (dEl) dEl.textContent = String(t.days);
  if (hEl) hEl.textContent = pad2(t.hours);
  if (mEl) mEl.textContent = pad2(t.minutes);
  if (sEl) sEl.textContent = pad2(t.seconds);
}

function startCountersTicker() {
  const tick = () => {
    const now = Date.now();
    renderCoupleCounter(now);
    renderNextEventCounter(now);

    const delay = 1000 - (now % 1000) + 12;
    tickerTimer = setTimeout(tick, delay);
  };

  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) {
      clearTimeout(tickerTimer);
      tick();
      renderStatusPills();
    }
  });

  tick();
}

async function loadNextEvent() {
  const { event } = await fetchProximoEvento();
  state.nextEvent = event;
  writeHoyCache({ nextEvent: event });
  renderNextEventCounter(Date.now());
}

function initCounterCarousel() {
  const carousel = document.getElementById("hoy-carousel");
  const dots = document.querySelectorAll(".hoy-dot");
  const swapBtn = document.getElementById("couple-swap-btn");

  // Permitir alternar protagonismo entre "Tiempo juntos" y "Viviendo juntos"
  swapBtn?.addEventListener("click", () => {
    withViewTransition(() => {
      state.primaryMilestone =
        state.primaryMilestone === "together" ? "living" : "together";
      renderCoupleCounter(Date.now());
    });
  });

  // Sincronización de puntos del carrusel con scroll-snap
  if (carousel && dots.length > 0) {
    let rafId = null;
    const updateDots = () => {
      const width = carousel.clientWidth || 1;
      const idx = Math.round(carousel.scrollLeft / width);
      dots.forEach((dot, i) => {
        dot.setAttribute("aria-selected", String(i === idx));
      });
    };

    carousel.addEventListener(
      "scroll",
      () => {
        if (rafId) cancelAnimationFrame(rafId);
        rafId = requestAnimationFrame(updateDots);
      },
      { passive: true }
    );

    dots.forEach((dot, i) => {
      dot.addEventListener("click", () => {
        carousel.scrollTo({
          left: i * carousel.clientWidth,
          behavior: "smooth",
        });
      });
    });
  }

  startCountersTicker();
}

// ==========================================================================
// 5. Bloque "Pendientes de hoy" (conectado a `recados.js`)
// ==========================================================================
function renderRecados() {
  const listEl = document.getElementById("hoy-recados-list");
  const countEl = document.getElementById("hoy-recados-count");
  if (!listEl) return;

  const filtered = state.recados.filter((item) => {
    if (state.recadosFilter === "all") return true;
    return item.nombre === state.recadosFilter;
  });

  if (countEl) countEl.textContent = String(filtered.length);

  if (filtered.length === 0) {
    listEl.innerHTML = `
      <li class="hoy-empty">
        <span class="hoy-empty__icon" aria-hidden="true">✨</span>
        <p class="hoy-empty__text">Todo al día por hoy</p>
      </li>
    `;
    return;
  }

  listEl.innerHTML = "";
  const visibleItems = filtered.slice(0, 6);

  for (const recado of visibleItems) {
    const li = document.createElement("li");
    li.className = "hig-list-row recado-row";

    const checkBtn = document.createElement("button");
    checkBtn.type = "button";
    checkBtn.className = "recado-check";
    checkBtn.setAttribute("aria-label", `Completar: ${recado.texto}`);
    checkBtn.innerHTML = `<span class="recado-check__circle" aria-hidden="true"></span>`;

    const textSpan = document.createElement("span");
    textSpan.className = "recado-row__text";
    textSpan.textContent = recado.texto;

    const ownerTag = document.createElement("span");
    const isLily = String(recado.nombre).toLowerCase() === "lily";
    ownerTag.className = `recado-owner-tag ${
      isLily ? "recado-owner-tag--lily" : "recado-owner-tag--angel"
    }`;
    ownerTag.textContent = recado.nombre;

    checkBtn.addEventListener("click", async () => {
      if (li.classList.contains("is-done")) return;
      li.classList.add("is-done");
      checkBtn.querySelector(".recado-check__circle").textContent = "✓";

      const { error } = await toggleRecado(recado.id, true);
      if (error) {
        console.error("Error al completar recado:", error);
        li.classList.remove("is-done");
        checkBtn.querySelector(".recado-check__circle").textContent = "";
        showToast("No se pudo actualizar el pendiente");
        return;
      }

      showToast("Pendiente completado ✓");
      setTimeout(() => {
        state.recados = state.recados.filter((r) => r.id !== recado.id);
        writeHoyCache({ recados: state.recados });
        renderRecados();
      }, 360);
    });

    li.append(checkBtn, textSpan, ownerTag);
    listEl.appendChild(li);
  }

  if (filtered.length > visibleItems.length) {
    const moreLi = document.createElement("li");
    moreLi.innerHTML = `<a class="hoy-list-footer" href="hogar.html#tareas">Ver los ${filtered.length} pendientes →</a>`;
    listEl.appendChild(moreLi);
  }
}

async function loadPendingRecados() {
  try {
    const { data, error } = await fetchRecados({ onlyPending: true });
    if (error) {
      console.warn("Error al cargar recados pendientes:", error);
      renderRecados();
      return;
    }
    state.recados = data || [];
    writeHoyCache({ recados: state.recados });
    renderRecados();
  } catch (err) {
    console.warn("Error de red al cargar recados:", err);
    renderRecados();
  }
}

function initRecadosWidget() {
  // Filtros rápidos Todos / Angel / Lily
  const filterBtns = document.querySelectorAll("[data-recado-filter]");
  filterBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      state.recadosFilter = btn.dataset.recadoFilter || "all";
      filterBtns.forEach((b) => {
        const active = b === btn;
        b.setAttribute("aria-selected", String(active));
        b.classList.toggle("is-active", active);
      });
      renderRecados();
    });
  });

  // Bottom Sheet para añadir recado rápido
  const sheetEl = document.getElementById("sheet-recado");
  const backdropEl = document.getElementById("sheet-backdrop-recado");
  const openBtn = document.getElementById("open-add-recado-sheet");
  const form = document.getElementById("quick-recado-form");
  const textInput = document.getElementById("quick-recado-text");
  const ownerInput = document.getElementById("quick-recado-owner");
  const ownerBtns = sheetEl?.querySelectorAll("[data-recado-owner]") || [];

  recadoSheet = createBottomSheet(sheetEl, backdropEl);

  const selectOwner = (owner) => {
    if (ownerInput) ownerInput.value = owner;
    ownerBtns.forEach((b) => {
      const active = b.dataset.recadoOwner === owner;
      b.setAttribute("aria-selected", String(active));
      b.classList.toggle("is-active", active);
    });
  };

  ownerBtns.forEach((b) => {
    b.addEventListener("click", () => selectOwner(b.dataset.recadoOwner));
  });

  openBtn?.addEventListener("click", () => {
    const defaultOwner = toDbPlayerName(currentPlayerName()) || "Angel";
    selectOwner(defaultOwner);
    recadoSheet?.open();
    setTimeout(() => textInput?.focus(), 220);
  });

  form?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const nombre = ownerInput?.value || "Angel";
    const texto = textInput?.value.trim() || "";
    if (!texto) {
      showToast("Escribe qué queda pendiente");
      return;
    }

    const submitBtn = document.getElementById("quick-recado-submit");
    if (submitBtn) {
      submitBtn.disabled = true;
      submitBtn.textContent = "Guardando…";
    }

    const { data, error } = await createRecado({ nombre, texto });

    if (submitBtn) {
      submitBtn.disabled = false;
      submitBtn.textContent = "Añadir pendiente";
    }

    if (error) {
      console.error("Error creando recado:", error);
      showToast("No se pudo guardar el pendiente");
      return;
    }

    if (data) {
      state.recados.push(data);
      writeHoyCache({ recados: state.recados });
    } else {
      await loadPendingRecados();
    }

    if (textInput) textInput.value = "";
    renderRecados();
    recadoSheet?.close();
    showToast("Pendiente añadido ✓");
  });
}

// ==========================================================================
// 5.5 Resumen "Qué comemos hoy" (conectado a `menu_semanal`)
// ==========================================================================
function renderMenuDeHoy(menuData) {
  const card = document.getElementById("hoy-menu-card");
  const comidaRow = document.getElementById("hoy-menu-comida-row");
  const comidaText = document.getElementById("hoy-menu-comida-text");
  const cenaRow = document.getElementById("hoy-menu-cena-row");
  const cenaText = document.getElementById("hoy-menu-cena-text");
  if (!card) return;

  const comida = menuData?.comida || "";
  const cena = menuData?.cena || "";

  if (!comida && !cena) {
    card.hidden = true;
    return;
  }

  if (comidaRow && comidaText) {
    comidaRow.hidden = !comida;
    comidaText.textContent = comida;
  }
  if (cenaRow && cenaText) {
    cenaRow.hidden = !cena;
    cenaText.textContent = cena;
  }
  card.hidden = false;
}

async function loadMenuDeHoy() {
  const todayIso = ((new Date().getDay() + 6) % 7) + 1; // 1 = Lunes .. 7 = Domingo
  const dateStr = getLocalDateKey();

  try {
    const { data, error } = await supabase
      .from("menu_semanal")
      .select("tipo, plato")
      .eq("dia_semana", todayIso);

    if (error || !Array.isArray(data)) return;

    const menuHoy = {
      dateStr,
      comida: data.find((r) => r.tipo === "comida")?.plato?.trim() || "",
      cena: data.find((r) => r.tipo === "cena")?.plato?.trim() || "",
    };
    writeHoyCache({ menuHoy });
    renderMenuDeHoy(menuHoy);
  } catch (err) {
    console.warn("No se pudo cargar el menú de hoy:", err);
  }
}

// ==========================================================================
// 5.6 Tarjeta "✨ Un recuerdo" (foto diaria determinista de `media_galeria`)
// ==========================================================================
function getDailySeedHash(date = new Date()) {
  const key = getLocalDateKey(date);
  let hash = 2166136261;
  for (let i = 0; i < key.length; i++) {
    hash ^= key.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function renderRecuerdoDelDia(item) {
  const card = document.getElementById("hoy-memory-card");
  const imgEl = document.getElementById("hoy-memory-img");
  const descEl = document.getElementById("hoy-memory-desc");
  const dateEl = document.getElementById("hoy-memory-date");
  if (!card || !imgEl) return;

  if (!item?.publicUrl) {
    card.hidden = true;
    return;
  }

  imgEl.src = item.publicUrl;
  imgEl.alt = item.description || "Recuerdo del día";
  card.href =
    item.id != null
      ? `nosotros.html?recuerdo=${encodeURIComponent(item.id)}#recuerdos`
      : "nosotros.html#recuerdos";

  const formattedDate = item.created_at
    ? new Date(item.created_at).toLocaleDateString("es-ES", {
        day: "numeric",
        month: "long",
        year: "numeric",
      })
    : "";

  if (descEl) {
    descEl.textContent = item.description?.trim() || "Vuelve a ver este momento";
  }
  if (dateEl) {
    dateEl.textContent = formattedDate;
  }
  card.hidden = false;
}

async function loadRecuerdoDelDia() {
  const dateStr = getLocalDateKey();

  try {
    const { data, error } = await supabase
      .from("media_galeria")
      .select("id, file_path, file_type, description, created_at")
      .eq("file_type", "image")
      .order("id", { ascending: true });

    if (error || !Array.isArray(data) || data.length === 0) {
      writeHoyCache({ recuerdoHoy: { dateStr, publicUrl: "" } });
      renderRecuerdoDelDia(null);
      return;
    }

    const idx = getDailySeedHash() % data.length;
    const item = data[idx];
    const { data: pub } = supabase.storage
      .from("galeria")
      .getPublicUrl(item.file_path);

    const snapshot = {
      id: item.id,
      dateStr,
      publicUrl: pub?.publicUrl || "",
      description: item.description || "",
      created_at: item.created_at || null,
    };
    writeHoyCache({ recuerdoHoy: snapshot });
    renderRecuerdoDelDia(snapshot);
  } catch (err) {
    console.warn("No se pudo cargar el recuerdo del día:", err);
  }
}

function hydrateHoyFromCache() {
  const cache = readHoyCache();
  const todayKey = getLocalDateKey();

  if (cache.nextEvent) {
    state.nextEvent = cache.nextEvent;
    renderNextEventCounter(Date.now());
  }
  if (Array.isArray(cache.recados)) {
    state.recados = cache.recados;
    renderRecados();
  }
  if (cache.menuHoy?.dateStr === todayKey) {
    renderMenuDeHoy(cache.menuHoy);
  }
  if (cache.recuerdoHoy?.dateStr === todayKey) {
    renderRecuerdoDelDia(cache.recuerdoHoy);
  }
}

// ==========================================================================
// 6. Frase Rotativa (Esencia preservada)
// ==========================================================================
function initPhraseCard() {
  const card = document.getElementById("hoy-phrase-card");
  const textEl = document.getElementById("hoy-phrase-text");
  if (!card || !textEl) return;

  let lastIdx = -1;
  const pickNext = () => {
    let idx;
    do {
      idx = Math.floor(Math.random() * COUPLE_PHRASES.length);
    } while (idx === lastIdx && COUPLE_PHRASES.length > 1);
    lastIdx = idx;

    textEl.style.opacity = "0";
    setTimeout(() => {
      textEl.textContent = `“${COUPLE_PHRASES[idx]}”`;
      textEl.style.opacity = "1";
    }, 150);
  };

  pickNext();
  setInterval(pickNext, 60_000);
  card.addEventListener("click", pickNext);
}

// ==========================================================================
// 7. Registro Service Worker + Auto-Update Toast
// ==========================================================================
function initServiceWorker() {
  if (!("serviceWorker" in navigator)) return;

  window.addEventListener("load", () => {
    navigator.serviceWorker
      .register("./service-worker.js")
      .catch((err) => console.warn("Error registrando Service Worker:", err));
  });

  navigator.serviceWorker.addEventListener("message", (event) => {
    if (event.data?.type === "NEW_VERSION_AVAILABLE") {
      showToast("Actualizando a la última versión…", 1800);
      setTimeout(() => window.location.reload(), 1000);
    }
  });
}

// ==========================================================================
// Arranque de la pantalla Hoy
// ==========================================================================
document.addEventListener("DOMContentLoaded", () => {
  const dateEl = document.getElementById("hoy-date");
  if (dateEl) dateEl.textContent = formatTodayHeader();

  mountTabBar({ activeTab: "hoy" });
  initUnlockGate();
  initProfileSheet();
  initStatusSheets();
  initCounterCarousel();
  initRecadosWidget();
  initPhraseCard();
  initServiceWorker();

  // Render instantáneo (0ms) desde caché local + revalidación paralela en Supabase
  hydrateHoyFromCache();
  Promise.all([
    fetchPartnerStatuses(),
    loadNextEvent(),
    loadMenuDeHoy(),
    loadRecuerdoDelDia(),
    loadPendingRecados(),
  ]);
});

window.addEventListener("beforeunload", () => {
  if (statusChannel) {
    supabase.removeChannel(statusChannel);
  }
});

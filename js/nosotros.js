// ==========================================================================
// Home OS — Módulo Nosotros (nosotros.html)
// 3 secciones: Recuerdos (media_galeria + WebP), Wishlist (Realtime) y Fechas
// ==========================================================================

import { supabase, currentPlayerName } from "../auth.js";
import {
  mountTabBar,
  createBottomSheet,
  showToast,
  withViewTransition,
} from "./nav.js";
import {
  FIXED_BIRTHDAYS,
  getNextAnnualDateMs,
  fetchEventos,
  createEvento,
  deleteEvento,
} from "../eventos.js";

// ==========================================================================
// Constantes
// ==========================================================================
const NOSOTROS_CACHE_KEY = "homeos_cache_nosotros";

const TRASH_SVG = `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18"/><path d="M8 6V4.5A1.5 1.5 0 0 1 9.5 3h5A1.5 1.5 0 0 1 16 4.5V6"/><path d="M19 6l-1 13.5A2 2 0 0 1 16 21.5H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6M14 11v6"/></svg>`;

const TAB_ADD_LABELS = {
  recuerdos: "Recuerdo",
  wishlist: "Idea",
  fechas: "Evento",
};

const WISH_CATEGORIES = [
  { id: "Todos", emoji: "💫" },
  { id: "Restaurantes", emoji: "🍽️" },
  { id: "Pelis y Series", emoji: "🎬" },
  { id: "Viajes", emoji: "✈️" },
  { id: "Regalos", emoji: "🎁" },
  { id: "Planes", emoji: "✨" },
];

const WISH_CATEGORY_EMOJIS = Object.fromEntries(
  WISH_CATEGORIES.map((c) => [c.id, c.emoji])
);

// ==========================================================================
// Estado en memoria
// ==========================================================================
const state = {
  activeTab: "recuerdos",
  mediaItems: [],
  lightboxIndex: -1,
  pendingRecuerdoId: null,
  selectedFile: null,
  previewObjectUrl: null,
  wishItems: [],
  wishFilter: "Todos",
  wishDoneExpanded: false,
  editingWishId: null,
  fechasItems: [],
  pendingConfirmAction: null,
};

let recuerdoSheet = null;
let wishSheet = null;
let eventoSheet = null;
let confirmSheet = null;
let realtimeChannel = null;
let fechasTicker = null;

// ==========================================================================
// Utilidades
// ==========================================================================
function toDbPlayerName(name) {
  const n = String(name || "").toLowerCase();
  if (n === "angel") return "Angel";
  if (n === "lily") return "Lily";
  return null;
}

function getActiveAuthor() {
  return toDbPlayerName(currentPlayerName()) || "Angel";
}

function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 KB";
  if (bytes >= 1_048_576) return `${(bytes / 1_048_576).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

function parseSafeHttpUrl(raw) {
  const trimmed = String(raw || "").trim();
  if (!trimmed) return null;
  const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const url = new URL(candidate);
    if (url.protocol === "http:" || url.protocol === "https:") {
      return url.href;
    }
  } catch {}
  return null;
}

function splitDuration(ms) {
  const abs = Math.max(0, ms);
  return {
    days: Math.floor(abs / 86_400_000),
    hours: Math.floor((abs % 86_400_000) / 3_600_000),
    minutes: Math.floor((abs % 3_600_000) / 60_000),
    seconds: Math.floor((abs % 60_000) / 1_000),
  };
}

function saveNosotrosCache() {
  try {
    // Solo metadatos ligeros (sin binarios)
    const snapshot = {
      mediaItems: state.mediaItems.map((m) => ({
        id: m.id,
        file_path: m.file_path,
        file_type: m.file_type,
        description: m.description,
        created_at: m.created_at,
        publicUrl: m.publicUrl,
      })),
      wishItems: state.wishItems,
      fechasItems: state.fechasItems,
    };
    localStorage.setItem(NOSOTROS_CACHE_KEY, JSON.stringify(snapshot));
  } catch {}
}

function tryOpenPendingRecuerdo({ fromServer = false } = {}) {
  if (!state.pendingRecuerdoId) return;

  const idx = state.mediaItems.findIndex(
    (item) => String(item.id) === String(state.pendingRecuerdoId)
  );

  if (idx >= 0) {
    state.pendingRecuerdoId = null;
    history.replaceState(null, "", "nosotros.html#recuerdos");
    openLightbox(idx);
  } else if (fromServer) {
    state.pendingRecuerdoId = null;
    history.replaceState(null, "", "nosotros.html#recuerdos");
  }
}

function hydrateNosotrosFromCache() {
  try {
    const raw = localStorage.getItem(NOSOTROS_CACHE_KEY);
    if (!raw) return;
    const snap = JSON.parse(raw);
    if (Array.isArray(snap.mediaItems)) state.mediaItems = snap.mediaItems;
    if (Array.isArray(snap.wishItems)) state.wishItems = snap.wishItems;
    if (Array.isArray(snap.fechasItems)) state.fechasItems = snap.fechasItems;

    renderRecuerdosGrid();
    renderWishlist();
    renderFechasList();
    tryOpenPendingRecuerdo({ fromServer: false });
  } catch {}
}

function pad2(n) {
  return String(n).padStart(2, "0");
}

// ==========================================================================
// Confirmación destructiva reutilizable (Bottom Sheet, zero confirm())
// ==========================================================================
function askConfirm({ title, message, confirmLabel = "Eliminar", onConfirm }) {
  const titleEl = document.getElementById("confirm-sheet-title");
  const msgEl = document.getElementById("confirm-sheet-message");
  const okBtn = document.getElementById("confirm-sheet-ok");
  if (titleEl) titleEl.textContent = title || "Confirmar eliminación";
  if (msgEl) msgEl.textContent = message || "Esta acción no se puede deshacer.";
  if (okBtn) okBtn.textContent = confirmLabel;
  state.pendingConfirmAction = onConfirm;
  confirmSheet?.open();
}

function initConfirmSheet() {
  const sheetEl = document.getElementById("sheet-confirm");
  const backdropEl = document.getElementById("sheet-backdrop-confirm");
  const okBtn = document.getElementById("confirm-sheet-ok");
  confirmSheet = createBottomSheet(sheetEl, backdropEl);

  okBtn?.addEventListener("click", async () => {
    const fn = state.pendingConfirmAction;
    state.pendingConfirmAction = null;
    confirmSheet?.close();
    if (typeof fn === "function") {
      await fn();
    }
  });

  sheetEl?.addEventListener("sheet:close", () => {
    state.pendingConfirmAction = null;
    // Mantener el scroll bloqueado si el Lightbox sigue abierto detrás
    if (state.lightboxIndex >= 0) {
      document.body.classList.add("hig-sheet-open");
    }
  });
}

// ==========================================================================
// Navegación interna (Segmented Control: Recuerdos / Wishlist / Fechas)
// ==========================================================================
function switchNosotrosTab(tabId, { updateHash = true } = {}) {
  const valid = ["recuerdos", "wishlist", "fechas"];
  const next = valid.includes(tabId) ? tabId : "recuerdos";
  state.activeTab = next;

  const applyDOM = () => {
    document.querySelectorAll("[data-nosotros-tab]").forEach((btn) => {
      const active = btn.dataset.nosotrosTab === next;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-selected", String(active));
    });

    for (const id of valid) {
      const panel = document.getElementById(`panel-${id}`);
      if (panel) panel.hidden = id !== next;
    }

    const addLabel = document.getElementById("nosotros-primary-add-label");
    if (addLabel) addLabel.textContent = TAB_ADD_LABELS[next] || "Añadir";
  };

  withViewTransition(applyDOM);

  if (updateHash && location.hash !== `#${next}`) {
    history.replaceState(null, "", `#${next}`);
  }
}

function initInternalNavigation() {
  document.querySelectorAll("[data-nosotros-tab]").forEach((btn) => {
    btn.addEventListener("click", () => switchNosotrosTab(btn.dataset.nosotrosTab));
  });

  document.getElementById("nosotros-primary-add")?.addEventListener("click", () => {
    if (state.activeTab === "recuerdos") {
      openRecuerdoSheet();
    } else if (state.activeTab === "wishlist") {
      openWishSheet(null);
    } else if (state.activeTab === "fechas") {
      openEventoSheet();
    }
  });

  const initialHash = location.hash.replace(/^#/, "").toLowerCase();
  if (["recuerdos", "wishlist", "fechas"].includes(initialHash)) {
    switchNosotrosTab(initialHash, { updateHash: false });
  }
}

// ==========================================================================
// SECCIÓN 1: RECUERDOS (`media_galeria` + bucket `galeria` + compresión WebP)
// ==========================================================================

/**
 * Comprime una imagen en cliente usando <canvas> a WebP (calidad 0.82, maxWidth 1600px).
 * Si el navegador no soportara codificación WebP, hace fallback seguro a JPEG.
 */
async function compressImageToWebP(file, { maxWidth = 1600, quality = 0.82 } = {}) {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("No se pudo leer la imagen"));
      el.src = objectUrl;
    });

    const srcW = img.naturalWidth || img.width;
    const srcH = img.naturalHeight || img.height;
    const scale = srcW > maxWidth ? maxWidth / srcW : 1;
    const targetW = Math.max(1, Math.round(srcW * scale));
    const targetH = Math.max(1, Math.round(srcH * scale));

    const canvas = document.createElement("canvas");
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas 2D no disponible");

    ctx.drawImage(img, 0, 0, targetW, targetH);

    const webpBlob = await new Promise((resolve) =>
      canvas.toBlob((b) => resolve(b), "image/webp", quality)
    );

    if (webpBlob && webpBlob.type === "image/webp") {
      return {
        blob: webpBlob,
        ext: "webp",
        mime: "image/webp",
        width: targetW,
        height: targetH,
      };
    }

    // Fallback JPEG si el navegador no codifica WebP
    const jpegBlob = await new Promise((resolve) =>
      canvas.toBlob((b) => resolve(b), "image/jpeg", 0.85)
    );
    if (jpegBlob) {
      return {
        blob: jpegBlob,
        ext: "jpg",
        mime: "image/jpeg",
        width: targetW,
        height: targetH,
      };
    }

    const fallbackExt = file.name.split(".").pop()?.toLowerCase() || "jpg";
    return {
      blob: file,
      ext: fallbackExt,
      mime: file.type || "image/jpeg",
      width: srcW,
      height: srcH,
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

async function loadMediaGaleria() {
  try {
    const { data, error } = await supabase
      .from("media_galeria")
      .select("*")
      .order("created_at", { ascending: false });

    if (error) throw error;

    state.mediaItems = (data || []).map((item) => {
      const { data: pub } = supabase.storage
        .from("galeria")
        .getPublicUrl(item.file_path);
      return {
        ...item,
        publicUrl: pub?.publicUrl || "",
      };
    });
    saveNosotrosCache();
  } catch (err) {
    console.warn("Error cargando media_galeria:", err);
  }
  renderRecuerdosGrid();
  tryOpenPendingRecuerdo({ fromServer: true });
}

function renderRecuerdosGrid() {
  const wrap = document.getElementById("recuerdos-grid-wrap");
  const countEl = document.getElementById("recuerdos-count");
  if (!wrap) return;

  const total = state.mediaItems.length;
  if (countEl) {
    countEl.textContent = `${total} ${total === 1 ? "recuerdo" : "recuerdos"}`;
  }

  wrap.innerHTML = "";

  if (total === 0) {
    const empty = document.createElement("div");
    empty.className = "hig-card nosotros-empty";
    empty.innerHTML = `
      <span class="nosotros-empty__icon" aria-hidden="true">📸</span>
      <p class="nosotros-empty__title">Aún no hay recuerdos</p>
      <p class="nosotros-empty__sub">Pulsa + Recuerdo para subir vuestra primera foto o vídeo.</p>
    `;
    wrap.appendChild(empty);
    return;
  }

  const grid = document.createElement("div");
  grid.className = "photos-grid";

  state.mediaItems.forEach((item, index) => {
    const tile = document.createElement("button");
    tile.type = "button";
    tile.className = "photo-tile";
    tile.setAttribute("aria-label", item.description || `Abrir recuerdo ${index + 1}`);
    tile.addEventListener("click", () => openLightbox(index));

    if (item.file_type === "video") {
      const vid = document.createElement("video");
      vid.className = "photo-tile__media";
      vid.muted = true;
      vid.playsInline = true;
      vid.setAttribute("muted", "");
      vid.setAttribute("playsinline", "");
      vid.setAttribute("webkit-playsinline", "");
      vid.preload = "metadata";
      vid.src = item.publicUrl.includes("#")
        ? item.publicUrl
        : `${item.publicUrl}#t=0.001`;
      tile.appendChild(vid);

      const badge = document.createElement("span");
      badge.className = "photo-tile__video-badge";
      badge.setAttribute("aria-hidden", "true");
      badge.textContent = "▶";
      tile.appendChild(badge);
    } else {
      const img = document.createElement("img");
      img.className = "photo-tile__media";
      img.src = item.publicUrl;
      img.alt = item.description || "Foto de la galería";
      img.loading = "lazy";
      img.decoding = "async";
      tile.appendChild(img);
    }

    grid.appendChild(tile);
  });

  wrap.appendChild(grid);
}

// --- Lightbox HIG + Zoom Táctil (Pinch 2 dedos, Doble Toque y Paneo) ---
const lightboxZoom = { scale: 1, tx: 0, ty: 0 };

function clampLightboxPan(tx, ty, scale) {
  if (scale <= 1) return { tx: 0, ty: 0 };
  const stage = document.getElementById("lightbox-stage");
  const imgEl = document.getElementById("lightbox-img");
  if (!stage || !imgEl) return { tx: 0, ty: 0 };

  const baseW = imgEl.offsetWidth || 0;
  const baseH = imgEl.offsetHeight || 0;
  const stageW = stage.clientWidth || 0;
  const stageH = stage.clientHeight || 0;

  const maxX = Math.max(0, (baseW * scale - stageW) / 2);
  const maxY = Math.max(0, (baseH * scale - stageH) / 2);

  return {
    tx: Math.min(maxX, Math.max(-maxX, tx)),
    ty: Math.min(maxY, Math.max(-maxY, ty)),
  };
}

function applyLightboxTransform({ animate = false } = {}) {
  const imgEl = document.getElementById("lightbox-img");
  if (!imgEl) return;

  const clamped = clampLightboxPan(lightboxZoom.tx, lightboxZoom.ty, lightboxZoom.scale);
  lightboxZoom.tx = clamped.tx;
  lightboxZoom.ty = clamped.ty;

  imgEl.style.transition = animate
    ? "transform 220ms cubic-bezier(0.32, 0.72, 0, 1)"
    : "none";
  imgEl.style.transform =
    lightboxZoom.scale <= 1 && lightboxZoom.tx === 0 && lightboxZoom.ty === 0
      ? ""
      : `translate3d(${lightboxZoom.tx}px, ${lightboxZoom.ty}px, 0) scale(${lightboxZoom.scale})`;
}

function resetLightboxZoom(animate = false) {
  lightboxZoom.scale = 1;
  lightboxZoom.tx = 0;
  lightboxZoom.ty = 0;
  applyLightboxTransform({ animate });
}

function resetLightboxVideo(vidEl) {
  if (!vidEl) return;
  vidEl.pause();
  try {
    vidEl.currentTime = 0;
  } catch {}
  vidEl.removeAttribute("src");
  vidEl.load();
  vidEl.hidden = true;
}

function openLightbox(index) {
  if (index < 0 || index >= state.mediaItems.length) return;
  state.lightboxIndex = index;

  const box = document.getElementById("recuerdo-lightbox");
  const imgEl = document.getElementById("lightbox-img");
  const vidEl = document.getElementById("lightbox-video");
  const counterEl = document.getElementById("lightbox-counter");
  const descEl = document.getElementById("lightbox-desc");
  const dateEl = document.getElementById("lightbox-date");
  if (!box || !imgEl || !vidEl) return;

  const item = state.mediaItems[index];

  resetLightboxZoom(false);
  resetLightboxVideo(vidEl);
  imgEl.removeAttribute("src");
  imgEl.hidden = true;

  if (item.file_type === "video") {
    vidEl.src = item.publicUrl;
    vidEl.load();
    vidEl.hidden = false;
  } else {
    imgEl.src = item.publicUrl;
    imgEl.alt = item.description || "Recuerdo";
    imgEl.hidden = false;
  }

  if (counterEl) {
    counterEl.textContent = `${index + 1} / ${state.mediaItems.length}`;
  }
  if (descEl) {
    descEl.textContent = item.description || "Sin descripción";
  }
  if (dateEl && item.created_at) {
    dateEl.textContent = new Date(item.created_at).toLocaleString("es-ES", {
      day: "numeric",
      month: "long",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  }

  box.classList.add("is-open");
  box.setAttribute("aria-hidden", "false");
  document.body.classList.add("hig-sheet-open");
}

function closeLightbox() {
  const box = document.getElementById("recuerdo-lightbox");
  const imgEl = document.getElementById("lightbox-img");
  const vidEl = document.getElementById("lightbox-video");
  if (!box) return;

  resetLightboxZoom(false);
  resetLightboxVideo(vidEl);
  if (imgEl) {
    imgEl.removeAttribute("src");
    imgEl.hidden = true;
  }

  box.classList.remove("is-open");
  box.setAttribute("aria-hidden", "true");
  document.body.classList.remove("hig-sheet-open");
  state.lightboxIndex = -1;
}

function showLightboxOffset(delta) {
  if (state.lightboxIndex < 0 || state.mediaItems.length === 0) return;
  const next =
    (state.lightboxIndex + delta + state.mediaItems.length) %
    state.mediaItems.length;
  openLightbox(next);
}

function initLightbox() {
  const box = document.getElementById("recuerdo-lightbox");
  const stage = document.getElementById("lightbox-stage");
  if (!box) return;

  document.getElementById("lightbox-close")?.addEventListener("click", closeLightbox);
  document.getElementById("lightbox-prev")?.addEventListener("click", () => showLightboxOffset(-1));
  document.getElementById("lightbox-next")?.addEventListener("click", () => showLightboxOffset(1));

  // Borrar recuerdo desde Lightbox usando Bottom Sheet de confirmación
  document.getElementById("lightbox-delete")?.addEventListener("click", () => {
    const deletedIndex = state.lightboxIndex;
    const item = state.mediaItems[deletedIndex];
    if (!item) return;

    const who = currentPlayerName();
    if (!who) {
      showToast("Inicia sesión para eliminar recuerdos");
      return;
    }

    askConfirm({
      title: "Eliminar recuerdo",
      message: "Se borrará de vuestra galería de forma permanente.",
      onConfirm: async () => {
        try {
          const { error: stErr } = await supabase.storage
            .from("galeria")
            .remove([item.file_path]);
          if (stErr) throw stErr;

          const { error: dbErr } = await supabase
            .from("media_galeria")
            .delete()
            .eq("id", item.id);
          if (dbErr) throw dbErr;

          state.mediaItems = state.mediaItems.filter((x) => x.id !== item.id);
          renderRecuerdosGrid();

          if (state.mediaItems.length > 0) {
            const nextIdx = Math.min(deletedIndex, state.mediaItems.length - 1);
            openLightbox(nextIdx);
          } else {
            closeLightbox();
          }

          showToast("Recuerdo eliminado");
        } catch (err) {
          console.error("Error eliminando recuerdo:", err);
          showToast("No se pudo eliminar el recuerdo");
        }
      },
    });
  });

  // Gestos táctiles en Lightbox:
  // - Imágenes: pinch-to-zoom (1..4x), doble toque (1 <-> 2.5x), paneo 1 dedo si scale > 1, swipe si scale === 1
  // - Vídeos: controles nativos + swipe horizontal normal
  const imgEl = document.getElementById("lightbox-img");
  let touchStartX = null;
  let touchStartY = null;
  let movedDistance = 0;

  let pinchActive = false;
  let pinchStartDist = 0;
  let pinchStartScale = 1;
  let pinchStartTx = 0;
  let pinchStartTy = 0;
  let pinchStartMidX = 0;
  let pinchStartMidY = 0;

  let isPanning = false;
  let panStartX = 0;
  let panStartY = 0;
  let panOrigTx = 0;
  let panOrigTy = 0;
  let suppressSwipe = false;

  let lastTapTime = 0;
  let lastTapX = 0;
  let lastTapY = 0;

  const isViewingImage = () => Boolean(imgEl && !imgEl.hidden);

  stage?.addEventListener(
    "touchstart",
    (e) => {
      if (!e.touches?.length) return;

      if (isViewingImage() && e.touches.length === 2) {
        const [t0, t1] = e.touches;
        pinchActive = true;
        isPanning = false;
        suppressSwipe = true;
        touchStartX = null;
        pinchStartDist = Math.hypot(t1.clientX - t0.clientX, t1.clientY - t0.clientY);
        pinchStartScale = lightboxZoom.scale;
        pinchStartTx = lightboxZoom.tx;
        pinchStartTy = lightboxZoom.ty;
        pinchStartMidX = (t0.clientX + t1.clientX) / 2;
        pinchStartMidY = (t0.clientY + t1.clientY) / 2;
        return;
      }

      if (e.touches.length === 1) {
        const t = e.touches[0];
        touchStartX = t.clientX;
        touchStartY = t.clientY;
        movedDistance = 0;

        if (isViewingImage() && lightboxZoom.scale > 1) {
          isPanning = true;
          suppressSwipe = true;
          panStartX = t.clientX;
          panStartY = t.clientY;
          panOrigTx = lightboxZoom.tx;
          panOrigTy = lightboxZoom.ty;
        } else {
          isPanning = false;
          suppressSwipe = false;
        }
      }
    },
    { passive: true }
  );

  stage?.addEventListener(
    "touchmove",
    (e) => {
      if (!e.touches?.length) return;

      if (isViewingImage() && pinchActive && e.touches.length === 2) {
        e.preventDefault();
        const [t0, t1] = e.touches;
        const dist = Math.hypot(t1.clientX - t0.clientX, t1.clientY - t0.clientY);
        const midX = (t0.clientX + t1.clientX) / 2;
        const midY = (t0.clientY + t1.clientY) / 2;

        const nextScale = Math.min(
          4,
          Math.max(1, pinchStartScale * (dist / Math.max(1, pinchStartDist)))
        );

        const rect = stage.getBoundingClientRect();
        const cx = rect.left + rect.width / 2;
        const cy = rect.top + rect.height / 2;
        const ratio = nextScale / pinchStartScale;

        lightboxZoom.scale = nextScale;
        lightboxZoom.tx =
          (pinchStartTx - (pinchStartMidX - cx)) * ratio + (midX - cx);
        lightboxZoom.ty =
          (pinchStartTy - (pinchStartMidY - cy)) * ratio + (midY - cy);

        applyLightboxTransform({ animate: false });
        return;
      }

      if (e.touches.length === 1) {
        const t = e.touches[0];
        if (touchStartX !== null && touchStartY !== null) {
          movedDistance = Math.max(
            movedDistance,
            Math.hypot(t.clientX - touchStartX, t.clientY - touchStartY)
          );
        }

        if (isViewingImage() && isPanning && lightboxZoom.scale > 1) {
          e.preventDefault();
          lightboxZoom.tx = panOrigTx + (t.clientX - panStartX);
          lightboxZoom.ty = panOrigTy + (t.clientY - panStartY);
          applyLightboxTransform({ animate: false });
        }
      }
    },
    { passive: false }
  );

  stage?.addEventListener(
    "touchend",
    (e) => {
      // Fin de pinch
      if (pinchActive && (!e.touches || e.touches.length < 2)) {
        pinchActive = false;
        if (lightboxZoom.scale < 1.05) {
          resetLightboxZoom(true);
        } else {
          applyLightboxTransform({ animate: true });
        }
        // Si queda 1 dedo apoyado, re-anclar paneo suave sin salto
        if (e.touches?.length === 1 && lightboxZoom.scale > 1) {
          isPanning = true;
          panStartX = e.touches[0].clientX;
          panStartY = e.touches[0].clientY;
          panOrigTx = lightboxZoom.tx;
          panOrigTy = lightboxZoom.ty;
        } else {
          isPanning = false;
        }
        return;
      }

      if (e.touches && e.touches.length > 0) return;

      const changed = e.changedTouches?.[0];
      if (!changed) return;

      // Detectar doble toque en imagen
      if (isViewingImage() && movedDistance < 18 && !pinchActive) {
        const now = Date.now();
        const dt = now - lastTapTime;
        const tapDist = Math.hypot(changed.clientX - lastTapX, changed.clientY - lastTapY);

        if (dt > 0 && dt < 300 && tapDist < 36) {
          lastTapTime = 0;
          if (lightboxZoom.scale > 1.05) {
            resetLightboxZoom(true);
          } else {
            const targetScale = 2.5;
            const rect = stage.getBoundingClientRect();
            const cx = rect.left + rect.width / 2;
            const cy = rect.top + rect.height / 2;
            lightboxZoom.scale = targetScale;
            lightboxZoom.tx = (cx - changed.clientX) * (targetScale - 1);
            lightboxZoom.ty = (cy - changed.clientY) * (targetScale - 1);
            applyLightboxTransform({ animate: true });
          }
          touchStartX = null;
          isPanning = false;
          return;
        }

        lastTapTime = now;
        lastTapX = changed.clientX;
        lastTapY = changed.clientY;
      }

      // Swipe horizontal SOLO si scale === 1 y no hubo gesto de zoom/paneo
      if (!suppressSwipe && lightboxZoom.scale <= 1 && touchStartX !== null) {
        const diffX = changed.clientX - touchStartX;
        const diffY = touchStartY !== null ? Math.abs(changed.clientY - touchStartY) : 0;
        if (Math.abs(diffX) > 50 && Math.abs(diffX) > diffY) {
          showLightboxOffset(diffX < 0 ? 1 : -1);
        }
      }

      touchStartX = null;
      touchStartY = null;
      isPanning = false;
      suppressSwipe = false;
    },
    { passive: true }
  );

  // Doble clic en escritorio para probar zoom en navegador
  imgEl?.addEventListener("dblclick", (e) => {
    if (!isViewingImage()) return;
    if (lightboxZoom.scale > 1.05) {
      resetLightboxZoom(true);
    } else {
      const targetScale = 2.5;
      const rect = stage.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      lightboxZoom.scale = targetScale;
      lightboxZoom.tx = (cx - e.clientX) * (targetScale - 1);
      lightboxZoom.ty = (cy - e.clientY) * (targetScale - 1);
      applyLightboxTransform({ animate: true });
    }
  });

  // Teclado
  document.addEventListener("keydown", (e) => {
    if (state.lightboxIndex < 0) return;
    if (e.key === "Escape") closeLightbox();
    else if (e.key === "ArrowRight") showLightboxOffset(1);
    else if (e.key === "ArrowLeft") showLightboxOffset(-1);
  });
}

// --- Bottom Sheet Subir Recuerdo ---
function clearUploadPreview() {
  if (state.previewObjectUrl) {
    URL.revokeObjectURL(state.previewObjectUrl);
    state.previewObjectUrl = null;
  }
  state.selectedFile = null;

  const fileInput = document.getElementById("recuerdo-file-input");
  const previewWrap = document.getElementById("recuerdo-preview-wrap");
  const previewImg = document.getElementById("recuerdo-preview-img");
  const previewVid = document.getElementById("recuerdo-preview-video");
  const fileTitle = document.getElementById("recuerdo-file-title");
  const fileSub = document.getElementById("recuerdo-file-sub");
  const progressWrap = document.getElementById("recuerdo-upload-progress");

  if (fileInput) fileInput.value = "";
  if (previewWrap) previewWrap.hidden = true;
  if (previewImg) {
    previewImg.hidden = true;
    previewImg.removeAttribute("src");
  }
  if (previewVid) {
    previewVid.pause();
    previewVid.hidden = true;
    previewVid.removeAttribute("src");
  }
  if (fileTitle) fileTitle.textContent = "Elegir foto o vídeo";
  if (fileSub) fileSub.textContent = "Las fotos se optimizan automáticamente a WebP";
  if (progressWrap) progressWrap.hidden = true;
}

function setUploadProgress(percent, text) {
  const wrap = document.getElementById("recuerdo-upload-progress");
  const fill = document.getElementById("recuerdo-progress-fill");
  const lbl = document.getElementById("recuerdo-progress-text");
  if (wrap) wrap.hidden = false;
  if (fill) fill.style.width = `${Math.min(100, Math.max(0, percent))}%`;
  if (lbl) lbl.textContent = text;
}

function openRecuerdoSheet() {
  clearUploadPreview();
  const descInput = document.getElementById("recuerdo-desc-input");
  if (descInput) descInput.value = "";

  const who = currentPlayerName();
  const loginCta = document.getElementById("recuerdo-login-cta");
  const submitBtn = document.getElementById("recuerdo-submit-btn");
  if (loginCta) loginCta.hidden = Boolean(who);
  if (submitBtn) submitBtn.disabled = !who;

  recuerdoSheet?.open();
}

function initRecuerdoUploadSheet() {
  const sheetEl = document.getElementById("sheet-recuerdo");
  const backdropEl = document.getElementById("sheet-backdrop-recuerdo");
  recuerdoSheet = createBottomSheet(sheetEl, backdropEl);

  sheetEl?.addEventListener("sheet:close", clearUploadPreview);

  const fileInput = document.getElementById("recuerdo-file-input");
  fileInput?.addEventListener("change", () => {
    const file = fileInput.files?.[0];
    if (!file) {
      clearUploadPreview();
      return;
    }

    if (state.previewObjectUrl) URL.revokeObjectURL(state.previewObjectUrl);
    state.selectedFile = file;
    state.previewObjectUrl = URL.createObjectURL(file);

    const previewWrap = document.getElementById("recuerdo-preview-wrap");
    const previewImg = document.getElementById("recuerdo-preview-img");
    const previewVid = document.getElementById("recuerdo-preview-video");
    const previewMeta = document.getElementById("recuerdo-preview-meta");
    const fileTitle = document.getElementById("recuerdo-file-title");
    const fileSub = document.getElementById("recuerdo-file-sub");

    if (fileTitle) fileTitle.textContent = file.name;
    if (fileSub) fileSub.textContent = `Original: ${formatBytes(file.size)}`;
    if (previewWrap) previewWrap.hidden = false;

    if (file.type.startsWith("video/")) {
      if (previewImg) previewImg.hidden = true;
      if (previewVid) {
        previewVid.src = state.previewObjectUrl;
        previewVid.hidden = false;
      }
      if (previewMeta) {
        previewMeta.textContent = `Vídeo listo para subir (${formatBytes(file.size)})`;
      }
    } else {
      if (previewVid) {
        previewVid.pause();
        previewVid.hidden = true;
      }
      if (previewImg) {
        previewImg.src = state.previewObjectUrl;
        previewImg.hidden = false;
      }
      if (previewMeta) {
        previewMeta.textContent = "Se comprimirá a WebP (máx. 1600px, calidad 82%)";
      }
    }
  });

  const form = document.getElementById("form-recuerdo");
  form?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const who = currentPlayerName();
    if (!who) {
      showToast("Inicia sesión para subir recuerdos");
      return;
    }
    const file = state.selectedFile;
    if (!file) {
      showToast("Selecciona primero una foto o vídeo");
      return;
    }

    const submitBtn = document.getElementById("recuerdo-submit-btn");
    const description =
      document.getElementById("recuerdo-desc-input")?.value.trim() || null;

    if (submitBtn) {
      submitBtn.disabled = true;
      submitBtn.textContent = "Subiendo…";
    }

    let progressTimer = null;

    try {
      const isImage = (file.type || "").startsWith("image/");
      const isVideo = (file.type || "").startsWith("video/");
      let uploadPayload = file;
      let ext = file.name.split(".").pop()?.toLowerCase() || "bin";
      let contentType = file.type || "application/octet-stream";
      let fileType = isImage ? "image" : isVideo ? "video" : "other";

      if (isImage) {
        setUploadProgress(25, "Comprimiendo foto a WebP…");
        const compressed = await compressImageToWebP(file, {
          maxWidth: 1600,
          quality: 0.82,
        });
        uploadPayload = compressed.blob;
        ext = compressed.ext;
        contentType = compressed.mime;
        setUploadProgress(
          55,
          `Subiendo WebP (${formatBytes(uploadPayload.size)})…`
        );
      } else {
        // Progreso simulado suave mientras sube vídeo pesado
        let pct = 18;
        setUploadProgress(pct, `Subiendo vídeo (${formatBytes(file.size)})…`);
        progressTimer = setInterval(() => {
          pct = Math.min(86, pct + 7);
          setUploadProgress(pct, `Subiendo vídeo (${formatBytes(file.size)})…`);
        }, 450);
      }

      // Ruta exacta respetando galeria.js: `${who}/${YYYY-MM-DD}/${ts}-${rand}.${ext}`
      const carpeta = new Date().toISOString().slice(0, 10);
      const filePath = `${who}/${carpeta}/${Date.now()}-${Math.random()
        .toString(36)
        .slice(2)}.${ext}`;

      const { error: storageErr } = await supabase.storage
        .from("galeria")
        .upload(filePath, uploadPayload, { contentType });

      if (progressTimer) clearInterval(progressTimer);
      if (storageErr) throw storageErr;

      setUploadProgress(92, "Guardando en galería…");

      const { error: dbErr } = await supabase.from("media_galeria").insert({
        file_path: filePath,
        file_type: fileType,
        description,
      });

      if (dbErr) throw dbErr;

      setUploadProgress(100, "¡Recuerdo subido!");
      await loadMediaGaleria();
      recuerdoSheet?.close();
      showToast("Recuerdo subido a vuestra galería ✓");
    } catch (err) {
      if (progressTimer) clearInterval(progressTimer);
      console.error("Error subiendo recuerdo:", err);
      showToast("No se pudo subir el recuerdo");
    } finally {
      if (submitBtn) {
        submitBtn.disabled = false;
        submitBtn.textContent = "Subir recuerdo";
      }
    }
  });
}

// ==========================================================================
// SECCIÓN 2: WISHLIST (Realtime `wishlist_items`)
// ==========================================================================
async function loadWishlist() {
  try {
    const { data, error } = await supabase
      .from("wishlist_items")
      .select("*")
      .order("created_at", { ascending: false });

    if (error) throw error;
    state.wishItems = data || [];
    saveNosotrosCache();
  } catch (err) {
    console.warn("Error cargando wishlist_items:", err);
  }
  renderWishlist();
}

function renderWishlistFilters() {
  const strip = document.getElementById("wishlist-filter-strip");
  if (!strip) return;
  strip.innerHTML = "";

  for (const cat of WISH_CATEGORIES) {
    const active = state.wishFilter === cat.id;
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `cat-chip${active ? " is-active" : ""}`;
    btn.setAttribute("role", "tab");
    btn.setAttribute("aria-selected", String(active));
    btn.textContent = `${cat.emoji} ${cat.id}`;
    btn.addEventListener("click", () => {
      state.wishFilter = cat.id;
      renderWishlistFilters();
      renderWishlist();
    });
    strip.appendChild(btn);
  }
}

function renderWishlist() {
  const pendingList = document.getElementById("wishlist-pending-list");
  const doneSection = document.getElementById("wishlist-done-section");
  const doneLabel = document.getElementById("wishlist-done-label");
  const doneList = document.getElementById("wishlist-done-list");
  if (!pendingList) return;

  const filtered = state.wishItems.filter((item) => {
    if (state.wishFilter === "Todos") return true;
    return item.categoria === state.wishFilter;
  });

  const pending = filtered.filter((i) => !i.completado);
  const done = filtered.filter((i) => i.completado);

  pendingList.innerHTML = "";
  if (pending.length === 0) {
    pendingList.innerHTML = `
      <li class="nosotros-empty">
        <span class="nosotros-empty__icon" aria-hidden="true">✨</span>
        <p class="nosotros-empty__title">Sin ideas pendientes</p>
        <p class="nosotros-empty__sub">Pulsa + Idea para guardar restaurantes, viajes o planes juntos.</p>
      </li>
    `;
  } else {
    pending.forEach((item) => pendingList.appendChild(createWishRow(item)));
  }

  if (doneSection && doneLabel && doneList) {
    doneSection.hidden = done.length === 0;
    doneLabel.textContent = `Cumplidos (${done.length})`;
    doneList.hidden = !state.wishDoneExpanded;
    doneList.innerHTML = "";
    done.forEach((item) => doneList.appendChild(createWishRow(item)));
  }
}

function createWishRow(item) {
  const li = document.createElement("li");
  li.className = `hig-list-row wish-row${item.completado ? " is-done" : ""}`;

  const checkBtn = document.createElement("button");
  checkBtn.type = "button";
  checkBtn.className = "check-circle-btn";
  checkBtn.setAttribute(
    "aria-label",
    item.completado ? `Desmarcar ${item.titulo}` : `Marcar ${item.titulo} como cumplido`
  );
  checkBtn.innerHTML = `<span class="check-circle-btn__ring" aria-hidden="true">${
    item.completado ? "✓" : ""
  }</span>`;

  checkBtn.addEventListener("click", async () => {
    const nextDone = !item.completado;
    const completedAt = nextDone ? new Date().toISOString() : null;

    item.completado = nextDone;
    item.completado_en = completedAt;
    renderWishlist();

    const { error } = await supabase
      .from("wishlist_items")
      .update({ completado: nextDone, completado_en: completedAt })
      .eq("id", item.id);

    if (error) {
      console.error("Error actualizando wishlist_item:", error);
      item.completado = !nextDone;
      renderWishlist();
      showToast("No se pudo actualizar la idea");
    } else {
      showToast(nextDone ? "¡Plan cumplido! ✨" : "Devuelto a pendientes");
    }
  });

  const bodyBtn = document.createElement("button");
  bodyBtn.type = "button";
  bodyBtn.className = "wish-row__btn";
  bodyBtn.addEventListener("click", () => openWishSheet(item));

  const titleEl = document.createElement("span");
  titleEl.className = "wish-row__title";
  titleEl.textContent = item.titulo;
  bodyBtn.appendChild(titleEl);

  if (item.notas) {
    const notesEl = document.createElement("span");
    notesEl.className = "wish-row__notes";
    notesEl.textContent = item.notas;
    bodyBtn.appendChild(notesEl);
  }

  const meta = document.createElement("span");
  meta.className = "wish-row__meta";
  const emoji = WISH_CATEGORY_EMOJIS[item.categoria] || "✨";
  const catPill = document.createElement("span");
  catPill.className = "wish-cat-pill";
  catPill.textContent = `${emoji} ${item.categoria || "Planes"}`;
  meta.appendChild(catPill);

  if (item.creado_por) {
    const authorPill = document.createElement("span");
    authorPill.className = "wish-cat-pill";
    authorPill.textContent = `Por ${item.creado_por}`;
    meta.appendChild(authorPill);
  }

  bodyBtn.appendChild(meta);
  li.append(checkBtn, bodyBtn);

  const safeUrl = parseSafeHttpUrl(item.enlace);
  if (safeUrl) {
    const link = document.createElement("a");
    link.href = safeUrl;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.className = "wish-link-btn";
    link.setAttribute("aria-label", `Abrir enlace de ${item.titulo}`);
    link.title = "Abrir enlace";
    link.textContent = "↗";
    li.appendChild(link);
  }

  return li;
}

function openWishSheet(item = null) {
  state.editingWishId = item ? item.id : null;

  const heading = document.getElementById("sheet-wish-title");
  const titleInput = document.getElementById("wish-titulo-input");
  const catSelect = document.getElementById("wish-categoria-select");
  const notesInput = document.getElementById("wish-notas-input");
  const linkInput = document.getElementById("wish-enlace-input");
  const delBtn = document.getElementById("wish-delete-btn");
  const submitBtn = document.getElementById("wish-submit-btn");

  if (item) {
    if (heading) heading.textContent = "Editar idea";
    if (titleInput) titleInput.value = item.titulo || "";
    if (catSelect) catSelect.value = item.categoria || "Planes";
    if (notesInput) notesInput.value = item.notas || "";
    if (linkInput) linkInput.value = item.enlace || "";
    if (delBtn) delBtn.hidden = false;
    if (submitBtn) submitBtn.textContent = "Guardar cambios";
  } else {
    if (heading) heading.textContent = "Nueva idea";
    if (titleInput) titleInput.value = "";
    if (catSelect) {
      catSelect.value = state.wishFilter !== "Todos" ? state.wishFilter : "Planes";
    }
    if (notesInput) notesInput.value = "";
    if (linkInput) linkInput.value = "";
    if (delBtn) delBtn.hidden = true;
    if (submitBtn) submitBtn.textContent = "Guardar idea";
  }

  wishSheet?.open();
  setTimeout(() => titleInput?.focus(), 220);
}

function initWishlistSection() {
  const sheetEl = document.getElementById("sheet-wish");
  const backdropEl = document.getElementById("sheet-backdrop-wish");
  wishSheet = createBottomSheet(sheetEl, backdropEl);

  renderWishlistFilters();

  const doneToggle = document.getElementById("wishlist-done-toggle");
  const doneList = document.getElementById("wishlist-done-list");
  doneToggle?.addEventListener("click", () => {
    state.wishDoneExpanded = !state.wishDoneExpanded;
    doneToggle.setAttribute("aria-expanded", String(state.wishDoneExpanded));
    if (doneList) doneList.hidden = !state.wishDoneExpanded;
  });

  // Eliminar desde el modo edición
  document.getElementById("wish-delete-btn")?.addEventListener("click", () => {
    const id = state.editingWishId;
    if (!id) return;
    const item = state.wishItems.find((x) => x.id === id);

    wishSheet?.close();
    askConfirm({
      title: "Eliminar idea",
      message: `¿Seguro que quieres eliminar "${item?.titulo || "esta idea"}" de vuestra wishlist?`,
      onConfirm: async () => {
        const { error } = await supabase
          .from("wishlist_items")
          .delete()
          .eq("id", id);
        if (error) {
          console.error("Error eliminando wishlist_item:", error);
          showToast("No se pudo eliminar la idea");
          return;
        }
        state.wishItems = state.wishItems.filter((x) => x.id !== id);
        renderWishlist();
        showToast("Idea eliminada");
      },
    });
  });

  // Guardar (crear o actualizar)
  const form = document.getElementById("form-wish");
  form?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const titulo = document.getElementById("wish-titulo-input")?.value.trim() || "";
    const categoria = document.getElementById("wish-categoria-select")?.value || "Planes";
    const notas = document.getElementById("wish-notas-input")?.value.trim() || null;
    const rawLink = document.getElementById("wish-enlace-input")?.value.trim() || "";
    const enlace = rawLink ? parseSafeHttpUrl(rawLink) : null;
    const submitBtn = document.getElementById("wish-submit-btn");

    if (!titulo) return;
    if (rawLink && !enlace) {
      showToast("Introduce un enlace válido (https://…)");
      return;
    }

    if (submitBtn) {
      submitBtn.disabled = true;
      submitBtn.textContent = "Guardando…";
    }

    try {
      if (state.editingWishId) {
        const { data, error } = await supabase
          .from("wishlist_items")
          .update({ titulo, categoria, notas, enlace })
          .eq("id", state.editingWishId)
          .select()
          .single();
        if (error) throw error;

        if (data) {
          const idx = state.wishItems.findIndex((x) => x.id === data.id);
          if (idx !== -1) state.wishItems[idx] = data;
        }
        showToast("Idea actualizada ✓");
      } else {
        const { data, error } = await supabase
          .from("wishlist_items")
          .insert([
            {
              titulo,
              categoria,
              notas,
              enlace,
              completado: false,
              completado_en: null,
              creado_por: getActiveAuthor(),
            },
          ])
          .select()
          .single();
        if (error) throw error;

        if (data && !state.wishItems.some((x) => x.id === data.id)) {
          state.wishItems.unshift(data);
        }
        showToast("Idea añadida ✓");
      }

      renderWishlist();
      wishSheet?.close();
    } catch (err) {
      console.error("Error guardando wishlist_item:", err);
      showToast("No se pudo guardar la idea");
    } finally {
      if (submitBtn) {
        submitBtn.disabled = false;
        submitBtn.textContent = state.editingWishId ? "Guardar cambios" : "Guardar idea";
      }
    }
  });
}

// ==========================================================================
// SECCIÓN 3: FECHAS E HITOS (eventos.js + cumpleaños fijos)
// ==========================================================================
async function loadFechas() {
  const nowMs = Date.now();
  const list = FIXED_BIRTHDAYS.map((b) => ({
    id: b.id,
    titulo: b.titulo,
    fechaMs: getNextAnnualDateMs(b.month, b.day),
    fijo: true,
    isStaticBirthday: true,
    emoji: b.emoji,
  }));

  try {
    const { data, error } = await fetchEventos();
    if (!error && Array.isArray(data)) {
      for (const ev of data) {
        let ms = Number(ev.fecha);
        if (!Number.isFinite(ms)) continue;
        if (ev.fijo && ms <= nowMs) {
          const d = new Date(ms);
          ms = getNextAnnualDateMs(d.getMonth(), d.getDate());
        }
        if (ms > nowMs) {
          list.push({
            id: ev.id,
            titulo: ev.titulo,
            fechaMs: ms,
            fijo: Boolean(ev.fijo),
            isStaticBirthday: false,
            emoji: ev.fijo ? "🎂" : "🎉",
          });
        }
      }
    }
  } catch (err) {
    console.warn("Error cargando eventos:", err);
  }

  list.sort((a, b) => a.fechaMs - b.fechaMs);
  state.fechasItems = list;
  saveNosotrosCache();
  renderFechasList();
}

function renderFechasList() {
  const container = document.getElementById("fechas-list");
  if (!container) return;
  container.innerHTML = "";

  if (state.fechasItems.length === 0) {
    container.innerHTML = `
      <div class="hig-card nosotros-empty">
        <span class="nosotros-empty__icon" aria-hidden="true">📅</span>
        <p class="nosotros-empty__title">Sin fechas próximas</p>
        <p class="nosotros-empty__sub">Pulsa + Evento para añadir vuestro próximo plan o aniversario.</p>
      </div>
    `;
    return;
  }

  for (const ev of state.fechasItems) {
    const card = document.createElement("article");
    card.className = "hig-card fecha-card";
    card.dataset.fechaMs = String(ev.fechaMs);

    const head = document.createElement("div");
    head.className = "fecha-card__head";

    const info = document.createElement("div");
    info.className = "fecha-card__info";

    const titleRow = document.createElement("div");
    titleRow.className = "fecha-card__title-row";

    const title = document.createElement("h3");
    title.className = "fecha-card__title";
    title.textContent = `${ev.emoji} ${ev.titulo}`;
    titleRow.appendChild(title);

    if (ev.fijo) {
      const badge = document.createElement("span");
      badge.className = "fecha-annual-pill";
      badge.textContent = "Anual";
      titleRow.appendChild(badge);
    }

    const dateP = document.createElement("p");
    dateP.className = "fecha-card__date";
    dateP.textContent = new Date(ev.fechaMs).toLocaleDateString("es-ES", {
      weekday: "long",
      day: "numeric",
      month: "long",
      year: "numeric",
    });

    info.append(titleRow, dateP);
    head.appendChild(info);

    if (!ev.isStaticBirthday) {
      const delBtn = document.createElement("button");
      delBtn.type = "button";
      delBtn.className = "fecha-delete-btn";
      delBtn.setAttribute("aria-label", `Eliminar evento ${ev.titulo}`);
      delBtn.innerHTML = TRASH_SVG;
      delBtn.addEventListener("click", () => {
        askConfirm({
          title: "Eliminar fecha",
          message: `¿Seguro que quieres eliminar "${ev.titulo}"?`,
          onConfirm: async () => {
            const { error } = await deleteEvento(ev.id);
            if (error) {
              console.error("Error eliminando evento:", error);
              showToast("No se pudo eliminar la fecha");
              return;
            }
            await loadFechas();
            showToast("Fecha eliminada");
          },
        });
      });
      head.appendChild(delBtn);
    }

    const countdown = document.createElement("div");
    countdown.className = "fecha-countdown";
    countdown.innerHTML = `
      <div class="fecha-unit"><span class="fecha-unit__num tabular-nums" data-cd="d">--</span><span class="fecha-unit__lbl">Días</span></div>
      <div class="fecha-unit"><span class="fecha-unit__num tabular-nums" data-cd="h">--</span><span class="fecha-unit__lbl">Horas</span></div>
      <div class="fecha-unit"><span class="fecha-unit__num tabular-nums" data-cd="m">--</span><span class="fecha-unit__lbl">Min</span></div>
      <div class="fecha-unit"><span class="fecha-unit__num tabular-nums" data-cd="s">--</span><span class="fecha-unit__lbl">Seg</span></div>
    `;

    card.append(head, countdown);
    container.appendChild(card);
  }

  updateFechasCountdowns();
}

function updateFechasCountdowns() {
  const now = Date.now();
  document.querySelectorAll(".fecha-card[data-fecha-ms]").forEach((card) => {
    const targetMs = Number(card.dataset.fechaMs);
    const diff = targetMs - now;
    const t = splitDuration(diff);

    const dEl = card.querySelector('[data-cd="d"]');
    const hEl = card.querySelector('[data-cd="h"]');
    const mEl = card.querySelector('[data-cd="m"]');
    const sEl = card.querySelector('[data-cd="s"]');

    if (dEl) dEl.textContent = String(t.days);
    if (hEl) hEl.textContent = pad2(t.hours);
    if (mEl) mEl.textContent = pad2(t.minutes);
    if (sEl) sEl.textContent = pad2(t.seconds);
  });
}

function startFechasTicker() {
  const tick = () => {
    updateFechasCountdowns();
    const delay = 1000 - (Date.now() % 1000) + 15;
    fechasTicker = setTimeout(tick, delay);
  };

  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) {
      clearTimeout(fechasTicker);
      tick();
    }
  });

  tick();
}

function openEventoSheet() {
  const form = document.getElementById("form-evento");
  form?.reset();
  eventoSheet?.open();
  setTimeout(() => document.getElementById("evento-titulo-input")?.focus(), 220);
}

function initFechasSection() {
  const sheetEl = document.getElementById("sheet-evento");
  const backdropEl = document.getElementById("sheet-backdrop-evento");
  eventoSheet = createBottomSheet(sheetEl, backdropEl);

  const form = document.getElementById("form-evento");
  form?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const titulo = document.getElementById("evento-titulo-input")?.value.trim() || "";
    const dateVal = document.getElementById("evento-fecha-input")?.value || "";
    const fijo = Boolean(document.getElementById("evento-fijo-toggle")?.checked);
    const submitBtn = document.getElementById("evento-submit-btn");

    if (!titulo || !dateVal) {
      showToast("Completa el título y la fecha");
      return;
    }

    const target = new Date(dateVal);
    if (Number.isNaN(target.getTime())) {
      showToast("Fecha no válida");
      return;
    }

    // Si es fecha pasada y fija/anual (o pasada en general), proyectar al año siguiente
    const now = new Date();
    if (target < now) {
      target.setFullYear(now.getFullYear() + 1);
    }

    if (submitBtn) {
      submitBtn.disabled = true;
      submitBtn.textContent = "Guardando…";
    }

    const { error } = await createEvento({
      titulo,
      fechaMs: target.getTime(),
      fijo,
    });

    if (submitBtn) {
      submitBtn.disabled = false;
      submitBtn.textContent = "Guardar fecha";
    }

    if (error) {
      console.error("Error creando evento:", error);
      showToast("No se pudo guardar la fecha");
      return;
    }

    await loadFechas();
    eventoSheet?.close();
    showToast("Fecha guardada ✓");
  });

  startFechasTicker();
}

// ==========================================================================
// Supabase Realtime (`wishlist_items`, `media_galeria`, `eventos`)
// ==========================================================================
function initRealtime() {
  try {
    realtimeChannel = supabase
      .channel("nosotros_live")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "wishlist_items" },
        () => loadWishlist()
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "media_galeria" },
        () => loadMediaGaleria()
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "eventos" },
        () => loadFechas()
      )
      .subscribe();
  } catch (err) {
    console.warn("No se pudo activar Realtime en Nosotros:", err);
  }
}

// ==========================================================================
// Arranque del Módulo Nosotros
// ==========================================================================
document.addEventListener("DOMContentLoaded", () => {
  mountTabBar({ activeTab: "nosotros" });
  initConfirmSheet();
  initInternalNavigation();
  initLightbox();
  initRecuerdoUploadSheet();
  initWishlistSection();
  initFechasSection();

  // Deep-link desde "Hoy" (?recuerdo=<id>): asegurar pestaña Recuerdos y abrir Lightbox
  const recuerdoParam = new URLSearchParams(location.search).get("recuerdo");
  if (recuerdoParam && recuerdoParam.trim()) {
    state.pendingRecuerdoId = recuerdoParam.trim();
    switchNosotrosTab("recuerdos", { updateHash: false });
  }

  // Render instantáneo (0ms) desde caché local + revalidación paralela en Supabase
  hydrateNosotrosFromCache();
  Promise.all([loadMediaGaleria(), loadWishlist(), loadFechas()]);
  initRealtime();
});

window.addEventListener("beforeunload", () => {
  if (realtimeChannel) {
    supabase.removeChannel(realtimeChannel);
  }
  clearTimeout(fechasTicker);
});

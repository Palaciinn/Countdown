// ==========================================================================
// Home OS — Módulo Hogar (hogar.html)
// 4 secciones: Compra (Realtime), Tareas (Rutinas + Recados), Menú Semanal y Gastos
// ==========================================================================

import { supabase, currentPlayerName } from "../auth.js";
import {
  mountTabBar,
  createBottomSheet,
  showToast,
  withViewTransition,
} from "./nav.js";
import {
  fetchRecados,
  toggleRecado,
  createRecado,
  deleteRecado,
} from "../recados.js";

// ==========================================================================
// Constantes y diccionarios
// ==========================================================================
const HIDDEN_FRECUENTES_KEY = "homeos:hidden_bought_frecuentes";
const HOGAR_CACHE_KEY = "homeos_cache_hogar";

const COMPRA_CATEGORIES = [
  { id: "Fruta y Verdura", emoji: "🥬" },
  { id: "Lácteos y Huevos", emoji: "🥛" },
  { id: "Carne y Pescado", emoji: "🥩" },
  { id: "Despensa", emoji: "🥫" },
  { id: "Limpieza", emoji: "🧽" },
  { id: "Otros", emoji: "📦" },
];

const TRASH_SVG = `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18"/><path d="M8 6V4.5A1.5 1.5 0 0 1 9.5 3h5A1.5 1.5 0 0 1 16 4.5V6"/><path d="M19 6l-1 13.5A2 2 0 0 1 16 21.5H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6M14 11v6"/></svg>`;

const RUTINA_ICONS = ["🧹", "🧺", "🍽️", "🚿", "🛏️", "🪴", "♻️", "🧽", "🐾", "✨"];

const WEEK_DAYS = [
  { num: 1, name: "Lunes" },
  { num: 2, name: "Martes" },
  { num: 3, name: "Miércoles" },
  { num: 4, name: "Jueves" },
  { num: 5, name: "Viernes" },
  { num: 6, name: "Sábado" },
  { num: 7, name: "Domingo" },
];

const GASTO_CATEGORY_ICONS = {
  Supermercado: "🛒",
  Hogar: "🏠",
  Facturas: "⚡",
  Restaurantes: "🍽️",
  Ocio: "🎬",
  Transporte: "🚗",
  Salud: "💊",
  Otros: "🧾",
};

const TAB_ADD_LABELS = {
  compra: "Producto",
  tareas: "Tarea",
  menu: "Hoy",
  gastos: "Gasto",
};

const EUR_FMT = new Intl.NumberFormat("es-ES", {
  style: "currency",
  currency: "EUR",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

// ==========================================================================
// Estado en memoria
// ==========================================================================
const nowDate = new Date();
const state = {
  activeTab: "compra",
  compraItems: [],
  boughtExpanded: false,
  hiddenBoughtFrecuentes: loadHiddenFrecuentes(),
  rutinas: [],
  recados: [],
  menuSlots: new Map(), // key: `${dia_semana}-${tipo}` -> row
  recetas: [],
  editingSlot: null, // { dia_semana, tipo }
  gastosYear: nowDate.getFullYear(),
  gastosMonth: nowDate.getMonth(), // 0..11
  gastos: [],
  pendingConfirmAction: null,
};

let compraSheet = null;
let tareaSheet = null;
let menuSheet = null;
let gastoSheet = null;
let confirmSheet = null;
let realtimeChannel = null;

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

function getTodayIsoDay(date = new Date()) {
  return ((date.getDay() + 6) % 7) + 1; // 1 = Lunes .. 7 = Domingo
}

function toIsoDateInput(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function formatCents(cents) {
  return EUR_FMT.format(cents / 100);
}

function loadHiddenFrecuentes() {
  try {
    const raw = localStorage.getItem(HIDDEN_FRECUENTES_KEY);
    if (!raw) return new Set();
    const arr = JSON.parse(raw);
    return new Set(Array.isArray(arr) ? arr.map(String) : []);
  } catch {
    return new Set();
  }
}

function getMonthCacheKey(year = state.gastosYear, month = state.gastosMonth) {
  return `${year}-${month}`;
}

function saveHogarCache() {
  try {
    const snapshot = {
      compraItems: state.compraItems,
      rutinas: state.rutinas,
      recados: state.recados,
      menuSlots: [...state.menuSlots.entries()],
      recetas: state.recetas,
      gastosMonthKey: getMonthCacheKey(),
      gastos: state.gastos,
    };
    localStorage.setItem(HOGAR_CACHE_KEY, JSON.stringify(snapshot));
  } catch {}
}

function hydrateHogarFromCache() {
  try {
    const raw = localStorage.getItem(HOGAR_CACHE_KEY);
    if (!raw) return;
    const snap = JSON.parse(raw);
    if (Array.isArray(snap.compraItems)) state.compraItems = snap.compraItems;
    if (Array.isArray(snap.rutinas)) state.rutinas = snap.rutinas;
    if (Array.isArray(snap.recados)) state.recados = snap.recados;
    if (Array.isArray(snap.menuSlots)) state.menuSlots = new Map(snap.menuSlots);
    if (Array.isArray(snap.recetas)) state.recetas = snap.recetas;
    if (snap.gastosMonthKey === getMonthCacheKey() && Array.isArray(snap.gastos)) {
      state.gastos = snap.gastos;
    }

    const { label } = getMonthBounds(state.gastosYear, state.gastosMonth);
    const labelEl = document.getElementById("gastos-month-label");
    if (labelEl) labelEl.textContent = label;

    renderCompra();
    renderRutinas();
    renderHogarRecados();
    renderMenuWeek();
    renderGastos();
  } catch {}
}

function saveHiddenFrecuentes() {
  try {
    localStorage.setItem(
      HIDDEN_FRECUENTES_KEY,
      JSON.stringify([...state.hiddenBoughtFrecuentes])
    );
  } catch {}
}

function normalizeIngredientsToText(raw) {
  if (Array.isArray(raw)) {
    return raw.map((x) => String(x || "").trim()).filter(Boolean).join(", ");
  }
  return String(raw || "").trim();
}

function parseIngredientsList(text) {
  const seen = new Set();
  const result = [];
  for (const part of String(text || "").split(/[\n,;]+/)) {
    const clean = part.trim();
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      result.push(clean);
    }
  }
  return result;
}

function inferCompraCategory(name) {
  const s = String(name || "").toLowerCase();
  if (/tomate|cebolla|ajo|lechuga|patata|pimiento|zanahoria|aguacate|manzana|plátano|platano|naranja|limón|limon|calabac|espinaca|brócoli|brocoli|fruta|verdura|pepino|champi/.test(s)) {
    return "Fruta y Verdura";
  }
  if (/leche|huevo|queso|yogur|mantequilla|nata|mozzarella|parmesano/.test(s)) {
    return "Lácteos y Huevos";
  }
  if (/pollo|ternera|cerdo|jamón|jamon|pavo|salmón|salmon|atún|atun|merluza|pescado|carne|gamba|bacon|chorizo|lomo/.test(s)) {
    return "Carne y Pescado";
  }
  if (/arroz|pasta|macarr|espaguet|aceite|sal|harina|pan|lenteja|garbanzo|alubia|conserva|salsa|caldo|café|cafe|azúcar|azucar|galleta|cereal|piñon|albahaca|especia/.test(s)) {
    return "Despensa";
  }
  if (/lejía|lejia|jabón|jabon|detergente|suavizante|papel|servilleta|estropajo|fregasuelos|limpia|bolsa/.test(s)) {
    return "Limpieza";
  }
  return "Otros";
}

function formatShortDate(isoStr) {
  if (!isoStr) return "";
  const [y, m, d] = String(isoStr).slice(0, 10).split("-").map(Number);
  if (!y || !m || !d) return "";
  return new Date(y, m - 1, d).toLocaleDateString("es-ES", {
    day: "numeric",
    month: "short",
  });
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
  });
}

// ==========================================================================
// Navegación interna (Segmented Control: Compra / Tareas / Menú / Gastos)
// ==========================================================================
function switchHogarTab(tabId, { updateHash = true } = {}) {
  const valid = ["compra", "tareas", "menu", "gastos"];
  const next = valid.includes(tabId) ? tabId : "compra";
  state.activeTab = next;

  const applyDOM = () => {
    document.querySelectorAll("[data-hogar-tab]").forEach((btn) => {
      const active = btn.dataset.hogarTab === next;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-selected", String(active));
    });

    for (const id of valid) {
      const panel = document.getElementById(`panel-${id}`);
      if (panel) panel.hidden = id !== next;
    }

    const addLabel = document.getElementById("hogar-primary-add-label");
    if (addLabel) addLabel.textContent = TAB_ADD_LABELS[next] || "Añadir";
  };

  withViewTransition(applyDOM);

  if (updateHash && location.hash !== `#${next}`) {
    history.replaceState(null, "", `#${next}`);
  }
}

function initInternalNavigation() {
  document.querySelectorAll("[data-hogar-tab]").forEach((btn) => {
    btn.addEventListener("click", () => switchHogarTab(btn.dataset.hogarTab));
  });

  const primaryAddBtn = document.getElementById("hogar-primary-add");
  primaryAddBtn?.addEventListener("click", () => {
    if (state.activeTab === "compra") {
      openCompraSheet();
    } else if (state.activeTab === "tareas") {
      openTareaSheet("rutina");
    } else if (state.activeTab === "menu") {
      const today = getTodayIsoDay();
      const defaultTipo = new Date().getHours() >= 16 ? "cena" : "comida";
      openMenuSlotEditor(today, defaultTipo);
    } else if (state.activeTab === "gastos") {
      openGastoSheet();
    }
  });

  const initialHash = location.hash.replace(/^#/, "").toLowerCase();
  if (["compra", "tareas", "menu", "gastos"].includes(initialHash)) {
    switchHogarTab(initialHash, { updateHash: false });
  }
}

// ==========================================================================
// SECCIÓN 1: COMPRA (Realtime `compra_items`)
// ==========================================================================
async function loadCompraItems() {
  try {
    const { data, error } = await supabase
      .from("compra_items")
      .select("*")
      .order("created_at", { ascending: true });

    if (error) throw error;
    state.compraItems = data || [];

    // Si algún frecuente volvió a estar pendiente (desde otro móvil), sacarlo de ocultos
    let changed = false;
    for (const item of state.compraItems) {
      if (!item.comprado && state.hiddenBoughtFrecuentes.has(String(item.id))) {
        state.hiddenBoughtFrecuentes.delete(String(item.id));
        changed = true;
      }
    }
    if (changed) saveHiddenFrecuentes();

    saveHogarCache();
    renderCompra();
  } catch (err) {
    console.warn("Error cargando compra_items:", err);
    renderCompra();
  }
}

function renderCompra() {
  const freqWrap = document.getElementById("frecuentes-wrap");
  const freqStrip = document.getElementById("frecuentes-strip");
  const groupsEl = document.getElementById("compra-groups");
  const boughtSection = document.getElementById("bought-section");
  const boughtToggleLabel = document.getElementById("bought-toggle-label");
  const boughtList = document.getElementById("bought-list");

  // 1. Barra horizontal de Frecuentes
  const frecuentes = state.compraItems
    .filter((item) => item.es_frecuente)
    .sort((a, b) => String(a.nombre).localeCompare(String(b.nombre), "es"));

  if (freqWrap && freqStrip) {
    freqWrap.hidden = frecuentes.length === 0;
    freqStrip.innerHTML = "";

    for (const item of frecuentes) {
      const isPending = !item.comprado;
      const chip = document.createElement("button");
      chip.type = "button";
      chip.className = `freq-chip${isPending ? " freq-chip--active" : ""}`;
      chip.textContent = `${isPending ? "✓" : "+"} ${item.nombre}`;
      chip.addEventListener("click", async () => {
        if (!item.comprado) {
          showToast(`"${item.nombre}" ya está en la lista`);
          return;
        }
        // Reactivar frecuente al instante
        item.comprado = false;
        state.hiddenBoughtFrecuentes.delete(String(item.id));
        saveHiddenFrecuentes();
        renderCompra();

        const { error } = await supabase
          .from("compra_items")
          .update({ comprado: false })
          .eq("id", item.id);

        if (error) {
          console.error("Error reactivando frecuente:", error);
          item.comprado = true;
          renderCompra();
          showToast("No se pudo añadir el frecuente");
        } else {
          showToast(`${item.nombre} añadido a la compra ✓`);
        }
      });
      freqStrip.appendChild(chip);
    }
  }

  // 2. Pendientes agrupados por categoría
  const pending = state.compraItems.filter((item) => !item.comprado);
  if (groupsEl) {
    groupsEl.innerHTML = "";

    if (pending.length === 0) {
      const emptyCard = document.createElement("div");
      emptyCard.className = "hig-card hogar-empty";
      emptyCard.innerHTML = `
        <span class="hogar-empty__icon" aria-hidden="true">🛒</span>
        <p class="hogar-empty__title">Lista de la compra vacía</p>
        <p class="hogar-empty__sub">Toca un frecuente arriba o pulsa + Producto para empezar.</p>
      `;
      groupsEl.appendChild(emptyCard);
    } else {
      const knownIds = new Set(COMPRA_CATEGORIES.map((c) => c.id));
      for (const cat of COMPRA_CATEGORIES) {
        const items = pending.filter((item) => {
          const itemCat = knownIds.has(item.categoria) ? item.categoria : "Otros";
          return itemCat === cat.id;
        });
        if (items.length === 0) continue;

        const group = document.createElement("div");
        group.className = "compra-group";

        const head = document.createElement("div");
        head.className = "compra-group__header";
        head.innerHTML = `<h3 class="compra-group__title">${cat.emoji} ${cat.id}</h3>`;

        const ul = document.createElement("ul");
        ul.className = "hig-list";
        items.forEach((item) => ul.appendChild(createCompraRow(item)));

        group.append(head, ul);
        groupsEl.appendChild(group);
      }
    }
  }

  // 3. Comprados visibles (excluye frecuentes ocultados al "Limpiar comprados")
  const boughtVisible = state.compraItems.filter(
    (item) =>
      item.comprado &&
      !(item.es_frecuente && state.hiddenBoughtFrecuentes.has(String(item.id)))
  );

  if (boughtSection && boughtToggleLabel && boughtList) {
    boughtSection.hidden = boughtVisible.length === 0;
    boughtToggleLabel.textContent = `Comprados (${boughtVisible.length})`;
    boughtList.hidden = !state.boughtExpanded;
    boughtList.innerHTML = "";
    boughtVisible.forEach((item) => boughtList.appendChild(createCompraRow(item)));
  }
}

function createCompraRow(item) {
  const li = document.createElement("li");
  li.className = `hig-list-row compra-row${item.comprado ? " is-bought" : ""}`;

  const checkBtn = document.createElement("button");
  checkBtn.type = "button";
  checkBtn.className = "check-circle-btn";
  checkBtn.setAttribute(
    "aria-label",
    item.comprado ? `Desmarcar ${item.nombre}` : `Marcar ${item.nombre} como comprado`
  );
  checkBtn.innerHTML = `<span class="check-circle-btn__ring" aria-hidden="true">${
    item.comprado ? "✓" : ""
  }</span>`;

  checkBtn.addEventListener("click", async () => {
    const nextState = !item.comprado;
    item.comprado = nextState;
    if (!nextState) {
      state.hiddenBoughtFrecuentes.delete(String(item.id));
      saveHiddenFrecuentes();
    }
    renderCompra();

    const { error } = await supabase
      .from("compra_items")
      .update({ comprado: nextState })
      .eq("id", item.id);

    if (error) {
      console.error("Error actualizando compra_item:", error);
      item.comprado = !nextState;
      renderCompra();
      showToast("Error al actualizar el producto");
    }
  });

  const body = document.createElement("div");
  body.className = "compra-row__body";

  const nameEl = document.createElement("span");
  nameEl.className = "compra-row__name";
  nameEl.textContent = item.nombre;
  body.appendChild(nameEl);

  if (item.anadido_por) {
    const metaEl = document.createElement("span");
    metaEl.className = "compra-row__meta";
    metaEl.textContent = `Por ${item.anadido_por}`;
    body.appendChild(metaEl);
  }

  li.append(checkBtn, body);

  if (item.es_frecuente) {
    const star = document.createElement("span");
    star.className = "compra-row__star";
    star.title = "Producto frecuente";
    star.textContent = "★";
    li.appendChild(star);
  }

  const delBtn = document.createElement("button");
  delBtn.type = "button";
  delBtn.className = "row-delete-btn";
  delBtn.setAttribute("aria-label", `Eliminar ${item.nombre}`);
  delBtn.innerHTML = TRASH_SVG;
  delBtn.addEventListener("click", () => {
    askConfirm({
      title: "Eliminar producto",
      message: item.es_frecuente
        ? `"${item.nombre}" es frecuente y también desaparecerá de la barra superior.`
        : `¿Seguro que quieres eliminar "${item.nombre}" de la lista?`,
      onConfirm: async () => {
        const { error } = await supabase
          .from("compra_items")
          .delete()
          .eq("id", item.id);
        if (error) {
          console.error("Error eliminando producto:", error);
          showToast("No se pudo eliminar el producto");
          return;
        }
        state.compraItems = state.compraItems.filter((x) => x.id !== item.id);
        renderCompra();
        showToast("Producto eliminado");
      },
    });
  });

  li.appendChild(delBtn);
  return li;
}

function openCompraSheet() {
  const form = document.getElementById("form-compra");
  form?.reset();
  compraSheet?.open();
  setTimeout(() => document.getElementById("compra-nombre")?.focus(), 220);
}

function initCompraSection() {
  const sheetEl = document.getElementById("sheet-compra");
  const backdropEl = document.getElementById("sheet-backdrop-compra");
  compraSheet = createBottomSheet(sheetEl, backdropEl);

  const toggleBtn = document.getElementById("bought-toggle-btn");
  const boughtList = document.getElementById("bought-list");
  toggleBtn?.addEventListener("click", () => {
    state.boughtExpanded = !state.boughtExpanded;
    toggleBtn.setAttribute("aria-expanded", String(state.boughtExpanded));
    if (boughtList) boughtList.hidden = !state.boughtExpanded;
  });

  // Limpiar comprados: borra no frecuentes y oculta frecuentes comprados
  const clearBtn = document.getElementById("bought-clear-btn");
  clearBtn?.addEventListener("click", async () => {
    const bought = state.compraItems.filter((i) => i.comprado);
    const nonFreqIds = bought.filter((i) => !i.es_frecuente).map((i) => i.id);
    const freqIds = bought.filter((i) => i.es_frecuente).map((i) => String(i.id));

    freqIds.forEach((id) => state.hiddenBoughtFrecuentes.add(id));
    saveHiddenFrecuentes();

    if (nonFreqIds.length > 0) {
      const { error } = await supabase
        .from("compra_items")
        .delete()
        .in("id", nonFreqIds);
      if (error) {
        console.error("Error limpiando comprados:", error);
        showToast("Error al limpiar comprados");
        return;
      }
      const deletedSet = new Set(nonFreqIds);
      state.compraItems = state.compraItems.filter((i) => !deletedSet.has(i.id));
    }

    state.boughtExpanded = false;
    toggleBtn?.setAttribute("aria-expanded", "false");
    renderCompra();
    showToast("Comprados limpiados ✓");
  });

  // Añadir producto
  const form = document.getElementById("form-compra");
  form?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const nombre = document.getElementById("compra-nombre")?.value.trim();
    const categoria = document.getElementById("compra-categoria")?.value || "Otros";
    const es_frecuente = Boolean(document.getElementById("compra-frecuente")?.checked);
    const submitBtn = document.getElementById("compra-submit-btn");

    if (!nombre) return;

    if (submitBtn) {
      submitBtn.disabled = true;
      submitBtn.textContent = "Guardando…";
    }

    const { data, error } = await supabase
      .from("compra_items")
      .insert([
        {
          nombre,
          categoria,
          comprado: false,
          es_frecuente,
          anadido_por: getActiveAuthor(),
        },
      ])
      .select()
      .single();

    if (submitBtn) {
      submitBtn.disabled = false;
      submitBtn.textContent = "Añadir a la lista";
    }

    if (error) {
      console.error("Error añadiendo compra_item:", error);
      showToast("No se pudo añadir el producto");
      return;
    }

    if (data && !state.compraItems.some((x) => x.id === data.id)) {
      state.compraItems.push(data);
    }
    renderCompra();
    compraSheet?.close();
    showToast("Producto añadido ✓");
  });
}

// ==========================================================================
// SECCIÓN 2: TAREAS (Rutinas de Casa `tareas_hogar` + Recados `recados.js`)
// ==========================================================================
function evaluateRutinaStatus(rutina) {
  const freq = Math.max(1, Number(rutina.frecuencia_dias) || 7);
  if (!rutina.ultima_vez) {
    return {
      level: "due",
      priority: 0,
      daysOverdue: freq,
      metaText: `Sin hacer · Cada ${freq} ${freq === 1 ? "día" : "días"}`,
    };
  }

  const ts = new Date(rutina.ultima_vez).getTime();
  const daysSince = Math.max(0, Math.floor((Date.now() - ts) / 86_400_000));
  const whenText =
    daysSince === 0
      ? "Hoy"
      : daysSince === 1
      ? "Ayer"
      : `Hace ${daysSince} días`;
  const authorText = rutina.ultimo_autor ? ` · ${rutina.ultimo_autor}` : "";

  if (daysSince >= freq) {
    return {
      level: "due",
      priority: 0,
      daysOverdue: daysSince - freq,
      metaText: `${whenText}${authorText} · Toca ya`,
    };
  }

  const ratio = daysSince / freq;
  if (ratio >= 0.7 || (freq > 1 && freq - daysSince <= 1)) {
    return {
      level: "soon",
      priority: 1,
      daysOverdue: daysSince - freq,
      metaText: `${whenText}${authorText} · Toca pronto`,
    };
  }

  return {
    level: "ok",
    priority: 2,
    daysOverdue: daysSince - freq,
    metaText: `${whenText}${authorText} · Al día`,
  };
}

async function loadTareasData() {
  try {
    const [rutinasRes, recadosRes] = await Promise.all([
      supabase.from("tareas_hogar").select("*").order("created_at", { ascending: true }),
      fetchRecados(),
    ]);

    if (!rutinasRes.error) state.rutinas = rutinasRes.data || [];
    if (!recadosRes.error) state.recados = recadosRes.data || [];
    saveHogarCache();
  } catch (err) {
    console.warn("Error cargando tareas/recados:", err);
  }
  renderRutinas();
  renderHogarRecados();
}

function renderRutinas() {
  const listEl = document.getElementById("rutinas-list");
  if (!listEl) return;
  listEl.innerHTML = "";

  if (state.rutinas.length === 0) {
    listEl.innerHTML = `
      <li class="hogar-empty">
        <span class="hogar-empty__icon" aria-hidden="true">🧹</span>
        <p class="hogar-empty__title">Sin rutinas configuradas</p>
        <p class="hogar-empty__sub">Crea rutinas como cambiar sábanas o limpiar el baño.</p>
      </li>
    `;
    return;
  }

  const enriched = state.rutinas
    .map((r) => ({ rutina: r, status: evaluateRutinaStatus(r) }))
    .sort((a, b) => {
      if (a.status.priority !== b.status.priority) {
        return a.status.priority - b.status.priority;
      }
      return b.status.daysOverdue - a.status.daysOverdue;
    });

  for (const { rutina, status } of enriched) {
    const li = document.createElement("li");
    li.className = "hig-list-row rutina-row";

    const iconWrap = document.createElement("div");
    iconWrap.className = "rutina-icon";
    iconWrap.innerHTML = `
      <span aria-hidden="true">${rutina.icono || "✨"}</span>
      <span class="rutina-status-dot rutina-status-dot--${status.level}" aria-hidden="true"></span>
    `;

    const body = document.createElement("div");
    body.className = "rutina-body";

    const titleEl = document.createElement("span");
    titleEl.className = "rutina-title";
    titleEl.textContent = rutina.titulo;

    const metaEl = document.createElement("span");
    metaEl.className = `rutina-meta${
      status.level !== "ok" ? ` rutina-meta--${status.level}` : ""
    }`;
    metaEl.textContent = status.metaText;

    body.append(titleEl, metaEl);

    const actions = document.createElement("div");
    actions.className = "rutina-actions";

    const doneBtn = document.createElement("button");
    doneBtn.type = "button";
    doneBtn.className = "rutina-done-btn";
    doneBtn.textContent = "Hecho";
    doneBtn.addEventListener("click", async () => {
      const nowIso = new Date().toISOString();
      const autor = getActiveAuthor();

      rutina.ultima_vez = nowIso;
      rutina.ultimo_autor = autor;
      renderRutinas();

      const { error } = await supabase
        .from("tareas_hogar")
        .update({ ultima_vez: nowIso, ultimo_autor: autor })
        .eq("id", rutina.id);

      if (error) {
        console.error("Error actualizando rutina:", error);
        showToast("No se pudo guardar el progreso");
        await loadTareasData();
      } else {
        showToast(`${rutina.titulo} hecha por ${autor} ✓`);
      }
    });

    const delBtn = document.createElement("button");
    delBtn.type = "button";
    delBtn.className = "row-delete-btn";
    delBtn.setAttribute("aria-label", `Eliminar rutina ${rutina.titulo}`);
    delBtn.innerHTML = TRASH_SVG;
    delBtn.addEventListener("click", () => {
      askConfirm({
        title: "Eliminar rutina",
        message: `¿Quieres eliminar la rutina "${rutina.titulo}"?`,
        onConfirm: async () => {
          const { error } = await supabase
            .from("tareas_hogar")
            .delete()
            .eq("id", rutina.id);
          if (error) {
            console.error("Error eliminando rutina:", error);
            showToast("No se pudo eliminar la rutina");
            return;
          }
          state.rutinas = state.rutinas.filter((x) => x.id !== rutina.id);
          renderRutinas();
          showToast("Rutina eliminada");
        },
      });
    });

    actions.append(doneBtn, delBtn);
    li.append(iconWrap, body, actions);
    listEl.appendChild(li);
  }
}

function renderHogarRecados() {
  const listEl = document.getElementById("hogar-recados-list");
  if (!listEl) return;
  listEl.innerHTML = "";

  if (state.recados.length === 0) {
    listEl.innerHTML = `
      <li class="hogar-empty">
        <span class="hogar-empty__icon" aria-hidden="true">✅</span>
        <p class="hogar-empty__title">Sin recados puntuales</p>
        <p class="hogar-empty__sub">Pulsa + Tarea para añadir un recado para Angel o Lily.</p>
      </li>
    `;
    return;
  }

  // Pendientes primero, completados después
  const sorted = [...state.recados].sort(
    (a, b) => Number(Boolean(a.completado)) - Number(Boolean(b.completado))
  );

  for (const recado of sorted) {
    const li = document.createElement("li");
    li.className = `hig-list-row compra-row${recado.completado ? " is-bought" : ""}`;

    const checkBtn = document.createElement("button");
    checkBtn.type = "button";
    checkBtn.className = "check-circle-btn";
    checkBtn.setAttribute("aria-label", `Completar recado ${recado.texto}`);
    checkBtn.innerHTML = `<span class="check-circle-btn__ring" aria-hidden="true">${
      recado.completado ? "✓" : ""
    }</span>`;

    checkBtn.addEventListener("click", async () => {
      const next = !recado.completado;
      recado.completado = next;
      renderHogarRecados();

      const { error } = await toggleRecado(recado.id, next);
      if (error) {
        console.error("Error actualizando recado:", error);
        recado.completado = !next;
        renderHogarRecados();
        showToast("No se pudo actualizar el recado");
      }
    });

    const body = document.createElement("div");
    body.className = "compra-row__body";
    const textEl = document.createElement("span");
    textEl.className = "compra-row__name";
    textEl.textContent = recado.texto;
    body.appendChild(textEl);

    const ownerBadge = document.createElement("span");
    const isLily = String(recado.nombre).toLowerCase() === "lily";
    ownerBadge.className = `owner-badge ${
      isLily ? "owner-badge--lily" : "owner-badge--angel"
    }`;
    ownerBadge.textContent = recado.nombre;

    const delBtn = document.createElement("button");
    delBtn.type = "button";
    delBtn.className = "row-delete-btn";
    delBtn.setAttribute("aria-label", `Eliminar recado ${recado.texto}`);
    delBtn.innerHTML = TRASH_SVG;
    delBtn.addEventListener("click", () => {
      askConfirm({
        title: "Eliminar recado",
        message: `¿Seguro que quieres eliminar "${recado.texto}"?`,
        onConfirm: async () => {
          const { error } = await deleteRecado(recado.id);
          if (error) {
            console.error("Error eliminando recado:", error);
            showToast("No se pudo eliminar el recado");
            return;
          }
          state.recados = state.recados.filter((x) => x.id !== recado.id);
          renderHogarRecados();
          showToast("Recado eliminado");
        },
      });
    });

    li.append(checkBtn, body, ownerBadge, delBtn);
    listEl.appendChild(li);
  }
}

function setTareaSheetMode(mode) {
  const isRutina = mode !== "recado";
  document.querySelectorAll("[data-tarea-mode]").forEach((btn) => {
    const active = btn.dataset.tareaMode === (isRutina ? "rutina" : "recado");
    btn.classList.toggle("is-active", active);
    btn.setAttribute("aria-selected", String(active));
  });

  const rutinaForm = document.getElementById("form-rutina");
  const recadoForm = document.getElementById("form-hogar-recado");
  if (rutinaForm) rutinaForm.hidden = !isRutina;
  if (recadoForm) recadoForm.hidden = isRutina;
}

function openTareaSheet(mode = "rutina") {
  setTareaSheetMode(mode);
  const owner = getActiveAuthor();
  const ownerInput = document.getElementById("hogar-recado-owner");
  if (ownerInput) ownerInput.value = owner;
  document.querySelectorAll("[data-hogar-recado-owner]").forEach((b) => {
    const active = b.dataset.hogarRecadoOwner === owner;
    b.classList.toggle("is-active", active);
    b.setAttribute("aria-selected", String(active));
  });
  tareaSheet?.open();
}

function initTareasSection() {
  const sheetEl = document.getElementById("sheet-tarea");
  const backdropEl = document.getElementById("sheet-backdrop-tarea");
  tareaSheet = createBottomSheet(sheetEl, backdropEl);

  document.querySelectorAll("[data-tarea-mode]").forEach((btn) => {
    btn.addEventListener("click", () => setTareaSheetMode(btn.dataset.tareaMode));
  });

  // Selector de icono de rutina
  const iconGrid = document.getElementById("rutina-icon-grid");
  const iconInput = document.getElementById("rutina-icono");
  if (iconGrid && iconInput) {
    iconGrid.innerHTML = "";
    RUTINA_ICONS.forEach((emoji, idx) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `icon-pick-btn${idx === 0 ? " is-selected" : ""}`;
      btn.textContent = emoji;
      btn.addEventListener("click", () => {
        iconInput.value = emoji;
        iconGrid.querySelectorAll(".icon-pick-btn").forEach((b) => {
          b.classList.toggle("is-selected", b === btn);
        });
      });
      iconGrid.appendChild(btn);
    });
  }

  // Presets de frecuencia en días
  const freqInput = document.getElementById("rutina-frecuencia");
  document.querySelectorAll("[data-freq-days]").forEach((btn) => {
    btn.addEventListener("click", () => {
      if (freqInput) freqInput.value = btn.dataset.freqDays;
      document.querySelectorAll("[data-freq-days]").forEach((b) => {
        b.classList.toggle("is-selected", b === btn);
      });
    });
  });

  // Selector de dueño en recado
  const ownerInput = document.getElementById("hogar-recado-owner");
  document.querySelectorAll("[data-hogar-recado-owner]").forEach((btn) => {
    btn.addEventListener("click", () => {
      if (ownerInput) ownerInput.value = btn.dataset.hogarRecadoOwner;
      document.querySelectorAll("[data-hogar-recado-owner]").forEach((b) => {
        const active = b === btn;
        b.classList.toggle("is-active", active);
        b.setAttribute("aria-selected", String(active));
      });
    });
  });

  // Crear rutina
  const formRutina = document.getElementById("form-rutina");
  formRutina?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const titulo = document.getElementById("rutina-titulo")?.value.trim();
    const icono = document.getElementById("rutina-icono")?.value || "🧹";
    const frecuencia_dias = Math.max(
      1,
      parseInt(document.getElementById("rutina-frecuencia")?.value || "7", 10)
    );
    const submitBtn = document.getElementById("rutina-submit-btn");
    if (!titulo) return;

    if (submitBtn) {
      submitBtn.disabled = true;
      submitBtn.textContent = "Guardando…";
    }

    const { data, error } = await supabase
      .from("tareas_hogar")
      .insert([
        {
          titulo,
          icono,
          frecuencia_dias,
          ultima_vez: null,
          ultimo_autor: null,
        },
      ])
      .select()
      .single();

    if (submitBtn) {
      submitBtn.disabled = false;
      submitBtn.textContent = "Guardar rutina";
    }

    if (error) {
      console.error("Error creando rutina:", error);
      showToast("No se pudo guardar la rutina");
      return;
    }

    if (data && !state.rutinas.some((x) => x.id === data.id)) {
      state.rutinas.push(data);
    }
    formRutina.reset();
    if (freqInput) freqInput.value = "7";
    renderRutinas();
    tareaSheet?.close();
    showToast("Rutina creada ✓");
  });

  // Crear recado puntual
  const formRecado = document.getElementById("form-hogar-recado");
  formRecado?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const nombre = document.getElementById("hogar-recado-owner")?.value || "Angel";
    const texto = document.getElementById("hogar-recado-texto")?.value.trim();
    const submitBtn = document.getElementById("hogar-recado-submit-btn");
    if (!texto) return;

    if (submitBtn) {
      submitBtn.disabled = true;
      submitBtn.textContent = "Guardando…";
    }

    const { data, error } = await createRecado({ nombre, texto });

    if (submitBtn) {
      submitBtn.disabled = false;
      submitBtn.textContent = "Añadir recado";
    }

    if (error) {
      console.error("Error creando recado:", error);
      showToast("No se pudo guardar el recado");
      return;
    }

    if (data && !state.recados.some((x) => x.id === data.id)) {
      state.recados.push(data);
    }
    formRecado.reset();
    renderHogarRecados();
    tareaSheet?.close();
    showToast("Recado añadido ✓");
  });
}

// ==========================================================================
// SECCIÓN 3: MENÚ SEMANAL (`menu_semanal` + `recetas`)
// ==========================================================================
async function loadMenuAndRecetas() {
  try {
    const [menuRes, recetasRes] = await Promise.all([
      supabase.from("menu_semanal").select("*"),
      supabase.from("recetas").select("*").order("nombre", { ascending: true }),
    ]);

    if (!menuRes.error) {
      state.menuSlots.clear();
      for (const row of menuRes.data || []) {
        state.menuSlots.set(`${row.dia_semana}-${row.tipo}`, row);
      }
    }
    if (!recetasRes.error) {
      state.recetas = recetasRes.data || [];
    }
    saveHogarCache();
  } catch (err) {
    console.warn("Error cargando menú/recetas:", err);
  }
  renderMenuWeek();
}

function renderMenuWeek() {
  const container = document.getElementById("menu-days-list");
  if (!container) return;
  container.innerHTML = "";

  const todayNum = getTodayIsoDay();

  for (const day of WEEK_DAYS) {
    const isToday = day.num === todayNum;
    const card = document.createElement("article");
    card.className = `hig-card menu-day-card${isToday ? " menu-day-card--today" : ""}`;

    const head = document.createElement("div");
    head.className = "menu-day-card__head";

    const title = document.createElement("h3");
    title.className = "menu-day-card__title";
    title.textContent = day.name;
    head.appendChild(title);

    if (isToday) {
      const badge = document.createElement("span");
      badge.className = "menu-today-badge";
      badge.textContent = "Hoy";
      head.appendChild(badge);
    }

    const slotsWrap = document.createElement("div");
    slotsWrap.className = "menu-slots";

    for (const tipo of ["comida", "cena"]) {
      const row = state.menuSlots.get(`${day.num}-${tipo}`);
      const plato = row?.plato?.trim() || "";
      const ingText = normalizeIngredientsToText(row?.ingredientes);

      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "menu-slot-btn";
      btn.addEventListener("click", () => openMenuSlotEditor(day.num, tipo));

      const icon = document.createElement("span");
      icon.className = "menu-slot-btn__icon";
      icon.setAttribute("aria-hidden", "true");
      icon.textContent = tipo === "comida" ? "☀️" : "🌙";

      const body = document.createElement("span");
      body.className = "menu-slot-btn__body";

      const typeLbl = document.createElement("span");
      typeLbl.className = "menu-slot-btn__type";
      typeLbl.textContent = tipo === "comida" ? "Comida" : "Cena";

      const dishLbl = document.createElement("span");
      dishLbl.className = `menu-slot-btn__dish${plato ? "" : " menu-slot-btn__dish--empty"}`;
      dishLbl.textContent = plato || `Añadir ${tipo}…`;

      body.append(typeLbl, dishLbl);

      if (ingText) {
        const ingLbl = document.createElement("span");
        ingLbl.className = "menu-slot-btn__ing";
        ingLbl.textContent = ingText;
        body.appendChild(ingLbl);
      }

      btn.append(icon, body);
      slotsWrap.appendChild(btn);
    }

    card.append(head, slotsWrap);
    container.appendChild(card);
  }
}

function renderRecetasChips() {
  const wrap = document.getElementById("menu-recetas-wrap");
  const chipsEl = document.getElementById("menu-recetas-chips");
  const platoInput = document.getElementById("menu-plato-input");
  const ingInput = document.getElementById("menu-ingredientes-input");
  if (!wrap || !chipsEl) return;

  wrap.hidden = state.recetas.length === 0;
  chipsEl.innerHTML = "";

  for (const receta of state.recetas) {
    const chip = document.createElement("button");
    chip.type = "button";
    chip.className = "receta-chip";
    chip.textContent = `📖 ${receta.nombre}`;
    chip.addEventListener("click", () => {
      if (platoInput) platoInput.value = receta.nombre || "";
      if (ingInput) ingInput.value = normalizeIngredientsToText(receta.ingredientes);
      showToast(`Receta "${receta.nombre}" cargada`);
    });
    chipsEl.appendChild(chip);
  }
}

function openMenuSlotEditor(diaSemana, tipo) {
  state.editingSlot = { dia_semana: diaSemana, tipo };
  const dayName = WEEK_DAYS.find((d) => d.num === diaSemana)?.name || "Día";
  const row = state.menuSlots.get(`${diaSemana}-${tipo}`);

  const titleEl = document.getElementById("sheet-menu-title");
  const platoInput = document.getElementById("menu-plato-input");
  const ingInput = document.getElementById("menu-ingredientes-input");
  const saveRecetaCheck = document.getElementById("menu-save-receta");
  const clearBtn = document.getElementById("menu-clear-slot-btn");

  if (titleEl) {
    titleEl.textContent = `${dayName} · ${tipo === "comida" ? "Comida" : "Cena"}`;
  }
  if (platoInput) platoInput.value = row?.plato || "";
  if (ingInput) ingInput.value = normalizeIngredientsToText(row?.ingredientes);
  if (saveRecetaCheck) saveRecetaCheck.checked = false;
  if (clearBtn) clearBtn.hidden = !row?.plato;

  renderRecetasChips();
  menuSheet?.open();
}

async function upsertMenuSlot({ dia_semana, tipo, plato, ingredientesText }) {
  const updated_at = new Date().toISOString();

  const tryPersist = async (ingValue) => {
    const payload = { dia_semana, tipo, plato, ingredientes: ingValue, updated_at };
    const { error: upsertErr } = await supabase
      .from("menu_semanal")
      .upsert(payload, { onConflict: "dia_semana,tipo" });

    if (!upsertErr) return { error: null, payload };

    // Fallback si no existe constraint compuesto en upsert
    const { data: existing, error: selErr } = await supabase
      .from("menu_semanal")
      .select("dia_semana,tipo")
      .eq("dia_semana", dia_semana)
      .eq("tipo", tipo)
      .maybeSingle();

    if (selErr) return { error: selErr };

    if (existing) {
      const { error: updErr } = await supabase
        .from("menu_semanal")
        .update({ plato, ingredientes: ingValue, updated_at })
        .eq("dia_semana", dia_semana)
        .eq("tipo", tipo);
      return { error: updErr, payload };
    }

    const { error: insErr } = await supabase.from("menu_semanal").insert([payload]);
    return { error: insErr, payload };
  };

  let res = await tryPersist(ingredientesText);
  // Si la columna ingredientes fuese text[] en Postgres, reintentamos con array
  if (res.error && /malformed array|array/i.test(String(res.error.message || ""))) {
    res = await tryPersist(parseIngredientsList(ingredientesText));
  }
  return res;
}

function initMenuSection() {
  const sheetEl = document.getElementById("sheet-menu");
  const backdropEl = document.getElementById("sheet-backdrop-menu");
  menuSheet = createBottomSheet(sheetEl, backdropEl);

  const form = document.getElementById("form-menu");
  form?.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!state.editingSlot) return;

    const { dia_semana, tipo } = state.editingSlot;
    const plato = document.getElementById("menu-plato-input")?.value.trim() || "";
    const ingredientesText =
      document.getElementById("menu-ingredientes-input")?.value.trim() || "";
    const saveAsReceta = Boolean(document.getElementById("menu-save-receta")?.checked);
    const submitBtn = document.getElementById("menu-submit-btn");

    if (!plato) {
      showToast("Escribe el nombre del plato");
      return;
    }

    if (submitBtn) {
      submitBtn.disabled = true;
      submitBtn.textContent = "Guardando…";
    }

    const { error, payload } = await upsertMenuSlot({
      dia_semana,
      tipo,
      plato,
      ingredientesText,
    });

    if (error) {
      console.error("Error guardando menú:", error);
      showToast("No se pudo guardar el menú");
      if (submitBtn) {
        submitBtn.disabled = false;
        submitBtn.textContent = "Guardar plato";
      }
      return;
    }

    state.menuSlots.set(`${dia_semana}-${tipo}`, payload);

    // Guardar como receta si se activó el toggle y no existe ya
    if (saveAsReceta) {
      const exists = state.recetas.some(
        (r) => String(r.nombre || "").toLowerCase() === plato.toLowerCase()
      );
      if (!exists) {
        let recetaRes = await supabase
          .from("recetas")
          .insert([{ nombre: plato, ingredientes: ingredientesText }])
          .select()
          .single();

        if (
          recetaRes.error &&
          /malformed array|array/i.test(String(recetaRes.error.message || ""))
        ) {
          recetaRes = await supabase
            .from("recetas")
            .insert([{ nombre: plato, ingredientes: parseIngredientsList(ingredientesText) }])
            .select()
            .single();
        }

        if (!recetaRes.error && recetaRes.data) {
          state.recetas.push(recetaRes.data);
          state.recetas.sort((a, b) =>
            String(a.nombre).localeCompare(String(b.nombre), "es")
          );
        }
      }
    }

    if (submitBtn) {
      submitBtn.disabled = false;
      submitBtn.textContent = "Guardar plato";
    }

    renderMenuWeek();
    menuSheet?.close();
    showToast("Menú actualizado ✓");
  });

  // Vaciar slot
  const clearBtn = document.getElementById("menu-clear-slot-btn");
  clearBtn?.addEventListener("click", async () => {
    if (!state.editingSlot) return;
    const { dia_semana, tipo } = state.editingSlot;

    const { error } = await supabase
      .from("menu_semanal")
      .delete()
      .eq("dia_semana", dia_semana)
      .eq("tipo", tipo);

    if (error) {
      console.error("Error vaciando slot:", error);
      showToast("No se pudo vaciar el plato");
      return;
    }

    state.menuSlots.delete(`${dia_semana}-${tipo}`);
    renderMenuWeek();
    menuSheet?.close();
    showToast("Slot vaciado");
  });

  // Enviar ingredientes a la lista de la compra
  const sendCompraBtn = document.getElementById("menu-send-compra-btn");
  sendCompraBtn?.addEventListener("click", async () => {
    const raw = document.getElementById("menu-ingredientes-input")?.value || "";
    const ingredients = parseIngredientsList(raw);
    if (ingredients.length === 0) {
      showToast("Añade primero algunos ingredientes");
      return;
    }

    sendCompraBtn.disabled = true;
    sendCompraBtn.textContent = "Enviando…";

    const autor = getActiveAuthor();
    const toInsert = [];
    const toReactivateIds = [];

    for (const ing of ingredients) {
      const match = state.compraItems.find(
        (item) => String(item.nombre || "").trim().toLowerCase() === ing.toLowerCase()
      );
      if (match) {
        if (match.comprado) {
          toReactivateIds.push(match.id);
        }
      } else {
        toInsert.push({
          nombre: ing,
          categoria: inferCompraCategory(ing),
          comprado: false,
          es_frecuente: false,
          anadido_por: autor,
        });
      }
    }

    let addedCount = 0;

    try {
      if (toReactivateIds.length > 0) {
        const { error: updErr } = await supabase
          .from("compra_items")
          .update({ comprado: false })
          .in("id", toReactivateIds);
        if (updErr) throw updErr;
        addedCount += toReactivateIds.length;
      }

      if (toInsert.length > 0) {
        const { error: insErr } = await supabase.from("compra_items").insert(toInsert);
        if (insErr) throw insErr;
        addedCount += toInsert.length;
      }

      await loadCompraItems();
      showToast(
        addedCount > 0
          ? `${addedCount} ${addedCount === 1 ? "ingrediente enviado" : "ingredientes enviados"} a la compra ✓`
          : "Todos los ingredientes ya estaban en la compra"
      );
    } catch (err) {
      console.error("Error enviando ingredientes:", err);
      showToast("No se pudieron enviar los ingredientes");
    } finally {
      sendCompraBtn.disabled = false;
      sendCompraBtn.textContent = "🛒 Enviar ingredientes a la compra";
    }
  });
}

// ==========================================================================
// SECCIÓN 4: GASTOS COMPARTIDOS (`gastos`)
// ==========================================================================
function getMonthBounds(year, monthIndex) {
  const first = new Date(year, monthIndex, 1);
  const last = new Date(year, monthIndex + 1, 0);
  return {
    startIso: toIsoDateInput(first),
    endIso: toIsoDateInput(last),
    label: first.toLocaleDateString("es-ES", { month: "long", year: "numeric" }),
  };
}

async function loadGastosForMonth() {
  const { startIso, endIso, label } = getMonthBounds(
    state.gastosYear,
    state.gastosMonth
  );
  const labelEl = document.getElementById("gastos-month-label");
  if (labelEl) labelEl.textContent = label;

  try {
    const { data, error } = await supabase
      .from("gastos")
      .select("*")
      .gte("fecha", startIso)
      .lte("fecha", endIso)
      .order("fecha", { ascending: false })
      .order("created_at", { ascending: false });

    if (error) throw error;
    state.gastos = data || [];
    saveHogarCache();
  } catch (err) {
    console.warn("Error cargando gastos:", err);
  }

  renderGastos();
}

function renderGastos() {
  const totalEl = document.getElementById("gastos-total-amount");
  const angelEl = document.getElementById("gastos-angel-total");
  const lilyEl = document.getElementById("gastos-lily-total");
  const balanceEl = document.getElementById("gastos-balance-banner");
  const listEl = document.getElementById("gastos-list");

  let totalCents = 0;
  let angelPaidCents = 0;
  let lilyPaidCents = 0;
  // Positivo = Lily debe a Angel; Negativo = Angel debe a Lily
  let angelNetCents = 0;

  for (const g of state.gastos) {
    const cents = Math.round((Number(g.importe) || 0) * 100);
    totalCents += cents;

    const payer = toDbPlayerName(g.pagado_por) || "Angel";
    const split = g.tipo_reparto === "todo_otro" ? "todo_otro" : "mitad";
    const owedCents = split === "todo_otro" ? cents : Math.round(cents / 2);

    if (payer === "Angel") {
      angelPaidCents += cents;
      angelNetCents += owedCents;
    } else {
      lilyPaidCents += cents;
      angelNetCents -= owedCents;
    }
  }

  if (totalEl) totalEl.textContent = formatCents(totalCents);
  if (angelEl) angelEl.textContent = formatCents(angelPaidCents);
  if (lilyEl) lilyEl.textContent = formatCents(lilyPaidCents);

  if (balanceEl) {
    if (Math.abs(angelNetCents) < 1) {
      balanceEl.textContent = "Estáis en paz ✨";
      balanceEl.classList.add("gastos-balance-banner--even");
    } else if (angelNetCents > 0) {
      balanceEl.textContent = `Lily debe ${formatCents(angelNetCents)} a Angel`;
      balanceEl.classList.remove("gastos-balance-banner--even");
    } else {
      balanceEl.textContent = `Angel debe ${formatCents(Math.abs(angelNetCents))} a Lily`;
      balanceEl.classList.remove("gastos-balance-banner--even");
    }
  }

  if (!listEl) return;
  listEl.innerHTML = "";

  if (state.gastos.length === 0) {
    listEl.innerHTML = `
      <li class="hogar-empty">
        <span class="hogar-empty__icon" aria-hidden="true">💶</span>
        <p class="hogar-empty__title">Sin gastos este mes</p>
        <p class="hogar-empty__sub">Pulsa + Gasto para registrar un movimiento compartido.</p>
      </li>
    `;
    return;
  }

  for (const g of state.gastos) {
    const cents = Math.round((Number(g.importe) || 0) * 100);
    const payer = toDbPlayerName(g.pagado_por) || "Angel";
    const splitText = g.tipo_reparto === "todo_otro" ? "100%" : "50/50";
    const icon = GASTO_CATEGORY_ICONS[g.categoria] || "🧾";

    const li = document.createElement("li");
    li.className = "hig-list-row gasto-row";

    const iconBox = document.createElement("div");
    iconBox.className = "gasto-row__icon";
    iconBox.setAttribute("aria-hidden", "true");
    iconBox.textContent = icon;

    const body = document.createElement("div");
    body.className = "gasto-row__body";

    const top = document.createElement("div");
    top.className = "gasto-row__top";

    const conceptEl = document.createElement("span");
    conceptEl.className = "gasto-row__concept";
    conceptEl.textContent = g.concepto;
    top.appendChild(conceptEl);

    if (g.es_fijo) {
      const fijoBadge = document.createElement("span");
      fijoBadge.className = "gasto-fijo-pill";
      fijoBadge.textContent = "Fijo";
      top.appendChild(fijoBadge);
    }

    const meta = document.createElement("span");
    meta.className = "gasto-row__meta";
    meta.textContent = `${formatShortDate(g.fecha)} · Pagó ${payer} · ${splitText}`;

    body.append(top, meta);

    const right = document.createElement("div");
    right.className = "gasto-row__right";

    const amountEl = document.createElement("span");
    amountEl.className = "gasto-row__amount tabular-nums";
    amountEl.textContent = formatCents(cents);

    const delBtn = document.createElement("button");
    delBtn.type = "button";
    delBtn.className = "row-delete-btn";
    delBtn.setAttribute("aria-label", `Eliminar gasto ${g.concepto}`);
    delBtn.innerHTML = TRASH_SVG;
    delBtn.addEventListener("click", () => {
      askConfirm({
        title: "Eliminar gasto",
        message: `¿Seguro que quieres eliminar "${g.concepto}" (${formatCents(cents)})?`,
        onConfirm: async () => {
          const { error } = await supabase.from("gastos").delete().eq("id", g.id);
          if (error) {
            console.error("Error eliminando gasto:", error);
            showToast("No se pudo eliminar el gasto");
            return;
          }
          state.gastos = state.gastos.filter((x) => x.id !== g.id);
          renderGastos();
          showToast("Gasto eliminado");
        },
      });
    });

    right.append(amountEl, delBtn);
    li.append(iconBox, body, right);
    listEl.appendChild(li);
  }
}

function openGastoSheet() {
  const form = document.getElementById("form-gasto");
  form?.reset();

  const payer = getActiveAuthor();
  const payerInput = document.getElementById("gasto-pagado-por");
  if (payerInput) payerInput.value = payer;
  document.querySelectorAll("[data-gasto-payer]").forEach((b) => {
    const active = b.dataset.gastoPayer === payer;
    b.classList.toggle("is-active", active);
    b.setAttribute("aria-selected", String(active));
  });

  const splitInput = document.getElementById("gasto-reparto");
  if (splitInput) splitInput.value = "mitad";
  document.querySelectorAll("[data-gasto-split]").forEach((b) => {
    const active = b.dataset.gastoSplit === "mitad";
    b.classList.toggle("is-active", active);
    b.setAttribute("aria-selected", String(active));
  });

  // Fecha por defecto dentro del mes actualmente seleccionado
  const today = new Date();
  const isCurrentMonth =
    today.getFullYear() === state.gastosYear && today.getMonth() === state.gastosMonth;
  const defaultDate = isCurrentMonth
    ? today
    : new Date(state.gastosYear, state.gastosMonth, 1);
  const fechaInput = document.getElementById("gasto-fecha");
  if (fechaInput) fechaInput.value = toIsoDateInput(defaultDate);

  gastoSheet?.open();
  setTimeout(() => document.getElementById("gasto-importe")?.focus(), 220);
}

function initGastosSection() {
  const sheetEl = document.getElementById("sheet-gasto");
  const backdropEl = document.getElementById("sheet-backdrop-gasto");
  gastoSheet = createBottomSheet(sheetEl, backdropEl);

  document.getElementById("gastos-prev-month")?.addEventListener("click", () => {
    state.gastosMonth -= 1;
    if (state.gastosMonth < 0) {
      state.gastosMonth = 11;
      state.gastosYear -= 1;
    }
    loadGastosForMonth();
  });

  document.getElementById("gastos-next-month")?.addEventListener("click", () => {
    state.gastosMonth += 1;
    if (state.gastosMonth > 11) {
      state.gastosMonth = 0;
      state.gastosYear += 1;
    }
    loadGastosForMonth();
  });

  document.querySelectorAll("[data-gasto-payer]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const inp = document.getElementById("gasto-pagado-por");
      if (inp) inp.value = btn.dataset.gastoPayer;
      document.querySelectorAll("[data-gasto-payer]").forEach((b) => {
        const active = b === btn;
        b.classList.toggle("is-active", active);
        b.setAttribute("aria-selected", String(active));
      });
    });
  });

  document.querySelectorAll("[data-gasto-split]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const inp = document.getElementById("gasto-reparto");
      if (inp) inp.value = btn.dataset.gastoSplit;
      document.querySelectorAll("[data-gasto-split]").forEach((b) => {
        const active = b === btn;
        b.classList.toggle("is-active", active);
        b.setAttribute("aria-selected", String(active));
      });
    });
  });

  const form = document.getElementById("form-gasto");
  form?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const rawImporte = document.getElementById("gasto-importe")?.value.trim() || "";
    const parsedImporte = parseFloat(rawImporte.replace(/\s+/g, "").replace(",", "."));
    const concepto = document.getElementById("gasto-concepto")?.value.trim() || "";
    const categoria = document.getElementById("gasto-categoria")?.value || "Otros";
    const pagado_por = document.getElementById("gasto-pagado-por")?.value || "Angel";
    const tipo_reparto = document.getElementById("gasto-reparto")?.value || "mitad";
    const es_fijo = Boolean(document.getElementById("gasto-fijo")?.checked);
    const fecha = document.getElementById("gasto-fecha")?.value || toIsoDateInput();
    const submitBtn = document.getElementById("gasto-submit-btn");

    if (!Number.isFinite(parsedImporte) || parsedImporte <= 0) {
      showToast("Introduce un importe válido");
      return;
    }
    if (!concepto) {
      showToast("Escribe un concepto");
      return;
    }

    const importe = Math.round(parsedImporte * 100) / 100;

    if (submitBtn) {
      submitBtn.disabled = true;
      submitBtn.textContent = "Guardando…";
    }

    const { error } = await supabase.from("gastos").insert([
      {
        concepto,
        importe,
        categoria,
        pagado_por,
        tipo_reparto,
        es_fijo,
        fecha,
      },
    ]);

    if (submitBtn) {
      submitBtn.disabled = false;
      submitBtn.textContent = "Guardar gasto";
    }

    if (error) {
      console.error("Error guardando gasto:", error);
      showToast("No se pudo guardar el gasto");
      return;
    }

    // Navegar al mes de la fecha guardada si es distinto
    const [fy, fm] = fecha.split("-").map(Number);
    if (fy && fm) {
      state.gastosYear = fy;
      state.gastosMonth = fm - 1;
    }

    await loadGastosForMonth();
    gastoSheet?.close();
    showToast("Gasto guardado ✓");
  });
}

// ==========================================================================
// Suscripción Supabase Realtime (Compra, Tareas, Menú, Recetas, Gastos)
// ==========================================================================
function initRealtime() {
  try {
    realtimeChannel = supabase
      .channel("hogar_live")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "compra_items" },
        () => loadCompraItems()
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "tareas_hogar" },
        () => loadTareasData()
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "recados" },
        () => loadTareasData()
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "menu_semanal" },
        () => loadMenuAndRecetas()
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "recetas" },
        () => loadMenuAndRecetas()
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "gastos" },
        () => loadGastosForMonth()
      )
      .subscribe();
  } catch (err) {
    console.warn("No se pudo activar Realtime en Hogar:", err);
  }
}

// ==========================================================================
// Arranque del Módulo Hogar
// ==========================================================================
document.addEventListener("DOMContentLoaded", () => {
  mountTabBar({ activeTab: "hogar" });
  initConfirmSheet();
  initInternalNavigation();
  initCompraSection();
  initTareasSection();
  initMenuSection();
  initGastosSection();

  // Render instantáneo (0ms) desde caché local + revalidación paralela en Supabase
  hydrateHogarFromCache();
  Promise.all([
    loadCompraItems(),
    loadTareasData(),
    loadMenuAndRecetas(),
    loadGastosForMonth(),
  ]);
  initRealtime();
});

window.addEventListener("beforeunload", () => {
  if (realtimeChannel) {
    supabase.removeChannel(realtimeChannel);
  }
});

// Usamos el cliente compartido desde auth.js (mismo que en recados.js)
import { supabase } from "./auth.js";

// === Cumpleaños fijos compartidos entre eventos.html y Hoy ===
export const FIXED_BIRTHDAYS = [
  { id: "bday-angel", titulo: "Cumpleaños mor", month: 6, day: 10, fijo: true, emoji: "🎂" }, // 10 de julio
  { id: "bday-lily", titulo: "Cumpleaños cosa", month: 4, day: 4, fijo: true, emoji: "🎂" },  // 4 de mayo
];

export function getNextAnnualDateMs(monthIndex, day, now = new Date()) {
  const year = now.getFullYear();
  let candidate = new Date(year, monthIndex, day, 0, 0, 0, 0);
  if (candidate.getTime() <= now.getTime()) {
    candidate = new Date(year + 1, monthIndex, day, 0, 0, 0, 0);
  }
  return candidate.getTime();
}

export async function fetchEventos() {
  return supabase
    .from("eventos")
    .select("*")
    .order("fecha", { ascending: true });
}

export async function createEvento({ titulo, fechaMs, fijo = false }) {
  return supabase
    .from("eventos")
    .insert([
      {
        titulo: String(titulo),
        fecha: String(fechaMs),
        fijo: Boolean(fijo),
      },
    ])
    .select()
    .single();
}

export async function deleteEvento(id) {
  return supabase.from("eventos").delete().eq("id", id);
}

/**
 * Devuelve el próximo evento futuro combinando la tabla `eventos` de Supabase
 * con los cumpleaños fijos. Si falla la red, devuelve el cumpleaños más próximo.
 */
export async function fetchProximoEvento() {
  const nowMs = Date.now();
  const candidates = FIXED_BIRTHDAYS.map((b) => ({
    id: b.id,
    titulo: b.titulo,
    fechaMs: getNextAnnualDateMs(b.month, b.day),
    fijo: true,
    emoji: b.emoji,
  }));

  let offline = false;

  try {
    const { data, error } = await fetchEventos();
    if (error) {
      offline = true;
      console.warn("No se pudieron cargar eventos de Supabase:", error);
    } else if (Array.isArray(data)) {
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
            emoji: ev.fijo ? "🎂" : "🎉",
          });
        }
      }
    }
  } catch (err) {
    offline = true;
    console.warn("Error de red al cargar eventos:", err);
  }

  candidates.sort((a, b) => a.fechaMs - b.fechaMs);
  return {
    event: candidates[0] || null,
    offline,
  };
}

// ==========================================================================
// Lógica específica de eventos.html (solo se ejecuta si existen sus elementos)
// ==========================================================================
function initEventosPage() {
  const dynamicList = document.getElementById("event-dynamic-list");
  if (!dynamicList) return;

  const openAddBtn = document.getElementById("open-add-event");
  const closePopupBtn = document.getElementById("close-popup");
  const addEventBtn = document.getElementById("add-event-btn");
  const eventPopup = document.getElementById("event-popup");

  openAddBtn?.addEventListener("click", (e) => {
    e.preventDefault();
    eventPopup?.classList.remove("hidden");
  });

  closePopupBtn?.addEventListener("click", () => {
    eventPopup?.classList.add("hidden");
  });

  addEventBtn?.addEventListener("click", async () => {
    const titleInput = document.getElementById("event-title");
    const dateInput = document.getElementById("event-date");
    const title = titleInput?.value.trim();
    const dateValue = dateInput?.value;

    if (!title || !dateValue) {
      alert("Por favor completa todos los campos");
      return;
    }

    const fixedDate = new Date(dateValue);
    const now = new Date();
    if (fixedDate < now) {
      fixedDate.setFullYear(now.getFullYear() + 1);
    }

    const { data, error } = await supabase
      .from("eventos")
      .insert([
        {
          titulo: String(title),
          fecha: String(fixedDate.getTime()),
          fijo: false,
        },
      ])
      .select();

    if (error) {
      console.error("🔴 Supabase insert error:", error);
      alert("Error al guardar el evento: " + (error.message || JSON.stringify(error)));
      return;
    }

    renderEvent({
      id: data[0].id,
      titulo: title,
      fecha: fixedDate.getTime(),
      fijo: false,
    });

    if (titleInput) titleInput.value = "";
    if (dateInput) dateInput.value = "";
    eventPopup?.classList.add("hidden");
  });

  function renderEvent(evento) {
    const fecha = new Date(Number(evento.fecha));
    const card = document.createElement("div");
    card.className = "card";

    const isBirthday = evento.fijo;

    card.innerHTML = `
      <h2>${isBirthday ? "🎂" : "🎉"} ${evento.titulo}</h2>
      <p class="date-note">${fecha.toLocaleDateString("es-ES", {
        day: "numeric",
        month: "long",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      })}</p>
      <div class="countdown"></div>
      ${!isBirthday ? `<button class="delete-btn"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18"/><path d="M8 6V4.5A1.5 1.5 0 0 1 9.5 3h5A1.5 1.5 0 0 1 16 4.5V6"/><path d="M19 6l-1 13.5A2 2 0 0 1 16 21.5H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6M14 11v6"/></svg> Eliminar</button>` : ""}
    `;

    dynamicList.appendChild(card);
    iniciarCuentaAtras(card.querySelector(".countdown"), fecha.getTime());

    if (!isBirthday) {
      card.querySelector(".delete-btn")?.addEventListener("click", async () => {
        const { error } = await supabase.from("eventos").delete().eq("id", evento.id);
        if (error) {
          console.error("Error al eliminar:", error);
          alert("Error al eliminar el evento");
        } else {
          card.remove();
        }
      });
    }
  }

  function iniciarCuentaAtras(elemento, fechaObjetivo) {
    const intervalo = setInterval(() => {
      const diff = fechaObjetivo - Date.now();
      if (diff <= 0) {
        elemento.innerHTML = `<span>¡Completado!</span>`;
        clearInterval(intervalo);
        return;
      }
      const d = Math.floor(diff / (1000 * 60 * 60 * 24));
      const h = Math.floor((diff / (1000 * 60 * 60)) % 24);
      const m = Math.floor((diff / (1000 * 60)) % 60);
      const s = Math.floor((diff / 1000) % 60);

      elemento.innerHTML = `
        <div><span class="num">${d}</span><span class="lbl">Días</span></div>
        <div><span class="num">${h}</span><span class="lbl">Horas</span></div>
        <div><span class="num">${m}</span><span class="lbl">Min</span></div>
        <div><span class="num">${s}</span><span class="lbl">Seg</span></div>
      `;
    }, 1000);
  }

  // 1) Inicializar cumpleaños fijos en eventos.html
  document.querySelectorAll(".countdown[data-date]").forEach((el) => {
    const targetDate = new Date(el.dataset.date);
    const now = new Date();
    if (targetDate < now) {
      targetDate.setFullYear(now.getFullYear() + 1);
    }
    iniciarCuentaAtras(el, targetDate.getTime());
  });

  // 2) Cargar eventos guardados en Supabase
  fetchEventos().then(({ data, error }) => {
    if (error) {
      console.error("Error al cargar eventos:", error);
      return;
    }
    (data || []).forEach((evento) => renderEvent(evento));
  });
}

window.addEventListener("DOMContentLoaded", initEventosPage);

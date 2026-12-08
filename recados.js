// Usamos el cliente compartido desde auth.js
import { supabase } from "./auth.js";

// ==========================================================================
// Servicios reutilizables de la tabla `recados` (usados por recados.html y Hoy)
// ==========================================================================

export async function fetchRecados({ nombre = null, onlyPending = false } = {}) {
  let query = supabase
    .from("recados")
    .select("*")
    .order("id", { ascending: true });

  if (nombre) {
    query = query.eq("nombre", nombre);
  }
  if (onlyPending) {
    query = query.eq("completado", false);
  }

  return query;
}

export async function toggleRecado(id, completado) {
  return supabase
    .from("recados")
    .update({ completado: Boolean(completado) })
    .eq("id", id);
}

export async function createRecado({ nombre, texto }) {
  return supabase
    .from("recados")
    .insert([{ nombre, texto, completado: false }])
    .select()
    .single();
}

export async function deleteRecado(id) {
  return supabase.from("recados").delete().eq("id", id);
}

// ==========================================================================
// Lógica específica de recados.html (solo se ejecuta si existen sus listas)
// ==========================================================================
function initRecadosPage() {
  const angelList = document.getElementById("recados-angel");
  const lilyList = document.getElementById("recados-lily");
  if (!angelList && !lilyList) return;

  async function cargarRecados(nombre, contenedorId) {
    const lista = document.getElementById(contenedorId);
    if (!lista) return;

    const { data, error } = await fetchRecados({ nombre });
    if (error) {
      console.error("Error al cargar recados:", error);
      return;
    }

    lista.innerHTML = "";

    (data || []).forEach((recado) => {
      const li = document.createElement("li");
      li.className = `recado-item ${recado.completado ? "completed" : ""}`;
      li.innerHTML = `
        <label>
          <input type="checkbox" ${recado.completado ? "checked" : ""}>
          <span></span>
        </label>
        <button class="delete-recado material-symbols-outlined">delete</button>
      `;
      li.querySelector("span").textContent = recado.texto;

      li.querySelector("input").addEventListener("change", async (e) => {
        const nuevoEstado = e.target.checked;
        await toggleRecado(recado.id, nuevoEstado);
        li.classList.toggle("completed", nuevoEstado);
      });

      li.querySelector(".delete-recado").addEventListener("click", async () => {
        const { error: delErr } = await deleteRecado(recado.id);
        if (delErr) {
          console.error("Error al eliminar recado:", delErr);
          alert("No se pudo eliminar el recado");
        } else {
          li.remove();
        }
      });

      lista.appendChild(li);
    });
  }

  cargarRecados("Angel", "recados-angel");
  cargarRecados("Lily", "recados-lily");

  document.getElementById("open-add-recado")?.addEventListener("click", (e) => {
    e.preventDefault();
    document.getElementById("recado-popup")?.classList.remove("hidden");
  });

  document.getElementById("close-popup")?.addEventListener("click", () => {
    document.getElementById("recado-popup")?.classList.add("hidden");
  });

  document.getElementById("add-recado-btn")?.addEventListener("click", async () => {
    const userEl = document.getElementById("recado-user");
    const textEl = document.getElementById("recado-text");
    const user = userEl?.value;
    const texto = textEl?.value.trim();

    if (!user || !texto) {
      alert("Por favor selecciona una persona y escribe el recado");
      return;
    }

    const { error } = await createRecado({ nombre: user, texto });
    if (error) {
      console.error("Error al guardar recado:", error);
      alert("Error al guardar el recado");
      return;
    }

    await cargarRecados(user, user === "Angel" ? "recados-angel" : "recados-lily");

    if (userEl) userEl.value = "";
    if (textEl) textEl.value = "";
    document.getElementById("recado-popup")?.classList.add("hidden");
  });
}

window.addEventListener("DOMContentLoaded", initRecadosPage);

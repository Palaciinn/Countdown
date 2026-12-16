import { useEffect, useMemo, useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Check,
  ChevronDown,
  ExternalLink,
  Plus,
  Sparkles,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "../../context/AuthContext";
import { supabase } from "../../lib/supabase";
import { extractSupabaseErrorMessage } from "../../lib/mediaUpload";
import { HigDrawer } from "../HigDrawer";
import { ConfirmDrawer } from "../ConfirmDrawer";
import {
  getWishlistCategoryConfig,
  sanitizeHttpUrl,
  WISHLIST_CATEGORIES,
  type WishlistCategory,
  type WishlistItem,
} from "./nosotrosTypes";

interface WishlistTabProps {
  addOpen: boolean;
  onAddOpenChange: (open: boolean) => void;
}

async function fetchWishlistItems(): Promise<WishlistItem[]> {
  const { data, error } = await supabase
    .from("wishlist_items")
    .select("*")
    .order("created_at", { ascending: false });
  if (error) {
    console.error("[WishlistTab] Error cargando wishlist_items:", error);
    throw error;
  }
  return (data as WishlistItem[]) ?? [];
}

export function WishlistTab({ addOpen, onAddOpenChange }: WishlistTabProps) {
  const queryClient = useQueryClient();
  const { playerDbName } = useAuth();
  const activeAuthor = playerDbName ?? "Angel";

  const { data: items = [], isLoading } = useQuery({
    queryKey: ["wishlist_items"],
    queryFn: fetchWishlistItems,
  });

  const [categoryFilter, setCategoryFilter] = useState<"Todos" | WishlistCategory>(
    "Todos"
  );
  const [completedExpanded, setCompletedExpanded] = useState(false);

  // Estado del Drawer (crear o editar)
  const [editingItem, setEditingItem] = useState<WishlistItem | null>(null);
  const [titulo, setTitulo] = useState("");
  const [categoria, setCategoria] = useState<WishlistCategory>("Planes");
  const [notas, setNotas] = useState("");
  const [enlace, setEnlace] = useState("");

  // Confirmación borrado
  const [deletingItem, setDeletingItem] = useState<WishlistItem | null>(null);

  const drawerOpen = addOpen || Boolean(editingItem);

  // Cuando se abre para crear nuevo (+ Idea), resetear formulario
  useEffect(() => {
    if (addOpen && !editingItem) {
      setTitulo("");
      setCategoria(categoryFilter === "Todos" ? "Planes" : categoryFilter);
      setNotas("");
      setEnlace("");
    }
  }, [addOpen, editingItem, categoryFilter]);

  const openEditDrawer = (item: WishlistItem) => {
    const validCat = WISHLIST_CATEGORIES.find((c) => c.id === item.categoria)?.id;
    setEditingItem(item);
    setTitulo(item.titulo || "");
    setCategoria(validCat ?? "Planes");
    setNotas(item.notas || "");
    setEnlace(item.enlace || "");
  };

  const closeDrawer = () => {
    setEditingItem(null);
    onAddOpenChange(false);
  };

  // Mutación optimista: completar / reabrir deseo
  const toggleCompleteMutation = useMutation({
    mutationFn: async ({
      id,
      completado,
      completado_en,
    }: {
      id: number | string;
      completado: boolean;
      completado_en: string | null;
    }) => {
      const { error } = await supabase
        .from("wishlist_items")
        .update({ completado, completado_en })
        .eq("id", id);
      if (error) throw error;
    },
    onMutate: async ({ id, completado, completado_en }) => {
      await queryClient.cancelQueries({ queryKey: ["wishlist_items"] });
      const previous = queryClient.getQueryData<WishlistItem[]>([
        "wishlist_items",
      ]);
      queryClient.setQueryData<WishlistItem[]>(["wishlist_items"], (old = []) =>
        old.map((item) =>
          String(item.id) === String(id)
            ? { ...item, completado, completado_en }
            : item
        )
      );
      return { previous };
    },
    onError: (err, _vars, ctx) => {
      if (ctx?.previous) {
        queryClient.setQueryData(["wishlist_items"], ctx.previous);
      }
      console.error("[WishlistTab] Error actualizando estado de idea:", err);
      toast.error(
        `No se pudo actualizar la idea: ${extractSupabaseErrorMessage(err)}`
      );
    },
    onSuccess: (_data, vars) => {
      if (vars.completado) {
        toast.success("Plan cumplido");
      }
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ["wishlist_items"] });
    },
  });

  // Mutación crear o actualizar ítem
  const saveMutation = useMutation({
    mutationFn: async (payload: {
      id?: number | string;
      titulo: string;
      categoria: WishlistCategory;
      notas: string | null;
      enlace: string | null;
    }) => {
      if (payload.id !== undefined) {
        const updatePayload = {
          titulo: payload.titulo,
          categoria: payload.categoria,
          notas: payload.notas,
          enlace: payload.enlace,
        };
        const { data, error } = await supabase
          .from("wishlist_items")
          .update(updatePayload)
          .eq("id", payload.id)
          .select()
          .maybeSingle();
        if (error) {
          console.error("[WishlistTab] Error en UPDATE wishlist_items:", {
            error,
            payload: updatePayload,
          });
          throw error;
        }
        return { mode: "edit" as const, item: (data as WishlistItem | null) ?? null };
      }

      const insertPayload = {
        titulo: payload.titulo,
        categoria: payload.categoria,
        notas: payload.notas,
        enlace: payload.enlace,
        completado: false,
        creado_por: activeAuthor,
      };
      const { data, error } = await supabase
        .from("wishlist_items")
        .insert([insertPayload])
        .select()
        .maybeSingle();
      if (error) {
        console.error("[WishlistTab] Error en INSERT wishlist_items:", {
          error,
          payload: insertPayload,
        });
        throw error;
      }
      return { mode: "create" as const, item: (data as WishlistItem | null) ?? null };
    },
    onSuccess: ({ mode, item }) => {
      if (item) {
        queryClient.setQueryData<WishlistItem[]>(["wishlist_items"], (old = []) => {
          if (mode === "edit") {
            return old.map((x) => (String(x.id) === String(item.id) ? item : x));
          }
          if (old.some((x) => String(x.id) === String(item.id))) return old;
          return [item, ...old];
        });
      }
      closeDrawer();
      toast.success(
        mode === "edit" ? "Idea actualizada" : "Idea añadida a la wishlist"
      );
    },
    onError: (err) => {
      console.error("[WishlistTab] Error guardando idea:", err);
      toast.error(
        `No se pudo guardar la idea: ${extractSupabaseErrorMessage(err)}`
      );
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ["wishlist_items"] });
    },
  });

  // Mutación borrar ítem (optimista)
  const deleteMutation = useMutation({
    mutationFn: async (id: number | string) => {
      const { error } = await supabase
        .from("wishlist_items")
        .delete()
        .eq("id", id);
      if (error) throw error;
    },
    onMutate: async (id) => {
      await queryClient.cancelQueries({ queryKey: ["wishlist_items"] });
      const previous = queryClient.getQueryData<WishlistItem[]>([
        "wishlist_items",
      ]);
      queryClient.setQueryData<WishlistItem[]>(["wishlist_items"], (old = []) =>
        old.filter((x) => String(x.id) !== String(id))
      );
      return { previous };
    },
    onError: (err, _id, ctx) => {
      if (ctx?.previous) {
        queryClient.setQueryData(["wishlist_items"], ctx.previous);
      }
      console.error("[WishlistTab] Error eliminando idea:", err);
      toast.error(
        `No se pudo eliminar la idea: ${extractSupabaseErrorMessage(err)}`
      );
    },
    onSuccess: () => {
      setDeletingItem(null);
      toast.success("Idea eliminada");
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ["wishlist_items"] });
    },
  });

  const filteredItems = useMemo(() => {
    if (categoryFilter === "Todos") return items;
    return items.filter((i) => i.categoria === categoryFilter);
  }, [items, categoryFilter]);

  const pendingItems = useMemo(
    () => filteredItems.filter((i) => !i.completado),
    [filteredItems]
  );

  const completedItems = useMemo(
    () => filteredItems.filter((i) => i.completado),
    [filteredItems]
  );

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const cleanTitle = titulo.trim();
    if (!cleanTitle) {
      toast.error("Escribe un título para la idea");
      return;
    }

    const rawLink = enlace.trim();
    let safeLink: string | null = null;
    if (rawLink) {
      const normalizedLink = /^[a-z]+:\/\//i.test(rawLink)
        ? rawLink
        : `https://${rawLink}`;
      safeLink = sanitizeHttpUrl(normalizedLink);
      if (!safeLink) {
        toast.error("Introduce un enlace válido (ej. https://...)");
        return;
      }
    }

    saveMutation.mutate({
      id: editingItem?.id,
      titulo: cleanTitle,
      categoria,
      notas: notas.trim() || null,
      enlace: safeLink,
    });
  };

  return (
    <div className="flex flex-col gap-4">
      {/* Chips horizontales de filtro por categoría */}
      <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 pb-1">
        <button
          type="button"
          onClick={() => setCategoryFilter("Todos")}
          className={`inline-flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-full border px-3.5 text-[13px] font-semibold transition active:scale-[0.96] ${
            categoryFilter === "Todos"
              ? "border-[var(--hig-accent)] bg-[var(--hig-accent)] text-white"
              : "border-[var(--hig-border)] bg-[var(--hig-surface)] text-[var(--hig-label)]"
          }`}
        >
          <Sparkles className="h-3.5 w-3.5" />
          <span>Todos</span>
        </button>

        {WISHLIST_CATEGORIES.map(({ id, Icon }) => {
          const active = categoryFilter === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => setCategoryFilter(id)}
              className={`inline-flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-full border px-3.5 text-[13px] font-semibold transition active:scale-[0.96] ${
                active
                  ? "border-[var(--hig-accent)] bg-[var(--hig-accent)] text-white"
                  : "border-[var(--hig-border)] bg-[var(--hig-surface)] text-[var(--hig-label)]"
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              <span>{id}</span>
            </button>
          );
        })}
      </div>

      {/* Lista de pendientes */}
      {isLoading ? (
        <div className="hig-card flex flex-col gap-3 p-4">
          <div className="h-14 w-full animate-pulse rounded-xl bg-[var(--hig-fill-subtle)]" />
          <div className="h-14 w-full animate-pulse rounded-xl bg-[var(--hig-fill-subtle)]" />
        </div>
      ) : pendingItems.length === 0 ? (
        <section className="hig-card flex flex-col items-center gap-2.5 px-5 py-9 text-center">
          <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--hig-accent-soft)] text-[var(--hig-accent)]">
            <Sparkles className="h-6 w-6" />
          </span>
          <h3 className="text-[17px] font-bold text-[var(--hig-label)]">
            {categoryFilter === "Todos"
              ? "Sin ideas pendientes"
              : `Sin ideas en ${categoryFilter}`}
          </h3>
          <p className="max-w-[260px] text-[14px] text-[var(--hig-label-secondary)]">
            Apunta restaurantes, series, viajes o planes para hacer juntos.
          </p>
          <button
            type="button"
            onClick={() => onAddOpenChange(true)}
            className="mt-1 inline-flex min-h-[42px] items-center gap-1.5 rounded-full bg-[var(--hig-accent)] px-4 text-[14px] font-semibold text-white active:scale-[0.97]"
          >
            <Plus className="h-4 w-4 stroke-[2.4]" />
            <span>Añadir idea</span>
          </button>
        </section>
      ) : (
        <div className="hig-card divide-y divide-[var(--hig-separator)] overflow-hidden">
          {pendingItems.map((item) => {
            const cat = getWishlistCategoryConfig(item.categoria);
            const CatIcon = cat.Icon;
            const validLink = sanitizeHttpUrl(item.enlace);

            return (
              <div
                key={item.id}
                className="flex items-start gap-2.5 py-3 pr-2 pl-3"
              >
                {/* Check optimista */}
                <button
                  type="button"
                  onClick={() =>
                    toggleCompleteMutation.mutate({
                      id: item.id,
                      completado: true,
                      completado_en: new Date().toISOString(),
                    })
                  }
                  aria-label={`Marcar "${item.titulo}" como cumplido`}
                  className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full active:scale-90"
                >
                  <span className="flex h-[22px] w-[22px] items-center justify-center rounded-full border-2 border-[var(--hig-label-tertiary)]" />
                </button>

                {/* Cuerpo clicable para editar */}
                <button
                  type="button"
                  onClick={() => openEditDrawer(item)}
                  className="min-w-0 flex-1 py-0.5 text-left active:opacity-70"
                >
                  <p className="text-[15px] leading-snug font-semibold text-[var(--hig-label)]">
                    {item.titulo}
                  </p>
                  {item.notas && (
                    <p className="mt-0.5 line-clamp-2 text-[13px] leading-snug text-[var(--hig-label-secondary)]">
                      {item.notas}
                    </p>
                  )}
                  <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ${cat.tintClass}`}
                    >
                      <CatIcon className="h-3 w-3" />
                      {item.categoria}
                    </span>
                    {item.creado_por && (
                      <span className="text-[11px] text-[var(--hig-label-tertiary)]">
                        · {item.creado_por}
                      </span>
                    )}
                  </div>
                </button>

                {/* Acciones derechas: enlace + eliminar */}
                <div className="flex shrink-0 items-center gap-0.5">
                  {validLink && (
                    <a
                      href={validLink}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={`Abrir enlace de ${item.titulo}`}
                      className="flex h-10 w-9 items-center justify-center rounded-xl text-[var(--hig-accent)] transition active:bg-[var(--hig-accent-soft)]"
                    >
                      <ExternalLink className="h-[17px] w-[17px]" />
                    </a>
                  )}
                  <button
                    type="button"
                    onClick={() => setDeletingItem(item)}
                    aria-label={`Eliminar ${item.titulo}`}
                    className="flex h-10 w-9 items-center justify-center rounded-xl text-[var(--hig-label-tertiary)] active:text-[var(--hig-red)]"
                  >
                    <Trash2 className="h-[17px] w-[17px]" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Sección colapsable Cumplidos */}
      {completedItems.length > 0 && (
        <section className="hig-card overflow-hidden">
          <button
            type="button"
            onClick={() => setCompletedExpanded((v) => !v)}
            className="flex min-h-[48px] w-full items-center justify-between px-3.5 py-2 text-left"
            aria-expanded={completedExpanded}
          >
            <span className="flex items-center gap-2 text-[14px] font-semibold text-[var(--hig-label-secondary)]">
              <ChevronDown
                className={`h-4 w-4 transition-transform ${
                  completedExpanded ? "rotate-0" : "-rotate-90"
                }`}
              />
              <span>Cumplidos</span>
              <span className="tabular-nums rounded-full bg-[var(--hig-fill)] px-2 py-0.5 text-[12px]">
                {completedItems.length}
              </span>
            </span>
          </button>

          {completedExpanded && (
            <div className="divide-y divide-[var(--hig-separator)] border-t border-[var(--hig-separator)]">
              {completedItems.map((item) => {
                const validLink = sanitizeHttpUrl(item.enlace);
                return (
                  <div
                    key={item.id}
                    className="flex items-center gap-2 py-2.5 pr-2 pl-3"
                  >
                    <button
                      type="button"
                      onClick={() =>
                        toggleCompleteMutation.mutate({
                          id: item.id,
                          completado: false,
                          completado_en: null,
                        })
                      }
                      aria-label={`Desmarcar "${item.titulo}"`}
                      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full active:scale-90"
                    >
                      <span className="flex h-[22px] w-[22px] items-center justify-center rounded-full bg-[var(--hig-green)] text-white">
                        <Check className="h-3.5 w-3.5 stroke-[2.75]" />
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => openEditDrawer(item)}
                      className="min-w-0 flex-1 text-left active:opacity-70"
                    >
                      <p className="truncate text-[14px] text-[var(--hig-label-secondary)] line-through">
                        {item.titulo}
                      </p>
                      <p className="text-[11px] text-[var(--hig-label-tertiary)]">
                        {item.categoria}
                      </p>
                    </button>

                    <div className="flex shrink-0 items-center gap-0.5">
                      {validLink && (
                        <a
                          href={validLink}
                          target="_blank"
                          rel="noopener noreferrer"
                          aria-label={`Abrir enlace de ${item.titulo}`}
                          className="flex h-10 w-9 items-center justify-center rounded-xl text-[var(--hig-accent)]"
                        >
                          <ExternalLink className="h-[16px] w-[16px]" />
                        </a>
                      )}
                      <button
                        type="button"
                        onClick={() => setDeletingItem(item)}
                        aria-label={`Eliminar ${item.titulo}`}
                        className="flex h-10 w-9 items-center justify-center rounded-xl text-[var(--hig-label-tertiary)] active:text-[var(--hig-red)]"
                      >
                        <Trash2 className="h-[17px] w-[17px]" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* Drawer Crear / Editar Idea */}
      <HigDrawer
        open={drawerOpen}
        onOpenChange={(open) => {
          if (!open) closeDrawer();
        }}
        title={editingItem ? "Editar idea" : "Nueva idea"}
        description="Añade o edita una idea en vuestra wishlist compartida"
        footer={
          <button
            type="submit"
            form="wishlist-form"
            disabled={saveMutation.isPending}
            className="min-h-[50px] w-full rounded-[14px] bg-[var(--hig-accent)] px-4 text-[16px] font-semibold text-white transition active:scale-[0.985] disabled:opacity-60"
          >
            {saveMutation.isPending
              ? "Guardando..."
              : editingItem
              ? "Guardar cambios"
              : "Añadir a la wishlist"}
          </button>
        }
      >
        <form
          id="wishlist-form"
          onSubmit={handleSubmit}
          noValidate
          className="flex w-full max-w-full min-w-0 flex-col gap-4"
        >
          <div className="flex min-w-0 flex-col gap-1.5">
            <label
              htmlFor="wish-titulo"
              className="text-[13px] font-semibold text-[var(--hig-label-secondary)]"
            >
              Título
            </label>
            <input
              id="wish-titulo"
              type="text"
              value={titulo}
              onChange={(e) => setTitulo(e.target.value)}
              placeholder="Ej. Viaje a Japón, Ramen en el centro..."
              autoComplete="off"
              className="min-h-[48px] w-full min-w-0 rounded-[12px] border border-[var(--hig-border)] bg-[var(--hig-fill-subtle)] px-3.5 text-base text-[var(--hig-label)] placeholder:text-[var(--hig-label-tertiary)] outline-none focus:outline-none"
            />
          </div>

          <div className="flex min-w-0 flex-col gap-2">
            <span className="text-[13px] font-semibold text-[var(--hig-label-secondary)]">
              Categoría
            </span>
            <div className="grid grid-cols-2 gap-2">
              {WISHLIST_CATEGORIES.map(({ id, Icon }) => {
                const selected = categoria === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setCategoria(id)}
                    className={`flex min-h-[44px] min-w-0 items-center gap-2 rounded-[12px] border px-3 text-left text-[13px] font-semibold transition active:scale-[0.98] ${
                      selected
                        ? "border-[var(--hig-accent)] bg-[var(--hig-accent-soft)] text-[var(--hig-accent)]"
                        : "border-[var(--hig-border)] bg-[var(--hig-fill-subtle)] text-[var(--hig-label)]"
                    }`}
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    <span className="truncate">{id}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex min-w-0 flex-col gap-1.5">
            <label
              htmlFor="wish-notas"
              className="text-[13px] font-semibold text-[var(--hig-label-secondary)]"
            >
              Notas (opcional)
            </label>
            <textarea
              id="wish-notas"
              rows={2}
              value={notas}
              onChange={(e) => setNotas(e.target.value)}
              placeholder="Detalles, presupuesto, recomendación..."
              className="w-full min-w-0 resize-none rounded-[12px] border border-[var(--hig-border)] bg-[var(--hig-fill-subtle)] p-3.5 text-base text-[var(--hig-label)] placeholder:text-[var(--hig-label-tertiary)] outline-none focus:outline-none"
            />
          </div>

          <div className="flex min-w-0 flex-col gap-1.5">
            <label
              htmlFor="wish-enlace"
              className="text-[13px] font-semibold text-[var(--hig-label-secondary)]"
            >
              Enlace (opcional)
            </label>
            <input
              id="wish-enlace"
              type="text"
              inputMode="url"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              value={enlace}
              onChange={(e) => setEnlace(e.target.value)}
              placeholder="https://..."
              autoComplete="off"
              className="min-h-[48px] w-full min-w-0 rounded-[12px] border border-[var(--hig-border)] bg-[var(--hig-fill-subtle)] px-3.5 text-base text-[var(--hig-label)] placeholder:text-[var(--hig-label-tertiary)] outline-none focus:outline-none"
            />
          </div>
        </form>
      </HigDrawer>

      {/* Confirmación de borrado */}
      <ConfirmDrawer
        open={Boolean(deletingItem)}
        onOpenChange={(open) => {
          if (!open) setDeletingItem(null);
        }}
        title="Eliminar idea"
        description={`¿Seguro que quieres eliminar "${deletingItem?.titulo ?? ""}" de la wishlist?`}
        confirmLabel="Eliminar idea"
        loading={deleteMutation.isPending}
        onConfirm={() => {
          if (deletingItem) deleteMutation.mutate(deletingItem.id);
        }}
      />
    </div>
  );
}

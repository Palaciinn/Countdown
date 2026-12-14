import { useMemo, useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Check,
  ChevronDown,
  Plus,
  ShoppingBag,
  Star,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "../../context/AuthContext";
import { supabase } from "../../lib/supabase";
import { HigDrawer } from "../HigDrawer";
import { ConfirmDrawer } from "../ConfirmDrawer";
import {
  COMPRA_CATEGORIES,
  inferCompraCategory,
  loadHiddenFrecuentes,
  saveHiddenFrecuentes,
  type CompraCategoryId,
  type CompraItem,
} from "./hogarTypes";

interface CompraTabProps {
  addOpen: boolean;
  onAddOpenChange: (open: boolean) => void;
}

async function fetchCompraItems(): Promise<CompraItem[]> {
  const { data, error } = await supabase
    .from("compra_items")
    .select("*")
    .order("created_at", { ascending: true });
  if (error) throw error;
  return (data as CompraItem[]) ?? [];
}

export function CompraTab({ addOpen, onAddOpenChange }: CompraTabProps) {
  const queryClient = useQueryClient();
  const { playerDbName } = useAuth();
  const activeAuthor = playerDbName ?? "Angel";

  const { data: items = [], isLoading } = useQuery({
    queryKey: ["compra_items"],
    queryFn: fetchCompraItems,
  });

  const [boughtExpanded, setBoughtExpanded] = useState(false);
  const [hiddenFrecuentes, setHiddenFrecuentes] = useState<Set<string>>(() =>
    loadHiddenFrecuentes()
  );

  // Estado formulario "Añadir producto"
  const [nombre, setNombre] = useState("");
  const [categoria, setCategoria] = useState<CompraCategoryId>("Otros");
  const [manualCategory, setManualCategory] = useState(false);
  const [esFrecuente, setEsFrecuente] = useState(false);

  // Confirmación de borrado
  const [deletingItem, setDeletingItem] = useState<CompraItem | null>(null);

  const unhideFrecuente = (id: number | string) => {
    const key = String(id);
    setHiddenFrecuentes((prev) => {
      if (!prev.has(key)) return prev;
      const next = new Set(prev);
      next.delete(key);
      saveHiddenFrecuentes(next);
      return next;
    });
  };

  // Mutación optimista: marcar/desmarcar comprado o reactivar frecuente en 1 toque
  const toggleBoughtMutation = useMutation({
    mutationFn: async ({
      id,
      comprado,
    }: {
      id: number | string;
      comprado: boolean;
      label?: string;
    }) => {
      const { error } = await supabase
        .from("compra_items")
        .update({ comprado })
        .eq("id", id);
      if (error) throw error;
    },
    onMutate: async ({ id, comprado }) => {
      await queryClient.cancelQueries({ queryKey: ["compra_items"] });
      const previous = queryClient.getQueryData<CompraItem[]>(["compra_items"]);

      if (!comprado) {
        unhideFrecuente(id);
      }

      queryClient.setQueryData<CompraItem[]>(["compra_items"], (old = []) =>
        old.map((item) =>
          String(item.id) === String(id) ? { ...item, comprado } : item
        )
      );

      return { previous };
    },
    onError: (_err, _vars, ctx) => {
      if (ctx?.previous) {
        queryClient.setQueryData(["compra_items"], ctx.previous);
      }
      toast.error("No se pudo actualizar el producto");
    },
    onSuccess: (_data, vars) => {
      if (vars.label) {
        toast.success(vars.label);
      }
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ["compra_items"] });
    },
  });

  // Mutación añadir producto
  const addItemMutation = useMutation({
    mutationFn: async (payload: {
      nombre: string;
      categoria: CompraCategoryId;
      es_frecuente: boolean;
    }) => {
      const { data, error } = await supabase
        .from("compra_items")
        .insert([
          {
            nombre: payload.nombre,
            categoria: payload.categoria,
            comprado: false,
            es_frecuente: payload.es_frecuente,
            anadido_por: activeAuthor,
          },
        ])
        .select()
        .single();
      if (error) throw error;
      return data as CompraItem;
    },
    onSuccess: (created) => {
      queryClient.setQueryData<CompraItem[]>(["compra_items"], (old = []) => {
        if (old.some((i) => String(i.id) === String(created.id))) return old;
        return [...old, created];
      });
      setNombre("");
      setCategoria("Otros");
      setManualCategory(false);
      setEsFrecuente(false);
      onAddOpenChange(false);
      toast.success(`"${created.nombre}" añadido`);
    },
    onError: () => {
      toast.error("No se pudo añadir el producto");
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ["compra_items"] });
    },
  });

  // Mutación eliminar producto
  const deleteItemMutation = useMutation({
    mutationFn: async (id: number | string) => {
      const { error } = await supabase.from("compra_items").delete().eq("id", id);
      if (error) throw error;
    },
    onMutate: async (id) => {
      await queryClient.cancelQueries({ queryKey: ["compra_items"] });
      const previous = queryClient.getQueryData<CompraItem[]>(["compra_items"]);
      queryClient.setQueryData<CompraItem[]>(["compra_items"], (old = []) =>
        old.filter((item) => String(item.id) !== String(id))
      );
      return { previous };
    },
    onError: (_err, _id, ctx) => {
      if (ctx?.previous) {
        queryClient.setQueryData(["compra_items"], ctx.previous);
      }
      toast.error("No se pudo eliminar el producto");
    },
    onSuccess: () => {
      setDeletingItem(null);
      toast.success("Producto eliminado");
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ["compra_items"] });
    },
  });

  // Mutación limpiar comprados (borra no frecuentes y oculta frecuentes en lista)
  const cleanBoughtMutation = useMutation({
    mutationFn: async () => {
      const bought = items.filter((i) => i.comprado);
      const nonFreqIds = bought.filter((i) => !i.es_frecuente).map((i) => i.id);
      const freqIds = bought.filter((i) => i.es_frecuente).map((i) => String(i.id));

      if (freqIds.length > 0) {
        const nextHidden = new Set(hiddenFrecuentes);
        freqIds.forEach((id) => nextHidden.add(id));
        saveHiddenFrecuentes(nextHidden);
        setHiddenFrecuentes(nextHidden);
      }

      if (nonFreqIds.length > 0) {
        const { error } = await supabase
          .from("compra_items")
          .delete()
          .in("id", nonFreqIds);
        if (error) throw error;
      }

      return { removed: nonFreqIds.length, hidden: freqIds.length };
    },
    onSuccess: () => {
      setBoughtExpanded(false);
      toast.success("Comprados limpiados");
    },
    onError: () => {
      toast.error("No se pudieron limpiar los comprados");
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ["compra_items"] });
    },
  });

  // Derivados memorizados
  const frecuentes = useMemo(
    () =>
      items
        .filter((i) => i.es_frecuente)
        .sort((a, b) => a.nombre.localeCompare(b.nombre, "es")),
    [items]
  );

  const pendingItems = useMemo(
    () => items.filter((i) => !i.comprado),
    [items]
  );

  const groupedPending = useMemo(() => {
    const map = new Map<string, CompraItem[]>();
    for (const cat of COMPRA_CATEGORIES) {
      map.set(cat.id, []);
    }
    for (const item of pendingItems) {
      const key = map.has(item.categoria) ? item.categoria : "Otros";
      map.get(key)!.push(item);
    }
    return COMPRA_CATEGORIES.map((cat) => ({
      ...cat,
      items: (map.get(cat.id) ?? []).sort((a, b) =>
        a.nombre.localeCompare(b.nombre, "es")
      ),
    })).filter((g) => g.items.length > 0);
  }, [pendingItems]);

  const visibleBought = useMemo(
    () =>
      items
        .filter(
          (i) =>
            i.comprado &&
            !(i.es_frecuente && hiddenFrecuentes.has(String(i.id)))
        )
        .sort((a, b) => a.nombre.localeCompare(b.nombre, "es")),
    [items, hiddenFrecuentes]
  );

  const handleNameChange = (value: string) => {
    setNombre(value);
    if (!manualCategory) {
      setCategoria(inferCompraCategory(value));
    }
  };

  const handleSubmitAdd = (e: FormEvent) => {
    e.preventDefault();
    const clean = nombre.trim();
    if (!clean) {
      toast.error("Escribe el nombre del producto");
      return;
    }

    // Si ya existe en comprados, lo reactivamos en vez de duplicarlo
    const existing = items.find(
      (i) => i.nombre.trim().toLowerCase() === clean.toLowerCase()
    );
    if (existing) {
      if (existing.comprado) {
        toggleBoughtMutation.mutate({
          id: existing.id,
          comprado: false,
          label: `"${existing.nombre}" vuelto a la lista`,
        });
      } else {
        toast.info(`"${existing.nombre}" ya está en la lista`);
      }
      setNombre("");
      setManualCategory(false);
      onAddOpenChange(false);
      return;
    }

    addItemMutation.mutate({
      nombre: clean,
      categoria,
      es_frecuente: esFrecuente,
    });
  };

  const handleFrecuenteTap = (item: CompraItem) => {
    if (!item.comprado) {
      toast.info(`"${item.nombre}" ya está pendiente`);
      return;
    }
    toggleBoughtMutation.mutate({
      id: item.id,
      comprado: false,
      label: `"${item.nombre}" añadido a la lista`,
    });
  };

  return (
    <div className="flex flex-col gap-4">
      {/* Barra horizontal de Frecuentes */}
      {frecuentes.length > 0 && (
        <section className="flex flex-col gap-2">
          <div className="flex items-center justify-between px-1">
            <h2 className="text-[12px] font-semibold tracking-wider text-[var(--hig-label-secondary)] uppercase">
              Frecuentes
            </h2>
            <span className="text-[12px] text-[var(--hig-label-tertiary)]">
              1 toque para añadir
            </span>
          </div>

          <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 pb-1">
            {frecuentes.map((item) => {
              const isPending = !item.comprado;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleFrecuenteTap(item)}
                  className={`inline-flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-full border px-3.5 text-[13px] font-semibold transition active:scale-[0.96] ${
                    isPending
                      ? "border-[var(--hig-accent)]/30 bg-[var(--hig-accent-soft)] text-[var(--hig-accent)]"
                      : "border-[var(--hig-border)] bg-[var(--hig-surface)] text-[var(--hig-label)] shadow-[0_1px_2px_rgba(0,0,0,0.04)]"
                  }`}
                >
                  {isPending ? (
                    <Check className="h-3.5 w-3.5 stroke-[2.5]" />
                  ) : (
                    <Plus className="h-3.5 w-3.5 text-[var(--hig-accent)] stroke-[2.4]" />
                  )}
                  <span>{item.nombre}</span>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* Lista principal agrupada por categorías */}
      {isLoading ? (
        <div className="hig-card flex flex-col gap-3 p-4">
          <div className="h-5 w-36 animate-pulse rounded-md bg-[var(--hig-fill)]" />
          <div className="h-11 w-full animate-pulse rounded-xl bg-[var(--hig-fill-subtle)]" />
          <div className="h-11 w-full animate-pulse rounded-xl bg-[var(--hig-fill-subtle)]" />
        </div>
      ) : groupedPending.length === 0 ? (
        <section className="hig-card flex flex-col items-center gap-2.5 px-5 py-9 text-center">
          <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--hig-accent-soft)] text-[var(--hig-accent)]">
            <ShoppingBag className="h-6 w-6" />
          </span>
          <h3 className="text-[17px] font-bold text-[var(--hig-label)]">
            Lista de la compra vacía
          </h3>
          <p className="max-w-[260px] text-[14px] text-[var(--hig-label-secondary)]">
            {frecuentes.length > 0
              ? "Toca un frecuente arriba o añade un producto nuevo."
              : "Añade lo que necesitéis y se sincronizará al instante entre los dos."}
          </p>
          <button
            type="button"
            onClick={() => onAddOpenChange(true)}
            className="mt-1 inline-flex min-h-[42px] items-center gap-1.5 rounded-full bg-[var(--hig-accent)] px-4 text-[14px] font-semibold text-white active:scale-[0.97]"
          >
            <Plus className="h-4 w-4 stroke-[2.4]" />
            <span>Añadir producto</span>
          </button>
        </section>
      ) : (
        <div className="flex flex-col gap-3.5">
          {groupedPending.map((group) => (
            <section key={group.id} className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between px-1">
                <h3 className="flex items-center gap-1.5 text-[12px] font-semibold tracking-wider text-[var(--hig-label-secondary)] uppercase">
                  <span>{group.emoji}</span>
                  <span>{group.id}</span>
                </h3>
                <span className="tabular-nums text-[12px] font-medium text-[var(--hig-label-tertiary)]">
                  {group.items.length}
                </span>
              </div>

              <div className="hig-card divide-y divide-[var(--hig-separator)] overflow-hidden">
                {group.items.map((item) => (
                  <div
                    key={item.id}
                    className="flex min-h-[52px] items-center gap-2 pr-2 pl-3"
                  >
                    <button
                      type="button"
                      onClick={() =>
                        toggleBoughtMutation.mutate({
                          id: item.id,
                          comprado: true,
                        })
                      }
                      className="flex min-h-[48px] min-w-0 flex-1 items-center gap-3 py-2 text-left active:opacity-65"
                      aria-label={`Marcar ${item.nombre} como comprado`}
                    >
                      <span className="flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded-full border-2 border-[var(--hig-label-tertiary)] transition" />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span className="truncate text-[16px] font-medium text-[var(--hig-label)]">
                            {item.nombre}
                          </span>
                          {item.es_frecuente && (
                            <Star
                              className="h-3.5 w-3.5 shrink-0 fill-[var(--hig-orange)] text-[var(--hig-orange)]"
                              aria-label="Producto frecuente"
                            />
                          )}
                        </div>
                        {item.anadido_por && (
                          <p className="text-[12px] text-[var(--hig-label-secondary)]">
                            Añadido por {item.anadido_por}
                          </p>
                        )}
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => setDeletingItem(item)}
                      aria-label={`Eliminar ${item.nombre}`}
                      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-[var(--hig-label-tertiary)] transition hover:bg-[var(--hig-red)]/10 hover:text-[var(--hig-red)] active:scale-95 active:text-[var(--hig-red)]"
                    >
                      <Trash2 className="h-[18px] w-[18px]" />
                    </button>
                  </div>
                ))}
              </div>
            </section>
          ))}
        </div>
      )}

      {/* Sección colapsable Comprados */}
      {visibleBought.length > 0 && (
        <section className="hig-card overflow-hidden">
          <div className="flex min-h-[48px] items-center justify-between gap-2 px-3.5 py-2">
            <button
              type="button"
              onClick={() => setBoughtExpanded((v) => !v)}
              className="flex min-h-[38px] flex-1 items-center gap-2 text-left"
              aria-expanded={boughtExpanded}
            >
              <ChevronDown
                className={`h-4 w-4 text-[var(--hig-label-secondary)] transition-transform ${
                  boughtExpanded ? "rotate-0" : "-rotate-90"
                }`}
              />
              <span className="text-[14px] font-semibold text-[var(--hig-label-secondary)]">
                Comprados
              </span>
              <span className="tabular-nums rounded-full bg-[var(--hig-fill)] px-2 py-0.5 text-[12px] font-semibold text-[var(--hig-label-secondary)]">
                {visibleBought.length}
              </span>
            </button>

            <button
              type="button"
              disabled={cleanBoughtMutation.isPending}
              onClick={() => cleanBoughtMutation.mutate()}
              className="min-h-[36px] rounded-full bg-[var(--hig-fill)] px-3 text-[13px] font-semibold text-[var(--hig-accent)] transition active:scale-95 disabled:opacity-50"
            >
              Limpiar comprados
            </button>
          </div>

          {boughtExpanded && (
            <div className="divide-y divide-[var(--hig-separator)] border-t border-[var(--hig-separator)]">
              {visibleBought.map((item) => (
                <div
                  key={item.id}
                  className="flex min-h-[48px] items-center gap-2 pr-2 pl-3"
                >
                  <button
                    type="button"
                    onClick={() =>
                      toggleBoughtMutation.mutate({
                        id: item.id,
                        comprado: false,
                      })
                    }
                    className="flex min-h-[44px] min-w-0 flex-1 items-center gap-3 py-1.5 text-left active:opacity-65"
                    aria-label={`Desmarcar ${item.nombre}`}
                  >
                    <span className="flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded-full bg-[var(--hig-green)] text-white">
                      <Check className="h-3.5 w-3.5 stroke-[2.75]" />
                    </span>
                    <span className="truncate text-[15px] text-[var(--hig-label-secondary)] line-through">
                      {item.nombre}
                    </span>
                    {item.es_frecuente && (
                      <Star className="h-3.5 w-3.5 shrink-0 fill-[var(--hig-orange)]/70 text-[var(--hig-orange)]/70" />
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => setDeletingItem(item)}
                    aria-label={`Eliminar ${item.nombre}`}
                    className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-[var(--hig-label-tertiary)] active:text-[var(--hig-red)]"
                  >
                    <Trash2 className="h-[17px] w-[17px]" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Drawer: Añadir producto */}
      <HigDrawer
        open={addOpen}
        onOpenChange={onAddOpenChange}
        title="Añadir producto"
        description="Añade un producto a la lista compartida de la compra"
        footer={
          <button
            type="submit"
            form="compra-add-form"
            disabled={addItemMutation.isPending}
            className="min-h-[50px] w-full rounded-[14px] bg-[var(--hig-accent)] px-4 text-[16px] font-semibold text-white transition active:scale-[0.985] disabled:opacity-60"
          >
            {addItemMutation.isPending ? "Añadiendo..." : "Añadir a la lista"}
          </button>
        }
      >
        <form
          id="compra-add-form"
          onSubmit={handleSubmitAdd}
          className="flex flex-col gap-4"
        >
          <div className="flex flex-col gap-1.5">
            <label
              htmlFor="compra-nombre"
              className="text-[13px] font-semibold text-[var(--hig-label-secondary)]"
            >
              Producto
            </label>
            <input
              id="compra-nombre"
              type="text"
              value={nombre}
              onChange={(e) => handleNameChange(e.target.value)}
              placeholder="Ej. Leche semidesnatada, Aguacates..."
              autoComplete="off"
              enterKeyHint="done"
              className="min-h-[48px] w-full rounded-[12px] border border-[var(--hig-border)] bg-[var(--hig-fill-subtle)] px-3.5 text-[16px] text-[var(--hig-label)] placeholder:text-[var(--hig-label-tertiary)]"
            />
          </div>

          <div className="flex flex-col gap-2">
            <span className="text-[13px] font-semibold text-[var(--hig-label-secondary)]">
              Categoría
            </span>
            <div className="grid grid-cols-2 gap-2">
              {COMPRA_CATEGORIES.map((cat) => {
                const selected = categoria === cat.id;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => {
                      setCategoria(cat.id);
                      setManualCategory(true);
                    }}
                    className={`flex min-h-[44px] items-center gap-2 rounded-[12px] border px-3 text-left text-[13px] font-semibold transition active:scale-[0.98] ${
                      selected
                        ? "border-[var(--hig-accent)] bg-[var(--hig-accent-soft)] text-[var(--hig-accent)]"
                        : "border-[var(--hig-border)] bg-[var(--hig-fill-subtle)] text-[var(--hig-label)]"
                    }`}
                  >
                    <span className="text-[16px]">{cat.emoji}</span>
                    <span className="truncate">{cat.id}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Toggle Guardar como frecuente */}
          <label className="flex min-h-[54px] cursor-pointer items-center justify-between gap-3 rounded-[14px] border border-[var(--hig-border)] bg-[var(--hig-fill-subtle)] px-3.5 py-2.5">
            <div className="min-w-0">
              <p className="text-[15px] font-semibold text-[var(--hig-label)]">
                Guardar como frecuente
              </p>
              <p className="text-[12px] text-[var(--hig-label-secondary)]">
                Quedará arriba para reponerlo en 1 toque
              </p>
            </div>
            <input
              type="checkbox"
              checked={esFrecuente}
              onChange={(e) => setEsFrecuente(e.target.checked)}
              className="sr-only"
            />
            <span
              aria-hidden="true"
              className={`relative inline-flex h-[31px] w-[51px] shrink-0 items-center rounded-full transition-colors ${
                esFrecuente ? "bg-[var(--hig-green)]" : "bg-[var(--hig-fill-strong)]"
              }`}
            >
              <span
                className={`inline-block h-[27px] w-[27px] rounded-full bg-white shadow transition-transform ${
                  esFrecuente ? "translate-x-[22px]" : "translate-x-[2px]"
                }`}
              />
            </span>
          </label>
        </form>
      </HigDrawer>

      {/* Confirmación de borrado */}
      <ConfirmDrawer
        open={Boolean(deletingItem)}
        onOpenChange={(open) => {
          if (!open) setDeletingItem(null);
        }}
        title="Eliminar producto"
        description={
          deletingItem?.es_frecuente
            ? `"${deletingItem.nombre}" es frecuente y también desaparecerá de la barra superior.`
            : `¿Seguro que quieres eliminar "${deletingItem?.nombre ?? ""}" de la lista?`
        }
        confirmLabel="Eliminar producto"
        loading={deleteItemMutation.isPending}
        onConfirm={() => {
          if (deletingItem) deleteItemMutation.mutate(deletingItem.id);
        }}
      />
    </div>
  );
}

import { useEffect, useMemo, useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  BookOpen,
  Moon,
  ShoppingCart,
  Sun,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "../../context/AuthContext";
import { supabase } from "../../lib/supabase";
import { getTodayIsoDay } from "../../lib/constants";
import { HigDrawer } from "../HigDrawer";
import {
  inferCompraCategory,
  normalizeIngredientsToText,
  parseIngredientsList,
  persistMenuSlot,
  persistReceta,
  WEEK_DAYS,
  type CompraItem,
  type MenuSlotRow,
  type MenuTipo,
  type RecetaRow,
} from "./hogarTypes";

interface MenuTabProps {
  editTodaySignal: number;
}

async function fetchMenuSemanal(): Promise<MenuSlotRow[]> {
  const { data, error } = await supabase.from("menu_semanal").select("*");
  if (error) throw error;
  return (data as MenuSlotRow[]) ?? [];
}

async function fetchRecetas(): Promise<RecetaRow[]> {
  const { data, error } = await supabase
    .from("recetas")
    .select("*")
    .order("nombre", { ascending: true });
  if (error) throw error;
  return (data as RecetaRow[]) ?? [];
}

export function MenuTab({ editTodaySignal }: MenuTabProps) {
  const queryClient = useQueryClient();
  const { playerDbName } = useAuth();
  const activeAuthor = playerDbName ?? "Angel";
  const todayIso = getTodayIsoDay();

  const { data: menuRows = [], isLoading } = useQuery({
    queryKey: ["menu_semanal"],
    queryFn: fetchMenuSemanal,
  });

  const { data: recetas = [] } = useQuery({
    queryKey: ["recetas"],
    queryFn: fetchRecetas,
  });

  // Mapa rápido `${dia_semana}-${tipo}` -> MenuSlotRow
  const slotsMap = useMemo(() => {
    const map = new Map<string, MenuSlotRow>();
    for (const row of menuRows) {
      map.set(`${row.dia_semana}-${row.tipo}`, row);
    }
    return map;
  }, [menuRows]);

  // Estado del Drawer editor de slot
  const [editingSlot, setEditingSlot] = useState<{
    dia_semana: number;
    tipo: MenuTipo;
  } | null>(null);
  const [plato, setPlato] = useState("");
  const [ingredientesText, setIngredientesText] = useState("");
  const [saveAsReceta, setSaveAsReceta] = useState(false);

  const openSlotEditor = (dia_semana: number, tipo: MenuTipo) => {
    const existing = slotsMap.get(`${dia_semana}-${tipo}`);
    setPlato(existing?.plato?.trim() || "");
    setIngredientesText(normalizeIngredientsToText(existing?.ingredientes));
    setSaveAsReceta(false);
    setEditingSlot({ dia_semana, tipo });
  };

  // Botón contextual "+ Hoy" en HogarPage
  useEffect(() => {
    if (editTodaySignal === 0) return;
    const comidaToday = slotsMap.get(`${todayIso}-comida`)?.plato?.trim();
    const cenaToday = slotsMap.get(`${todayIso}-cena`)?.plato?.trim();
    const targetTipo: MenuTipo = comidaToday && !cenaToday ? "cena" : "comida";
    openSlotEditor(todayIso, targetTipo);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editTodaySignal]);

  // Mutación guardar slot (y opcionalmente receta)
  const saveSlotMutation = useMutation({
    mutationFn: async (params: {
      dia_semana: number;
      tipo: MenuTipo;
      plato: string;
      ingredientesText: string;
      saveAsReceta: boolean;
    }) => {
      await persistMenuSlot({
        dia_semana: params.dia_semana,
        tipo: params.tipo,
        plato: params.plato,
        ingredientesText: params.ingredientesText,
      });

      if (params.saveAsReceta && params.plato) {
        const exists = recetas.some(
          (r) => r.nombre.trim().toLowerCase() === params.plato.toLowerCase()
        );
        if (!exists) {
          await persistReceta(params.plato, params.ingredientesText);
        }
      }
    },
    onSuccess: (_data, vars) => {
      queryClient.invalidateQueries({ queryKey: ["menu_semanal"] });
      queryClient.invalidateQueries({ queryKey: ["menu_hoy"] });
      if (vars.saveAsReceta) {
        queryClient.invalidateQueries({ queryKey: ["recetas"] });
      }
      setEditingSlot(null);
      toast.success("Menú actualizado");
    },
    onError: () => {
      toast.error("No se pudo guardar el plato");
    },
  });

  // Mutación vaciar slot
  const clearSlotMutation = useMutation({
    mutationFn: async (slot: { dia_semana: number; tipo: MenuTipo }) => {
      const { error } = await supabase
        .from("menu_semanal")
        .delete()
        .eq("dia_semana", slot.dia_semana)
        .eq("tipo", slot.tipo);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["menu_semanal"] });
      queryClient.invalidateQueries({ queryKey: ["menu_hoy"] });
      setEditingSlot(null);
      toast.success("Plato eliminado del menú");
    },
    onError: () => {
      toast.error("No se pudo vaciar el plato");
    },
  });

  // Mutación enviar ingredientes a compra_items evitando duplicados pendientes
  const sendIngredientsMutation = useMutation({
    mutationFn: async (rawIngredients: string) => {
      const ingredients = parseIngredientsList(rawIngredients);
      if (ingredients.length === 0) {
        throw new Error("EMPTY_INGREDIENTS");
      }

      const { data: existingRows, error: fetchErr } = await supabase
        .from("compra_items")
        .select("*");
      if (fetchErr) throw fetchErr;

      const existing = (existingRows as CompraItem[]) ?? [];
      const byLower = new Map<string, CompraItem>();
      for (const item of existing) {
        byLower.set(item.nombre.trim().toLowerCase(), item);
      }

      const toReactivateIds: Array<number | string> = [];
      const toInsert: Array<{
        nombre: string;
        categoria: string;
        comprado: boolean;
        es_frecuente: boolean;
        anadido_por: string;
      }> = [];

      for (const ing of ingredients) {
        const match = byLower.get(ing.toLowerCase());
        if (match) {
          if (match.comprado) {
            toReactivateIds.push(match.id);
          }
          continue;
        }
        toInsert.push({
          nombre: ing,
          categoria: inferCompraCategory(ing),
          comprado: false,
          es_frecuente: false,
          anadido_por: activeAuthor,
        });
      }

      if (toReactivateIds.length > 0) {
        const { error: updErr } = await supabase
          .from("compra_items")
          .update({ comprado: false })
          .in("id", toReactivateIds);
        if (updErr) throw updErr;
      }

      if (toInsert.length > 0) {
        const { error: insErr } = await supabase
          .from("compra_items")
          .insert(toInsert);
        if (insErr) throw insErr;
      }

      return toReactivateIds.length + toInsert.length;
    },
    onSuccess: (addedCount) => {
      queryClient.invalidateQueries({ queryKey: ["compra_items"] });
      if (addedCount > 0) {
        toast.success(
          `${addedCount} ${
            addedCount === 1 ? "ingrediente enviado" : "ingredientes enviados"
          } a la compra`
        );
      } else {
        toast.info("Todos los ingredientes ya estaban pendientes en la compra");
      }
    },
    onError: (err) => {
      if (err instanceof Error && err.message === "EMPTY_INGREDIENTS") {
        toast.error("Añade primero algunos ingredientes");
        return;
      }
      toast.error("No se pudieron enviar los ingredientes");
    },
  });

  const handleSubmitSlot = (e: FormEvent) => {
    e.preventDefault();
    if (!editingSlot) return;
    const cleanPlato = plato.trim();
    if (!cleanPlato) {
      toast.error("Escribe el nombre del plato");
      return;
    }
    saveSlotMutation.mutate({
      dia_semana: editingSlot.dia_semana,
      tipo: editingSlot.tipo,
      plato: cleanPlato,
      ingredientesText: ingredientesText.trim(),
      saveAsReceta,
    });
  };

  const editingDayName = editingSlot
    ? WEEK_DAYS.find((d) => d.num === editingSlot.dia_semana)?.name ?? ""
    : "";
  const editingHasSavedDish = Boolean(
    editingSlot &&
      slotsMap.get(`${editingSlot.dia_semana}-${editingSlot.tipo}`)?.plato?.trim()
  );

  return (
    <div className="flex flex-col gap-3">
      {isLoading ? (
        <div className="flex flex-col gap-3">
          {[1, 2, 3].map((k) => (
            <div key={k} className="hig-card flex flex-col gap-2.5 p-4">
              <div className="h-4 w-24 animate-pulse rounded bg-[var(--hig-fill)]" />
              <div className="h-12 w-full animate-pulse rounded-xl bg-[var(--hig-fill-subtle)]" />
              <div className="h-12 w-full animate-pulse rounded-xl bg-[var(--hig-fill-subtle)]" />
            </div>
          ))}
        </div>
      ) : (
        WEEK_DAYS.map((day) => {
          const isToday = day.num === todayIso;
          const comida = slotsMap.get(`${day.num}-comida`);
          const cena = slotsMap.get(`${day.num}-cena`);

          return (
            <section
              key={day.num}
              className={`hig-card overflow-hidden ${
                isToday ? "ring-2 ring-[var(--hig-accent)]/60" : ""
              }`}
            >
              {/* Cabecera del día */}
              <div className="flex items-center justify-between border-b border-[var(--hig-separator)] px-4 py-2.5">
                <h3 className="text-[15px] font-bold text-[var(--hig-label)]">
                  {day.name}
                </h3>
                {isToday && (
                  <span className="rounded-full bg-[var(--hig-accent)] px-2.5 py-0.5 text-[11px] font-bold tracking-wide text-white uppercase">
                    Hoy
                  </span>
                )}
              </div>

              {/* Slots Comida y Cena */}
              <div className="divide-y divide-[var(--hig-separator)]">
                {(
                  [
                    {
                      tipo: "comida" as const,
                      label: "Comida",
                      row: comida,
                      Icon: Sun,
                      iconClass:
                        "bg-[#FF9500]/15 text-[#C93400] dark:text-[#FF9F0A]",
                    },
                    {
                      tipo: "cena" as const,
                      label: "Cena",
                      row: cena,
                      Icon: Moon,
                      iconClass:
                        "bg-[#5856D6]/15 text-[#5856D6] dark:text-[#7D7AFF]",
                    },
                  ] as const
                ).map(({ tipo, label, row, Icon, iconClass }) => {
                  const dish = row?.plato?.trim() || "";
                  const ingPreview = normalizeIngredientsToText(row?.ingredientes);

                  return (
                    <button
                      key={tipo}
                      type="button"
                      onClick={() => openSlotEditor(day.num, tipo)}
                      className="flex min-h-[58px] w-full items-center gap-3 px-4 py-2.5 text-left transition active:bg-[var(--hig-fill-subtle)]"
                    >
                      <span
                        className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-[11px] ${iconClass}`}
                      >
                        <Icon className="h-4 w-4" />
                      </span>

                      <div className="min-w-0 flex-1">
                        <span className="block text-[11px] font-semibold tracking-wider text-[var(--hig-label-secondary)] uppercase">
                          {label}
                        </span>
                        {dish ? (
                          <>
                            <p className="truncate text-[15px] font-semibold text-[var(--hig-label)]">
                              {dish}
                            </p>
                            {ingPreview && (
                              <p className="truncate text-[12px] text-[var(--hig-label-secondary)]">
                                {ingPreview}
                              </p>
                            )}
                          </>
                        ) : (
                          <p className="text-[14px] text-[var(--hig-label-tertiary)]">
                            Añadir {label.toLowerCase()}...
                          </p>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>
          );
        })
      )}

      {/* Drawer: Editar slot de menú */}
      <HigDrawer
        open={Boolean(editingSlot)}
        onOpenChange={(open) => {
          if (!open) setEditingSlot(null);
        }}
        title={
          editingSlot
            ? `${editingDayName} · ${
                editingSlot.tipo === "comida" ? "Comida" : "Cena"
              }`
            : "Editar menú"
        }
        description="Planifica el plato y envía los ingredientes a la lista de la compra"
        footer={
          <button
            type="submit"
            form="menu-slot-form"
            disabled={saveSlotMutation.isPending}
            className="min-h-[50px] w-full rounded-[14px] bg-[var(--hig-accent)] px-4 text-[16px] font-semibold text-white transition active:scale-[0.985] disabled:opacity-60"
          >
            {saveSlotMutation.isPending ? "Guardando..." : "Guardar plato"}
          </button>
        }
      >
        <form
          id="menu-slot-form"
          onSubmit={handleSubmitSlot}
          className="flex flex-col gap-4"
        >
          {/* Chips de recetas guardadas */}
          {recetas.length > 0 && (
            <div className="flex flex-col gap-2">
              <div className="flex items-center gap-1.5 text-[12px] font-semibold tracking-wider text-[var(--hig-label-secondary)] uppercase">
                <BookOpen className="h-3.5 w-3.5" />
                <span>Recetas guardadas</span>
              </div>
              <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 pb-1">
                {recetas.map((receta) => (
                  <button
                    key={receta.id}
                    type="button"
                    onClick={() => {
                      setPlato(receta.nombre || "");
                      setIngredientesText(
                        normalizeIngredientsToText(receta.ingredientes)
                      );
                      setSaveAsReceta(false);
                      toast.success(`Receta "${receta.nombre}" cargada`);
                    }}
                    className="inline-flex min-h-[36px] shrink-0 items-center rounded-full border border-[var(--hig-border)] bg-[var(--hig-fill-subtle)] px-3.5 text-[13px] font-semibold text-[var(--hig-label)] transition active:scale-95 active:border-[var(--hig-accent)] active:bg-[var(--hig-accent-soft)] active:text-[var(--hig-accent)]"
                  >
                    {receta.nombre}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Plato */}
          <div className="flex flex-col gap-1.5">
            <label
              htmlFor="menu-plato"
              className="text-[13px] font-semibold text-[var(--hig-label-secondary)]"
            >
              Plato
            </label>
            <input
              id="menu-plato"
              type="text"
              value={plato}
              onChange={(e) => setPlato(e.target.value)}
              placeholder="Ej. Pasta carbonara, Salmón al horno..."
              autoComplete="off"
              className="min-h-[48px] w-full rounded-[12px] border border-[var(--hig-border)] bg-[var(--hig-fill-subtle)] px-3.5 text-[16px] text-[var(--hig-label)] placeholder:text-[var(--hig-label-tertiary)]"
            />
          </div>

          {/* Ingredientes */}
          <div className="flex flex-col gap-1.5">
            <label
              htmlFor="menu-ingredientes"
              className="text-[13px] font-semibold text-[var(--hig-label-secondary)]"
            >
              Ingredientes (separados por comas)
            </label>
            <textarea
              id="menu-ingredientes"
              rows={3}
              value={ingredientesText}
              onChange={(e) => setIngredientesText(e.target.value)}
              placeholder="Ej. Espaguetis, huevos, queso parmesano, panceta"
              className="w-full resize-none rounded-[12px] border border-[var(--hig-border)] bg-[var(--hig-fill-subtle)] p-3.5 text-[15px] leading-snug text-[var(--hig-label)] placeholder:text-[var(--hig-label-tertiary)]"
            />
          </div>

          {/* Botón Enviar ingredientes a la compra */}
          <button
            type="button"
            disabled={
              sendIngredientsMutation.isPending || !ingredientesText.trim()
            }
            onClick={() => sendIngredientsMutation.mutate(ingredientesText)}
            className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-[12px] bg-[var(--hig-accent-soft)] px-4 text-[14px] font-semibold text-[var(--hig-accent)] transition active:scale-[0.985] disabled:opacity-45"
          >
            <ShoppingCart className="h-4 w-4" />
            <span>
              {sendIngredientsMutation.isPending
                ? "Enviando..."
                : "Enviar ingredientes a la compra"}
            </span>
          </button>

          {/* Toggle Guardar como receta */}
          <label className="flex min-h-[52px] cursor-pointer items-center justify-between gap-3 rounded-[14px] border border-[var(--hig-border)] bg-[var(--hig-fill-subtle)] px-3.5 py-2.5">
            <div className="min-w-0">
              <p className="text-[15px] font-semibold text-[var(--hig-label)]">
                Guardar como receta
              </p>
              <p className="text-[12px] text-[var(--hig-label-secondary)]">
                Disponible en 1 toque para próximas semanas
              </p>
            </div>
            <input
              type="checkbox"
              checked={saveAsReceta}
              onChange={(e) => setSaveAsReceta(e.target.checked)}
              className="sr-only"
            />
            <span
              aria-hidden="true"
              className={`relative inline-flex h-[31px] w-[51px] shrink-0 items-center rounded-full transition-colors ${
                saveAsReceta ? "bg-[var(--hig-green)]" : "bg-[var(--hig-fill-strong)]"
              }`}
            >
              <span
                className={`inline-block h-[27px] w-[27px] rounded-full bg-white shadow transition-transform ${
                  saveAsReceta ? "translate-x-[22px]" : "translate-x-[2px]"
                }`}
              />
            </span>
          </label>

          {/* Vaciar plato existente */}
          {editingHasSavedDish && editingSlot && (
            <button
              type="button"
              disabled={clearSlotMutation.isPending}
              onClick={() => clearSlotMutation.mutate(editingSlot)}
              className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-[12px] text-[14px] font-semibold text-[var(--hig-red)] transition active:bg-[var(--hig-red)]/10 disabled:opacity-50"
            >
              <Trash2 className="h-4 w-4" />
              <span>Vaciar este plato</span>
            </button>
          )}
        </form>
      </HigDrawer>
    </div>
  );
}

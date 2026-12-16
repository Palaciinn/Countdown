import { useMemo, useState, type FormEvent } from "react";
import {
  Briefcase,
  Check,
  FileText,
  Laptop,
  Package,
  Plus,
  Shirt,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "../../context/AuthContext";
import {
  PACKING_CATEGORIES,
  PACKING_OWNERS,
  useTripPacking,
  type PackingCategory,
  type PackingOwner,
  type TripPackingItem,
} from "../../hooks/useTrips";
import { HigDrawer } from "../HigDrawer";
import { ConfirmDrawer } from "../ConfirmDrawer";

interface TripPackingTabProps {
  tripId: string;
  addOpen: boolean;
  onAddOpenChange: (open: boolean) => void;
}

const CATEGORY_META: Record<
  PackingCategory,
  { Icon: typeof FileText; tint: string }
> = {
  Documentación: {
    Icon: FileText,
    tint: "text-[#007AFF] dark:text-[#0A84FF]",
  },
  Ropa: {
    Icon: Shirt,
    tint: "text-[#FF2D55] dark:text-[#FF375F]",
  },
  Tecnología: {
    Icon: Laptop,
    tint: "text-[#AF52DE] dark:text-[#BF5AF2]",
  },
  Otros: {
    Icon: Package,
    tint: "text-[var(--hig-label-secondary)]",
  },
};

export function TripPackingTab({
  tripId,
  addOpen,
  onAddOpenChange,
}: TripPackingTabProps) {
  const { playerDbName } = useAuth();
  const {
    items,
    isLoading,
    addItem,
    isAdding,
    toggleItem,
    deleteItem,
    isDeleting,
  } = useTripPacking(tripId);

  const [ownerFilter, setOwnerFilter] = useState<"Todos" | PackingOwner>(
    "Todos"
  );
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState<PackingCategory>("Ropa");
  const [owner, setOwner] = useState<PackingOwner>(playerDbName ?? "Común");
  const [deletingItem, setDeletingItem] = useState<TripPackingItem | null>(
    null
  );

  const filteredItems = useMemo(() => {
    if (ownerFilter === "Todos") return items;
    return items.filter((i) => i.owner === ownerFilter);
  }, [items, ownerFilter]);

  const packedCount = useMemo(
    () => filteredItems.filter((i) => i.is_packed).length,
    [filteredItems]
  );
  const totalCount = filteredItems.length;
  const pct = totalCount > 0 ? Math.round((packedCount / totalCount) * 100) : 0;

  const grouped = useMemo(() => {
    const map = new Map<PackingCategory, TripPackingItem[]>();
    for (const c of PACKING_CATEGORIES) map.set(c, []);
    for (const item of filteredItems) {
      const key = (
        PACKING_CATEGORIES.includes(item.category as PackingCategory)
          ? item.category
          : "Otros"
      ) as PackingCategory;
      map.get(key)!.push(item);
    }
    return PACKING_CATEGORIES.map((cat) => ({
      category: cat,
      items: (map.get(cat) ?? []).sort((a, b) => {
        if (a.is_packed !== b.is_packed) return a.is_packed ? 1 : -1;
        return a.title.localeCompare(b.title, "es");
      }),
    })).filter((g) => g.items.length > 0);
  }, [filteredItems]);

  const handleSubmitAdd = async (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      toast.error("Escribe qué quieres meter en la maleta");
      return;
    }
    try {
      await addItem({ title, category, owner });
      setTitle("");
      onAddOpenChange(false);
      toast.success("Añadido a la maleta");
    } catch {
      toast.error("No se pudo añadir el ítem");
    }
  };

  return (
    <div className="flex flex-col gap-4">
      {/* Barra de progreso minimalista */}
      <section className="hig-card flex flex-col gap-2.5 p-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Briefcase className="h-4 w-4 text-[var(--hig-accent)]" />
            <span className="text-[14px] font-semibold text-[var(--hig-label)]">
              Progreso de la maleta
            </span>
          </div>
          <span className="tabular-nums text-[14px] font-bold text-[var(--hig-accent)]">
            {packedCount} / {totalCount} listo
          </span>
        </div>

        <div className="h-2.5 w-full overflow-hidden rounded-full bg-[var(--hig-fill)]">
          <div
            className="h-full rounded-full bg-[var(--hig-green)] transition-all duration-300"
            style={{ width: `${pct}%` }}
          />
        </div>
      </section>

      {/* Filtro rápido por dueño */}
      <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 pb-0.5">
        {(["Todos", "Angel", "Lily", "Común"] as const).map((f) => {
          const active = ownerFilter === f;
          return (
            <button
              key={f}
              type="button"
              onClick={() => setOwnerFilter(f)}
              className={`min-h-[36px] shrink-0 rounded-full border px-3.5 text-[13px] font-semibold transition active:scale-95 ${
                active
                  ? "border-[var(--hig-accent)] bg-[var(--hig-accent)] text-white"
                  : "border-[var(--hig-border)] bg-[var(--hig-surface)] text-[var(--hig-label)]"
              }`}
            >
              {f}
            </button>
          );
        })}
      </div>

      {/* Lista agrupada por categorías */}
      {isLoading ? (
        <div className="hig-card flex flex-col gap-3 p-4">
          <div className="h-11 animate-pulse rounded-xl bg-[var(--hig-fill-subtle)]" />
          <div className="h-11 animate-pulse rounded-xl bg-[var(--hig-fill-subtle)]" />
        </div>
      ) : grouped.length === 0 ? (
        <section className="hig-card flex flex-col items-center gap-2.5 px-5 py-9 text-center">
          <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--hig-accent-soft)] text-[var(--hig-accent)]">
            <Briefcase className="h-6 w-6" />
          </span>
          <h3 className="text-[17px] font-bold text-[var(--hig-label)]">
            {ownerFilter === "Todos"
              ? "Maleta vacía todavía"
              : `Sin ítems para ${ownerFilter}`}
          </h3>
          <p className="max-w-[260px] text-[14px] text-[var(--hig-label-secondary)]">
            Añade pasaportes, ropa de abrigo, cargadores o cosas en común para que no se olvide nada.
          </p>
          <button
            type="button"
            onClick={() => onAddOpenChange(true)}
            className="mt-1 inline-flex min-h-[42px] items-center gap-1.5 rounded-full bg-[var(--hig-accent)] px-4 text-[14px] font-semibold text-white active:scale-[0.97]"
          >
            <Plus className="h-4 w-4 stroke-[2.4]" />
            <span>Añadir a la maleta</span>
          </button>
        </section>
      ) : (
        <div className="flex flex-col gap-3.5">
          {grouped.map(({ category: cat, items: catItems }) => {
            const { Icon, tint } = CATEGORY_META[cat];
            return (
              <section key={cat} className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between px-1">
                  <h3 className="flex items-center gap-1.5 text-[12px] font-semibold tracking-wider text-[var(--hig-label-secondary)] uppercase">
                    <Icon className={`h-3.5 w-3.5 ${tint}`} />
                    <span>{cat}</span>
                  </h3>
                  <span className="tabular-nums text-[12px] text-[var(--hig-label-tertiary)]">
                    {catItems.filter((i) => i.is_packed).length}/{catItems.length}
                  </span>
                </div>

                <div className="hig-card divide-y divide-[var(--hig-separator)] overflow-hidden">
                  {catItems.map((item) => {
                    const ownerBadge =
                      item.owner === "Lily"
                        ? "bg-[var(--hig-pink-soft)] text-[var(--hig-pink)]"
                        : item.owner === "Angel"
                        ? "bg-[var(--hig-accent-soft)] text-[var(--hig-accent)]"
                        : "bg-[var(--hig-fill)] text-[var(--hig-label-secondary)]";

                    return (
                      <div
                        key={item.id}
                        className="flex min-h-[50px] items-center gap-2 pr-2 pl-3"
                      >
                        <button
                          type="button"
                          onClick={() =>
                            toggleItem({
                              id: item.id,
                              is_packed: !item.is_packed,
                            })
                          }
                          className="flex min-h-[46px] min-w-0 flex-1 items-center gap-3 py-2 text-left active:opacity-70"
                        >
                          <span
                            className={`flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded-full transition ${
                              item.is_packed
                                ? "bg-[var(--hig-green)] text-white"
                                : "border-2 border-[var(--hig-label-tertiary)]"
                            }`}
                          >
                            {item.is_packed && (
                              <Check className="h-3.5 w-3.5 stroke-[2.75]" />
                            )}
                          </span>

                          <div className="flex min-w-0 flex-1 items-center justify-between gap-2">
                            <span
                              className={`truncate text-[15px] font-medium ${
                                item.is_packed
                                  ? "text-[var(--hig-label-secondary)] line-through"
                                  : "text-[var(--hig-label)]"
                              }`}
                            >
                              {item.title}
                            </span>
                            <span
                              className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold ${ownerBadge}`}
                            >
                              {item.owner}
                            </span>
                          </div>
                        </button>

                        <button
                          type="button"
                          onClick={() => setDeletingItem(item)}
                          aria-label={`Eliminar ${item.title}`}
                          className="flex h-10 w-9 shrink-0 items-center justify-center rounded-xl text-[var(--hig-label-tertiary)] active:text-[var(--hig-red)]"
                        >
                          <Trash2 className="h-[17px] w-[17px]" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>
      )}

      {/* Drawer añadir ítem a la maleta */}
      <HigDrawer
        open={addOpen}
        onOpenChange={onAddOpenChange}
        title="Añadir a la maleta"
        description="Añade un artículo a la checklist compartida del viaje"
        footer={
          <button
            type="submit"
            form="packing-add-form"
            disabled={isAdding}
            className="min-h-[50px] w-full rounded-[14px] bg-[var(--hig-accent)] px-4 text-[16px] font-semibold text-white transition active:scale-[0.985] disabled:opacity-60"
          >
            {isAdding ? "Añadiendo…" : "Añadir ítem"}
          </button>
        }
      >
        <form
          id="packing-add-form"
          onSubmit={handleSubmitAdd}
          className="flex flex-col gap-4"
        >
          <div className="flex flex-col gap-1.5">
            <label
              htmlFor="pack-title"
              className="text-[13px] font-semibold text-[var(--hig-label-secondary)]"
            >
              Artículo
            </label>
            <input
              id="pack-title"
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Ej. Pasaportes, Abrigo térmico, Powerbank…"
              autoComplete="off"
              className="min-h-[48px] w-full rounded-[12px] border border-[var(--hig-border)] bg-[var(--hig-fill-subtle)] px-3.5 text-base text-[var(--hig-label)] placeholder:text-[var(--hig-label-tertiary)]"
            />
          </div>

          <div className="flex flex-col gap-2">
            <span className="text-[13px] font-semibold text-[var(--hig-label-secondary)]">
              Categoría
            </span>
            <div className="grid grid-cols-2 gap-2">
              {PACKING_CATEGORIES.map((cat) => {
                const { Icon } = CATEGORY_META[cat];
                const selected = category === cat;
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setCategory(cat)}
                    className={`flex min-h-[44px] items-center gap-2 rounded-[12px] border px-3 text-[13px] font-semibold transition ${
                      selected
                        ? "border-[var(--hig-accent)] bg-[var(--hig-accent-soft)] text-[var(--hig-accent)]"
                        : "border-[var(--hig-border)] bg-[var(--hig-fill-subtle)] text-[var(--hig-label)]"
                    }`}
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    <span className="truncate">{cat}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <span className="text-[13px] font-semibold text-[var(--hig-label-secondary)]">
              ¿De quién es?
            </span>
            <div className="grid grid-cols-3 gap-2">
              {PACKING_OWNERS.map((ow) => {
                const selected = owner === ow;
                return (
                  <button
                    key={ow}
                    type="button"
                    onClick={() => setOwner(ow)}
                    className={`min-h-[44px] rounded-[12px] border text-[14px] font-semibold transition ${
                      selected
                        ? ow === "Lily"
                          ? "border-[var(--hig-pink)] bg-[var(--hig-pink-soft)] text-[var(--hig-pink)]"
                          : "border-[var(--hig-accent)] bg-[var(--hig-accent-soft)] text-[var(--hig-accent)]"
                        : "border-[var(--hig-border)] bg-[var(--hig-fill-subtle)] text-[var(--hig-label)]"
                    }`}
                  >
                    {ow}
                  </button>
                );
              })}
            </div>
          </div>
        </form>
      </HigDrawer>

      {/* Confirmación de borrado */}
      <ConfirmDrawer
        open={Boolean(deletingItem)}
        onOpenChange={(open) => {
          if (!open) setDeletingItem(null);
        }}
        title="Eliminar artículo"
        description={`¿Seguro que quieres quitar "${deletingItem?.title ?? ""}" de la maleta?`}
        confirmLabel="Eliminar"
        loading={isDeleting}
        onConfirm={async () => {
          if (!deletingItem) return;
          try {
            await deleteItem(deletingItem.id);
            setDeletingItem(null);
            toast.success("Artículo eliminado");
          } catch {
            toast.error("No se pudo eliminar");
          }
        }}
      />
    </div>
  );
}

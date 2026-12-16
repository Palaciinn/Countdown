import { useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Plus } from "lucide-react";
import { StickySegmentBar } from "../components/StickySegmentBar";
import { CompraTab } from "../components/hogar/CompraTab";
import { TareasTab } from "../components/hogar/TareasTab";
import { MenuTab } from "../components/hogar/MenuTab";
import { GastosTab } from "../components/hogar/GastosTab";

const TABS = [
  { id: "compra", label: "Compra", actionLabel: "Producto" },
  { id: "tareas", label: "Tareas", actionLabel: "Tarea" },
  { id: "menu", label: "Menú", actionLabel: "Hoy" },
  { id: "gastos", label: "Gastos", actionLabel: "Gasto" },
] as const;

type HogarTabId = (typeof TABS)[number]["id"];

function normalizeTab(raw: string | null): HogarTabId {
  if (raw === "compra" || raw === "tareas" || raw === "menu" || raw === "gastos") {
    return raw;
  }
  return "compra";
}

export function HogarPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const activeTab = normalizeTab(searchParams.get("tab"));

  // Control de Drawers abiertos desde el botón contextual de cabecera
  const [compraAddOpen, setCompraAddOpen] = useState(false);
  const [tareasAddOpen, setTareasAddOpen] = useState(false);
  const [menuEditTodaySignal, setMenuEditTodaySignal] = useState(0);
  const [gastosAddOpen, setGastosAddOpen] = useState(false);

  const currentTabConfig = TABS.find((t) => t.id === activeTab) ?? TABS[0];

  const handleHeaderAction = () => {
    switch (activeTab) {
      case "compra":
        setCompraAddOpen(true);
        break;
      case "tareas":
        setTareasAddOpen(true);
        break;
      case "menu":
        setMenuEditTodaySignal((n) => n + 1);
        break;
      case "gastos":
        setGastosAddOpen(true);
        break;
    }
  };

  return (
    <div className="flex flex-col gap-3.5">
      {/* Cabecera Large Title + botón contextual */}
      <header className="flex items-end justify-between gap-3 pt-1">
        <div>
          <p className="text-[12px] font-semibold tracking-wider text-[var(--hig-label-secondary)] uppercase">
            Gestión diaria
          </p>
          <h1 className="text-[34px] leading-tight font-bold tracking-tight text-[var(--hig-label)]">
            Hogar
          </h1>
        </div>

        <button
          type="button"
          onClick={handleHeaderAction}
          className="inline-flex min-h-[40px] shrink-0 items-center gap-1 rounded-full bg-[var(--hig-accent)] px-3.5 text-[14px] font-semibold text-white shadow-sm transition active:scale-[0.96]"
        >
          <Plus className="h-4 w-4 stroke-[2.5]" />
          <span>{currentTabConfig.actionLabel}</span>
        </button>
      </header>

      {/* Segmented Control sticky */}
      <StickySegmentBar
        options={TABS}
        value={activeTab}
        onChange={(id) => setSearchParams({ tab: id }, { replace: true })}
        ariaLabel="Secciones de Hogar"
      />

      {/* Contenido de la pestaña activa */}
      <div role="tabpanel" aria-label={currentTabConfig.label}>
        {activeTab === "compra" && (
          <CompraTab addOpen={compraAddOpen} onAddOpenChange={setCompraAddOpen} />
        )}
        {activeTab === "tareas" && (
          <TareasTab addOpen={tareasAddOpen} onAddOpenChange={setTareasAddOpen} />
        )}
        {activeTab === "menu" && (
          <MenuTab editTodaySignal={menuEditTodaySignal} />
        )}
        {activeTab === "gastos" && (
          <GastosTab addOpen={gastosAddOpen} onAddOpenChange={setGastosAddOpen} />
        )}
      </div>
    </div>
  );
}

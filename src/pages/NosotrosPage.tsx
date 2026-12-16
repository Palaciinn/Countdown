import { useCallback, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Plus } from "lucide-react";
import { useTrips } from "../hooks/useTrips";
import { StickySegmentBar } from "../components/StickySegmentBar";
import { RecuerdosTab } from "../components/nosotros/RecuerdosTab";
import { WishlistTab } from "../components/nosotros/WishlistTab";
import { FechasTab } from "../components/nosotros/FechasTab";
import { ViajesTab } from "../components/nosotros/ViajesTab";

const BASE_TABS = [
  { id: "recuerdos", label: "Recuerdos", actionLabel: "Recuerdo" },
  { id: "wishlist", label: "Wishlist", actionLabel: "Idea" },
  { id: "fechas", label: "Fechas", actionLabel: "Evento" },
] as const;

const VIAJES_TAB = {
  id: "viajes",
  label: "Viajes",
  actionLabel: "Viaje",
} as const;

type NosotrosTabId = "recuerdos" | "wishlist" | "fechas" | "viajes";

function normalizeTab(
  raw: string | null,
  hasRecuerdoParam: boolean,
  allowViajes: boolean
): NosotrosTabId {
  if (hasRecuerdoParam) return "recuerdos";
  if (raw === "recuerdos" || raw === "wishlist" || raw === "fechas") {
    return raw;
  }
  if (raw === "viajes" && allowViajes) {
    return "viajes";
  }
  return "recuerdos";
}

export function NosotrosPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { visibleTrips, isAngel } = useTrips();

  // Regla anti-spoiler estricta: ocultar pestaña "Viajes" para Lily mientras no haya viajes visibles
  const showViajesTab = isAngel || visibleTrips.length > 0;

  const tabs = useMemo(
    () => (showViajesTab ? [...BASE_TABS, VIAJES_TAB] : [...BASE_TABS]),
    [showViajesTab]
  );

  const recuerdoIdParam = searchParams.get("recuerdo");
  const activeTab = normalizeTab(
    searchParams.get("tab"),
    Boolean(recuerdoIdParam),
    showViajesTab
  );

  const [recuerdoAddOpen, setRecuerdoAddOpen] = useState(false);
  const [wishlistAddOpen, setWishlistAddOpen] = useState(false);
  const [fechaAddOpen, setFechaAddOpen] = useState(false);
  const [viajeAddOpen, setViajeAddOpen] = useState(false);

  const currentTabConfig = tabs.find((t) => t.id === activeTab) ?? tabs[0];
  const showAddButton = activeTab !== "viajes" || isAngel;

  const handleConsumeDeepLink = useCallback(() => {
    setSearchParams({ tab: "recuerdos" }, { replace: true });
  }, [setSearchParams]);

  const handleHeaderAction = () => {
    switch (activeTab) {
      case "recuerdos":
        setRecuerdoAddOpen(true);
        break;
      case "wishlist":
        setWishlistAddOpen(true);
        break;
      case "fechas":
        setFechaAddOpen(true);
        break;
      case "viajes":
        if (isAngel) setViajeAddOpen(true);
        break;
    }
  };

  return (
    <div className="flex flex-col gap-3.5">
      {/* Cabecera Large Title + botón contextual */}
      <header className="flex items-end justify-between gap-3 pt-1">
        <div>
          <p className="text-[12px] font-semibold tracking-wider text-[var(--hig-label-secondary)] uppercase">
            Nuestra historia
          </p>
          <h1 className="text-[34px] leading-tight font-bold tracking-tight text-[var(--hig-label)]">
            Nosotros
          </h1>
        </div>

        {showAddButton && (
          <button
            type="button"
            onClick={handleHeaderAction}
            className="inline-flex min-h-[40px] shrink-0 items-center gap-1 rounded-full bg-[var(--hig-accent)] px-3.5 text-[14px] font-semibold text-white shadow-sm transition active:scale-[0.96]"
          >
            <Plus className="h-4 w-4 stroke-[2.5]" />
            <span>{currentTabConfig.actionLabel}</span>
          </button>
        )}
      </header>

      {/* Segmented Control sticky */}
      <StickySegmentBar
        options={tabs}
        value={activeTab}
        onChange={(id) => setSearchParams({ tab: id }, { replace: true })}
        ariaLabel="Secciones de Nosotros"
      />

      {/* Contenido de la pestaña activa */}
      <div role="tabpanel" aria-label={currentTabConfig.label}>
        {activeTab === "recuerdos" && (
          <RecuerdosTab
            addOpen={recuerdoAddOpen}
            onAddOpenChange={setRecuerdoAddOpen}
            deepLinkRecuerdoId={recuerdoIdParam}
            onConsumeDeepLink={handleConsumeDeepLink}
          />
        )}
        {activeTab === "wishlist" && (
          <WishlistTab
            addOpen={wishlistAddOpen}
            onAddOpenChange={setWishlistAddOpen}
          />
        )}
        {activeTab === "fechas" && (
          <FechasTab addOpen={fechaAddOpen} onAddOpenChange={setFechaAddOpen} />
        )}
        {activeTab === "viajes" && showViajesTab && (
          <ViajesTab addOpen={viajeAddOpen} onAddOpenChange={setViajeAddOpen} />
        )}
      </div>
    </div>
  );
}

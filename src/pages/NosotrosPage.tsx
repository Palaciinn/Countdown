import { useCallback, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Plus } from "lucide-react";
import { RecuerdosTab } from "../components/nosotros/RecuerdosTab";
import { WishlistTab } from "../components/nosotros/WishlistTab";
import { FechasTab } from "../components/nosotros/FechasTab";

const TABS = [
  { id: "recuerdos", label: "Recuerdos", actionLabel: "Recuerdo" },
  { id: "wishlist", label: "Wishlist", actionLabel: "Idea" },
  { id: "fechas", label: "Fechas", actionLabel: "Evento" },
] as const;

type NosotrosTabId = (typeof TABS)[number]["id"];

function normalizeTab(
  raw: string | null,
  hasRecuerdoParam: boolean
): NosotrosTabId {
  if (hasRecuerdoParam) return "recuerdos";
  if (raw === "recuerdos" || raw === "wishlist" || raw === "fechas") {
    return raw;
  }
  return "recuerdos";
}

export function NosotrosPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const recuerdoIdParam = searchParams.get("recuerdo");
  const activeTab = normalizeTab(searchParams.get("tab"), Boolean(recuerdoIdParam));

  const [recuerdoAddOpen, setRecuerdoAddOpen] = useState(false);
  const [wishlistAddOpen, setWishlistAddOpen] = useState(false);
  const [fechaAddOpen, setFechaAddOpen] = useState(false);

  const currentTabConfig = TABS.find((t) => t.id === activeTab) ?? TABS[0];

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
      <div
        className="sticky z-20 -mx-4 px-4 py-2"
        style={{
          top: "var(--safe-top)",
          background: "var(--hig-chrome)",
          backdropFilter: "blur(20px) saturate(180%)",
          WebkitBackdropFilter: "blur(20px) saturate(180%)",
        }}
      >
        <div
          role="tablist"
          aria-label="Secciones de Nosotros"
          className="grid grid-cols-3 gap-0.5 rounded-[10px] bg-[var(--hig-fill)] p-[3px]"
        >
          {TABS.map(({ id, label }) => {
            const active = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setSearchParams({ tab: id }, { replace: true })}
                className={`min-h-[36px] rounded-[8px] px-2 text-[13px] font-semibold transition ${
                  active
                    ? "bg-[var(--hig-surface)] text-[var(--hig-label)] shadow-sm"
                    : "text-[var(--hig-label-secondary)]"
                }`}
              >
                {label}
              </button>
            );
          })}
        </div>
      </div>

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
      </div>
    </div>
  );
}

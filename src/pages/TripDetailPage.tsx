import { useState } from "react";
import {
  Navigate,
  useNavigate,
  useParams,
  useSearchParams,
} from "react-router-dom";
import { ChevronLeft, EyeOff, Gift, Plus } from "lucide-react";
import { useAppSettings } from "../hooks/useAppSettings";
import {
  formatTripDateRange,
  useTrips,
  type Trip,
} from "../hooks/useTrips";
import { TripWalletTab } from "../components/viajes/TripWalletTab";
import { TripPhotosTab } from "../components/viajes/TripPhotosTab";
import { TripPackingTab } from "../components/viajes/TripPackingTab";
import { TripPlansTab } from "../components/viajes/TripPlansTab";

const TABS = [
  { id: "cartera", label: "Cartera", actionLabel: null },
  { id: "fotos", label: "Fotos", actionLabel: "Foto" },
  { id: "maleta", label: "Maleta", actionLabel: "Ítem" },
  { id: "planes", label: "Planes", actionLabel: "Plan" },
] as const;

type TripTabId = (typeof TABS)[number]["id"];

function normalizeTab(raw: string | null): TripTabId {
  if (
    raw === "cartera" ||
    raw === "fotos" ||
    raw === "maleta" ||
    raw === "planes"
  ) {
    return raw;
  }
  return "cartera";
}

export function TripDetailPage() {
  const navigate = useNavigate();
  const { tripId = "rumania-2027" } = useParams<{ tripId: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const activeTab = normalizeTab(searchParams.get("tab"));

  const { settings } = useAppSettings();
  const { trips, isAngel, isTripLockedForCurrentUser, isLoading } = useTrips();

  const [photoAddOpen, setPhotoAddOpen] = useState(false);
  const [packingAddOpen, setPackingAddOpen] = useState(false);
  const [planAddOpen, setPlanAddOpen] = useState(false);

  // Blindaje estricto anti-spoiler en ruta directa `/viajes/:tripId`
  if (isTripLockedForCurrentUser(tripId)) {
    return <Navigate to="/" replace />;
  }

  const foundTrip = trips.find((t) => t.id === tripId);
  const trip: Trip = foundTrip ?? {
    id: tripId,
    title: tripId === "rumania-2027" ? "Viaje a Rumanía" : "Viaje",
    destination:
      tripId === "rumania-2027" ? "Madrid · Bucarest & Malu Spart" : "",
    start_date: tripId === "rumania-2027" ? "2026-12-28" : null,
    end_date: tripId === "rumania-2027" ? "2027-01-07" : null,
    notes: "",
    exchange_rate: 4.97,
    currency_code: "RON",
    requires_gift_claim: tripId === "rumania-2027",
  };

  const currentTabConfig = TABS.find((t) => t.id === activeTab) ?? TABS[0];
  const isHiddenFromLily =
    isAngel && trip.requires_gift_claim && !settings.gift_claimed;

  const handleActionClick = () => {
    if (activeTab === "fotos") setPhotoAddOpen(true);
    else if (activeTab === "maleta") setPackingAddOpen(true);
    else if (activeTab === "planes") setPlanAddOpen(true);
  };

  return (
    <div className="flex flex-col gap-3.5">
      {/* Cabecera estilo iOS */}
      <header className="flex flex-col gap-2 pt-1">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => navigate("/nosotros?tab=viajes")}
            className="inline-flex min-h-[38px] items-center gap-0.5 rounded-full bg-[var(--hig-fill)] pr-3 pl-2 text-[14px] font-semibold text-[var(--hig-accent)] active:scale-95"
          >
            <ChevronLeft className="h-4 w-4 stroke-[2.5]" />
            <span>Nosotros</span>
          </button>

          {currentTabConfig.actionLabel ? (
            <button
              type="button"
              onClick={handleActionClick}
              className="inline-flex min-h-[38px] items-center gap-1 rounded-full bg-[var(--hig-accent)] px-3.5 text-[14px] font-semibold text-white shadow-sm active:scale-95"
            >
              <Plus className="h-4 w-4 stroke-[2.5]" />
              <span>{currentTabConfig.actionLabel}</span>
            </button>
          ) : trip.id === "rumania-2027" ? (
            <button
              type="button"
              onClick={() => navigate("/abrir-regalo")}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-full bg-[var(--hig-fill)] px-3 text-[13px] font-semibold text-[var(--hig-label-secondary)] active:scale-95"
            >
              <Gift className="h-3.5 w-3.5 text-[var(--hig-accent)]" />
              <span>Ver sorpresa</span>
            </button>
          ) : null}
        </div>

        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-[30px] leading-tight font-bold tracking-tight text-[var(--hig-label)]">
              {isLoading && !foundTrip ? "Cargando viaje…" : trip.title}
            </h1>
            {isHiddenFromLily && (
              <span className="inline-flex items-center gap-1 rounded-full bg-[var(--hig-orange)]/16 px-2.5 py-0.5 text-[11px] font-bold text-[#C93400] dark:text-[#FF9F0A]">
                <EyeOff className="h-3 w-3" />
                <span>Oculto para Lily</span>
              </span>
            )}
          </div>
          <p className="tabular-nums mt-0.5 text-[13px] text-[var(--hig-label-secondary)]">
            {[
              trip.destination,
              formatTripDateRange(trip.start_date, trip.end_date),
            ]
              .filter(Boolean)
              .join(" · ")}
          </p>
        </div>
      </header>

      {/* Selector segmentado sticky con 4 módulos */}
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
          aria-label="Secciones del viaje"
          className="grid grid-cols-4 gap-0.5 rounded-[10px] bg-[var(--hig-fill)] p-[3px]"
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
                className={`min-h-[36px] rounded-[8px] px-1.5 text-[13px] font-semibold transition ${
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

      {/* Módulo activo */}
      <div role="tabpanel" aria-label={currentTabConfig.label}>
        {activeTab === "cartera" && <TripWalletTab tripId={trip.id} />}
        {activeTab === "fotos" && (
          <TripPhotosTab
            tripId={trip.id}
            addOpen={photoAddOpen}
            onAddOpenChange={setPhotoAddOpen}
          />
        )}
        {activeTab === "maleta" && (
          <TripPackingTab
            tripId={trip.id}
            addOpen={packingAddOpen}
            onAddOpenChange={setPackingAddOpen}
          />
        )}
        {activeTab === "planes" && (
          <TripPlansTab
            trip={trip}
            addOpen={planAddOpen}
            onAddOpenChange={setPlanAddOpen}
          />
        )}
      </div>
    </div>
  );
}

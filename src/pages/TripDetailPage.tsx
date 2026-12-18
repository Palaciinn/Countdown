import { useState } from "react";
import {
  Navigate,
  useNavigate,
  useParams,
  useSearchParams,
} from "react-router-dom";
import { ChevronLeft, EyeOff, Gift, Plus } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { useAppSettings } from "../hooks/useAppSettings";
import {
  formatTripDateRange,
  useTrips,
  type Trip,
} from "../hooks/useTrips";
import { StickySegmentBar } from "../components/StickySegmentBar";
import { TripCountdownCard } from "../components/viajes/TripCountdownCard";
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

  const { isAuthenticated } = useAuth();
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
          {isAuthenticated ? (
            <button
              type="button"
              onClick={() => navigate("/nosotros?tab=viajes")}
              className="inline-flex min-h-[38px] items-center gap-0.5 rounded-full bg-[var(--hig-fill)] pr-3 pl-2 text-[14px] font-semibold text-[var(--hig-accent)] active:scale-95"
            >
              <ChevronLeft className="h-4 w-4 stroke-[2.5]" />
              <span>Nosotros</span>
            </button>
          ) : (
            <span className="text-[12px] font-semibold tracking-wider text-[var(--hig-label-secondary)] uppercase">
              Acasă OS · Cartera de Viaje
            </span>
          )}

          {currentTabConfig.actionLabel ? (
            <button
              type="button"
              onClick={handleActionClick}
              className="inline-flex min-h-[38px] items-center gap-1 rounded-full bg-[var(--hig-accent)] px-3.5 text-[14px] font-semibold text-white shadow-sm active:scale-95"
            >
              <Plus className="h-4 w-4 stroke-[2.5]" />
              <span>{currentTabConfig.actionLabel}</span>
            </button>
          ) : isAuthenticated && trip.id === "rumania-2027" ? (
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

      {/* Cuenta atrás en vivo hacia el destino */}
      <TripCountdownCard trip={trip} />

      {/* Selector segmentado sticky con 4 módulos */}
      <StickySegmentBar
        options={TABS}
        value={activeTab}
        onChange={(id) => setSearchParams({ tab: id }, { replace: true })}
        ariaLabel="Secciones del viaje"
      />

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

import {
  HashRouter,
  Navigate,
  Outlet,
  Route,
  Routes,
  useLocation,
  useSearchParams,
} from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "sonner";
import { ThemeProvider, useTheme } from "./context/ThemeContext";
import { AuthProvider, useAuth } from "./context/AuthContext";
import { useAppSettings } from "./hooks/useAppSettings";
import { useRealtimeSync } from "./hooks/useRealtimeSync";
import { Layout } from "./components/Layout";
import { HoyPage } from "./pages/HoyPage";
import { HogarPage } from "./pages/HogarPage";
import { NosotrosPage } from "./pages/NosotrosPage";
import { OcioPage } from "./pages/OcioPage";
import { LoginPage, sanitizeReturnRoute } from "./pages/LoginPage";
import { SorpresaPage } from "./pages/SorpresaPage";
import { InstalarPage } from "./pages/InstalarPage";
import { AbrirRegaloPage } from "./pages/AbrirRegaloPage";
import { DiaEspecialPage } from "./pages/DiaEspecialPage";
import { ViajePage } from "./pages/ViajePage";
import { TripDetailPage } from "./pages/TripDetailPage";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 0,
      gcTime: 1000 * 60 * 30,
      refetchOnMount: true,
      refetchOnWindowFocus: true,
      refetchOnReconnect: true,
      retry: 1,
    },
  },
});

function ThemedToaster() {
  const { theme } = useTheme();
  return (
    <Toaster
      theme={theme}
      position="top-center"
      offset="calc(12px + env(safe-area-inset-top, 0px))"
      toastOptions={{
        style: {
          borderRadius: "9999px",
          fontSize: "13px",
          fontWeight: 600,
        },
      }}
    />
  );
}

/**
 * Guardián de rutas privadas: redirige a `/login` conservando `?return=...`
 * si el usuario venía de un shortcut o deep-link.
 */
function RequireAuth({ children }: { children?: React.ReactNode }) {
  const { isAuthenticated } = useAuth();
  const location = useLocation();

  if (!isAuthenticated) {
    const requested = `${location.pathname}${location.search}`;
    const target =
      requested && requested !== "/"
        ? `/login?return=${encodeURIComponent(requested)}`
        : "/login";
    return <Navigate to={target} replace />;
  }

  return children ? <>{children}</> : <Layout />;
}

/**
 * Permite ver la Cartera de Viaje desde Safari (QR del billete) cuando
 * `app_settings.gift_claimed === true` incluso sin sesión previa iniciada,
 * manteniendo el blindaje anti-spoiler intacto mientras `gift_claimed === false`.
 */
function StandaloneClaimedTripShell() {
  useRealtimeSync();
  return (
    <div className="fixed inset-0 flex flex-col overflow-hidden bg-[var(--hig-bg)]">
      <div
        aria-hidden="true"
        className="shrink-0 bg-[var(--hig-bg)]"
        style={{ height: "var(--safe-top)" }}
      />
      <main
        className="flex-1 overflow-y-auto overflow-x-hidden overscroll-y-contain"
        style={{
          WebkitOverflowScrolling: "touch",
          paddingTop: 0,
          paddingBottom: "calc(32px + env(safe-area-inset-bottom, 0px))",
          paddingLeft: "env(safe-area-inset-left, 0px)",
          paddingRight: "env(safe-area-inset-right, 0px)",
        }}
      >
        <div className="mx-auto flex w-full max-w-[680px] flex-col gap-5 px-4 pt-3.5">
          <Outlet />
        </div>
      </main>
    </div>
  );
}

function RequireAuthOrClaimedTrip() {
  const { isAuthenticated } = useAuth();
  const { settings, isFetched, isFetching } = useAppSettings();
  const location = useLocation();

  if (isAuthenticated) {
    return <Layout />;
  }

  if (settings.gift_claimed) {
    return <StandaloneClaimedTripShell />;
  }

  // En Safari limpio sin caché, esperar la primera lectura de `app_settings` antes de redirigir
  if (!isFetched && isFetching) {
    return <div className="fixed inset-0 bg-[var(--hig-bg)]" />;
  }

  const requested = `${location.pathname}${location.search}`;
  const target =
    requested && requested !== "/"
      ? `/login?return=${encodeURIComponent(requested)}`
      : "/login";
  return <Navigate to={target} replace />;
}

/**
 * Evita volver a ver `/login` si ya existe sesión activa.
 */
function GuestOnlyLogin() {
  const { isAuthenticated } = useAuth();
  const [searchParams] = useSearchParams();

  if (isAuthenticated) {
    const returnTo = sanitizeReturnRoute(searchParams.get("return"));
    return <Navigate to={returnTo} replace />;
  }

  return <LoginPage />;
}

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider>
        <AuthProvider>
          <HashRouter>
            <Routes>
              <Route path="/login" element={<GuestOnlyLogin />} />
              <Route path="/sorpresa" element={<SorpresaPage />} />
              <Route path="/instalar" element={<InstalarPage />} />
              <Route path="/empezar" element={<Navigate to="/" replace />} />
              <Route
                path="/abrir-regalo"
                element={
                  <RequireAuth>
                    <AbrirRegaloPage />
                  </RequireAuth>
                }
              />
              <Route element={<RequireAuth />}>
                <Route index element={<HoyPage />} />
                <Route path="hogar" element={<HogarPage />} />
                <Route path="nosotros" element={<NosotrosPage />} />
                <Route path="ocio" element={<OcioPage />} />
                <Route path="dia-especial" element={<DiaEspecialPage />} />
              </Route>
              <Route element={<RequireAuthOrClaimedTrip />}>
                <Route path="viaje" element={<ViajePage />} />
                <Route path="viajes/:tripId" element={<TripDetailPage />} />
              </Route>
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </HashRouter>
          <ThemedToaster />
        </AuthProvider>
      </ThemeProvider>
    </QueryClientProvider>
  );
}

export default App;

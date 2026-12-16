import {
  HashRouter,
  Navigate,
  Route,
  Routes,
  useLocation,
  useSearchParams,
} from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "sonner";
import { ThemeProvider, useTheme } from "./context/ThemeContext";
import { AuthProvider, useAuth } from "./context/AuthContext";
import { Layout } from "./components/Layout";
import { HoyPage } from "./pages/HoyPage";
import { HogarPage } from "./pages/HogarPage";
import { NosotrosPage } from "./pages/NosotrosPage";
import { OcioPage } from "./pages/OcioPage";
import { LoginPage, sanitizeReturnRoute } from "./pages/LoginPage";
import { SorpresaPage } from "./pages/SorpresaPage";
import { AbrirRegaloPage } from "./pages/AbrirRegaloPage";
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

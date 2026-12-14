import { useState } from "react";
import { useNavigate } from "react-router-dom";
import Lightbox from "yet-another-react-lightbox";
import Zoom from "yet-another-react-lightbox/plugins/zoom";
import "yet-another-react-lightbox/styles.css";
import {
  ArrowRight,
  ChevronLeft,
  Copy,
  Eye,
  FileText,
  Gift,
  Lock,
  Plane,
  TrainFront,
  Wallet,
} from "lucide-react";
import { toast } from "sonner";
import { useTheme, getThemeBaseColor } from "../context/ThemeContext";
import { useStatusBarColor } from "../hooks/useStatusBarColor";
import {
  isImageDocumentUrl,
  useTripPasses,
  type TripPass,
} from "../hooks/useTripPasses";

export function ViajePage() {
  const navigate = useNavigate();
  const { theme } = useTheme();
  useStatusBarColor(getThemeBaseColor(theme), theme);

  const { passes, isLoading } = useTripPasses();
  const [lightboxImgUrl, setLightboxImgUrl] = useState<string | null>(null);

  const handleCopyLocator = async (locator: string) => {
    try {
      await navigator.clipboard.writeText(locator);
      toast.success(`Localizador ${locator} copiado`);
    } catch {
      toast.error("No se pudo copiar el localizador");
    }
  };

  const handleOpenDocument = (pass: TripPass) => {
    if (!pass.documentUrl) return;
    if (isImageDocumentUrl(pass.documentUrl)) {
      setLightboxImgUrl(pass.documentUrl);
    } else {
      window.open(pass.documentUrl, "_blank", "noopener,noreferrer");
    }
  };

  return (
    <div className="flex flex-col gap-4">
      {/* Cabecera con botón volver y título */}
      <header className="flex flex-col gap-2 pt-1">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => navigate(-1)}
            className="inline-flex min-h-[38px] items-center gap-0.5 rounded-full bg-[var(--hig-fill)] pr-3 pl-2 text-[14px] font-semibold text-[var(--hig-accent)] active:scale-95"
          >
            <ChevronLeft className="h-4 w-4 stroke-[2.5]" />
            <span>Volver</span>
          </button>

          <button
            type="button"
            onClick={() => navigate("/abrir-regalo")}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-full bg-[var(--hig-fill)] px-3 text-[13px] font-semibold text-[var(--hig-label-secondary)] active:scale-95"
          >
            <Gift className="h-3.5 w-3.5 text-[var(--hig-accent)]" />
            <span>Ver sorpresa</span>
          </button>
        </div>

        <div>
          <p className="text-[12px] font-semibold tracking-wider text-[var(--hig-label-secondary)] uppercase">
            Cartera de viaje
          </p>
          <h1 className="text-[32px] leading-tight font-bold tracking-tight text-[var(--hig-label)]">
            Viaje a Rumanía
          </h1>
        </div>
      </header>

      {/* Resumen del itinerario */}
      <section
        className="hig-card relative overflow-hidden p-4"
        style={{
          backgroundImage:
            "linear-gradient(135deg, rgba(200, 30, 43, 0.12), rgba(212, 175, 55, 0.16))",
        }}
      >
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="text-[12px] font-bold tracking-wider text-[var(--hig-label-secondary)] uppercase">
              Angel & Lily · 4 tramos
            </p>
            <p className="mt-0.5 text-[16px] font-bold text-[var(--hig-label)]">
              Zaragoza ⇄ Madrid ⇄ Bucarest
            </p>
            <p className="tabular-nums mt-0.5 text-[13px] text-[var(--hig-label-secondary)]">
              28 dic 2026 – 7 ene 2027
            </p>
          </div>
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[14px] bg-[var(--hig-surface)]/85 text-[var(--hig-accent)] shadow-xs">
            <Plane className="h-5 w-5" />
          </span>
        </div>
      </section>

      {/* Tarjetas por tramo estilo Apple Wallet */}
      {isLoading ? (
        <div className="flex flex-col gap-3">
          {[1, 2, 3].map((k) => (
            <div key={k} className="hig-card flex flex-col gap-3 p-4">
              <div className="h-6 w-36 animate-pulse rounded bg-[var(--hig-fill)]" />
              <div className="h-14 w-full animate-pulse rounded-xl bg-[var(--hig-fill-subtle)]" />
              <div className="h-11 w-full animate-pulse rounded-xl bg-[var(--hig-fill-subtle)]" />
            </div>
          ))}
        </div>
      ) : passes.length === 0 ? (
        <section className="hig-card flex flex-col items-center gap-2 px-5 py-10 text-center">
          <Plane className="h-7 w-7 text-[var(--hig-accent)]" />
          <h2 className="text-[17px] font-bold text-[var(--hig-label)]">
            Sin tramos cargados todavía
          </h2>
          <p className="max-w-[260px] text-[14px] text-[var(--hig-label-secondary)]">
            Los billetes y tarjetas Apple Wallet aparecerán aquí en cuanto estén disponibles.
          </p>
        </section>
      ) : (
        <div className="flex flex-col gap-4">
          {passes.map((pass) => {
            const isTrain = pass.transportType === "train";
            const hasFiles = Boolean(pass.documentUrl || pass.pkpassUrl);
            const showLockedNotice = pass.isLocked && !hasFiles;
            const headerGradient = isTrain
              ? "linear-gradient(135deg, #B91C1C 0%, #DC2626 100%)"
              : "linear-gradient(135deg, #C6007E 0%, #4F46E5 100%)";

            return (
              <article
                key={String(pass.id)}
                className="hig-card overflow-hidden shadow-md"
              >
                {/* Banda superior estilo Apple Wallet Pass */}
                <div
                  className="flex items-center justify-between gap-2 px-4 py-3 text-white"
                  style={{ background: headerGradient }}
                >
                  <div className="flex items-center gap-2">
                    {isTrain ? (
                      <TrainFront className="h-4 w-4 shrink-0" />
                    ) : (
                      <Plane className="h-4 w-4 shrink-0" />
                    )}
                    <span className="text-[13px] font-bold tracking-wide">
                      {pass.title}
                    </span>
                  </div>

                  <span className="rounded-full bg-black/25 px-2.5 py-0.5 text-[11px] font-bold uppercase">
                    {pass.carrier}
                  </span>
                </div>

                {/* Ruta ZAZ → MAD / MAD → OTP */}
                <div className="px-4 pt-4 pb-3">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <p className="tabular-nums text-[26px] leading-none font-extrabold tracking-tight text-[var(--hig-label)]">
                        {pass.originCode}
                      </p>
                      <p className="mt-1 text-[12px] text-[var(--hig-label-secondary)]">
                        {pass.originCity}
                      </p>
                    </div>

                    <div className="flex flex-1 flex-col items-center px-2">
                      <div className="flex w-full items-center gap-1.5 text-[var(--hig-label-tertiary)]">
                        <span className="h-[1.5px] flex-1 bg-[var(--hig-separator)]" />
                        <ArrowRight className="h-4 w-4 shrink-0 text-[var(--hig-accent)]" />
                        <span className="h-[1.5px] flex-1 bg-[var(--hig-separator)]" />
                      </div>
                      {pass.departure_date && (
                        <span className="tabular-nums mt-1 text-[11px] font-semibold text-[var(--hig-label-secondary)]">
                          {pass.departure_date}
                        </span>
                      )}
                    </div>

                    <div className="text-right">
                      <p className="tabular-nums text-[26px] leading-none font-extrabold tracking-tight text-[var(--hig-label)]">
                        {pass.destinationCode}
                      </p>
                      <p className="mt-1 text-[12px] text-[var(--hig-label-secondary)]">
                        {pass.destinationCity}
                      </p>
                    </div>
                  </div>
                </div>

                {/* Línea perforada */}
                <div className="border-t border-dashed border-[var(--hig-separator)] mx-4" />

                {/* Metadatos: horario, localizador, coche/asiento, notas */}
                <div className="flex flex-col gap-3 px-4 py-3.5">
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <p className="text-[10px] font-bold tracking-wider text-[var(--hig-label-tertiary)] uppercase">
                        Horario
                      </p>
                      <p className="tabular-nums mt-0.5 text-[14px] font-semibold text-[var(--hig-label)]">
                        {pass.departure_time
                          ? pass.arrival_time
                            ? `${pass.departure_time} → ${pass.arrival_time}`
                            : pass.departure_time
                          : "Por confirmar"}
                      </p>
                    </div>

                    <div className="text-right">
                      <p className="text-[10px] font-bold tracking-wider text-[var(--hig-label-tertiary)] uppercase">
                        Localizador
                      </p>
                      {pass.ref_code.trim() ? (
                        <button
                          type="button"
                          onClick={() => handleCopyLocator(pass.ref_code.trim())}
                          className="tabular-nums mt-0.5 inline-flex items-center gap-1 rounded-md bg-[var(--hig-fill-subtle)] px-2 py-0.5 font-mono text-[13px] font-bold text-[var(--hig-accent)] active:scale-95"
                          aria-label={`Copiar localizador ${pass.ref_code.trim()}`}
                        >
                          <span>{pass.ref_code.trim()}</span>
                          <Copy className="h-3 w-3" />
                        </button>
                      ) : (
                        <p className="mt-0.5 text-[14px] text-[var(--hig-label-tertiary)]">
                          —
                        </p>
                      )}
                    </div>
                  </div>

                  {pass.details.trim() && (
                    <div className="rounded-[12px] bg-[var(--hig-fill-subtle)] px-3 py-2 text-[13px] leading-snug text-[var(--hig-label-secondary)]">
                      <p className="m-0 whitespace-pre-line">{pass.details.trim()}</p>
                    </div>
                  )}

                  {/* Estado bloqueado (si is_locked y no hay archivos aún) */}
                  {showLockedNotice && (
                    <div className="flex items-center gap-2 rounded-[12px] border border-[var(--hig-border)] bg-[var(--hig-fill-subtle)] px-3.5 py-2.5 text-[13px] font-medium text-[var(--hig-label-secondary)]">
                      <Lock className="h-4 w-4 shrink-0 text-[var(--hig-label-tertiary)]" />
                      <span>{pass.unlockNote}</span>
                    </div>
                  )}

                  {/* Botones de billete y Apple Wallet */}
                  {hasFiles && (
                    <div className="flex flex-col gap-2 pt-0.5">
                      {pass.pkpassUrl && (
                        <a
                          href={pass.pkpassUrl}
                          className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-[13px] border border-white/20 bg-black px-4 text-[15px] font-semibold text-white shadow-sm transition active:scale-[0.985]"
                        >
                          <Wallet className="h-4 w-4 shrink-0" />
                          <span>Añadir a Apple Wallet</span>
                        </a>
                      )}

                      {pass.documentUrl && (
                        <button
                          type="button"
                          onClick={() => handleOpenDocument(pass)}
                          className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-[13px] bg-[var(--hig-accent-soft)] px-4 text-[14px] font-semibold text-[var(--hig-accent)] transition active:scale-[0.985]"
                        >
                          {isImageDocumentUrl(pass.documentUrl) ? (
                            <Eye className="h-4 w-4 shrink-0" />
                          ) : (
                            <FileText className="h-4 w-4 shrink-0" />
                          )}
                          <span>Ver billete</span>
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Visor de imagen de billete con Zoom */}
      <Lightbox
        open={Boolean(lightboxImgUrl)}
        close={() => setLightboxImgUrl(null)}
        slides={lightboxImgUrl ? [{ src: lightboxImgUrl }] : []}
        plugins={[Zoom]}
        styles={{
          root: { "--yarl__portal_zindex": 800 },
          container: { backgroundColor: "rgba(0, 0, 0, 0.96)" },
        }}
        zoom={{
          maxZoomPixelRatio: 3,
          doubleClickMaxStops: 1,
          doubleClickDelay: 300,
        }}
      />
    </div>
  );
}

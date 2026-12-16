import { useState } from "react";
import { Link } from "react-router-dom";
import { Check, Gift } from "lucide-react";
import { toast } from "sonner";
import { useAppSettings } from "../hooks/useAppSettings";
import { useStatusBarColor } from "../hooks/useStatusBarColor";

/**
 * Ruta pública del QR (`#/sorpresa`, sin login).
 * Estética Apple minimalista sobre `#000000` puro: activa el regalo en Supabase
 * para que Lily lo descubra en pantalla completa dentro de la PWA instalada.
 */
export function SorpresaPage() {
  const { settings, updateSettings, isUpdating } = useAppSettings();
  const [justUnlocked, setJustUnlocked] = useState(false);

  // Sincroniza barra de estado iOS con fondo negro puro
  useStatusBarColor("#000000", "dark");

  const isUnlocked = settings.gift_unlocked || justUnlocked;

  const handleUnlock = async () => {
    try {
      await updateSettings({ gift_unlocked: true });
      setJustUnlocked(true);
      try {
        navigator.vibrate?.([20, 30, 40]);
      } catch {}
    } catch {
      toast.error("No se pudo desbloquear ahora. Inténtalo de nuevo.");
    }
  };

  return (
    <div
      className="fixed inset-0 h-[100dvh] w-screen flex flex-col items-center justify-center overflow-hidden bg-black px-6 text-white"
      style={{
        paddingTop: "calc(24px + env(safe-area-inset-top, 0px))",
        paddingBottom: "calc(28px + env(safe-area-inset-bottom, 0px))",
      }}
    >
      <div className="flex w-full max-w-[360px] flex-col items-center text-center">
        {!isUnlocked ? (
          <div className="flex w-full flex-col items-center gap-7">
            {/* Icono de regalo en cristal translúcido */}
            <div className="flex h-20 w-20 items-center justify-center rounded-[24px] border border-white/12 bg-white/[0.07] backdrop-blur-xl">
              <Gift className="h-9 w-9 text-white/90 stroke-[1.6]" />
            </div>

            <div className="flex flex-col gap-2">
              <h1 className="text-[32px] leading-tight font-semibold tracking-tight text-white">
                Para Lily
              </h1>
              <p className="text-[15px] leading-relaxed text-white/55">
                Toca abajo para activar tu sorpresa en Home OS.
              </p>
            </div>

            <button
              type="button"
              disabled={isUpdating}
              onClick={handleUnlock}
              className="mt-2 min-h-[54px] w-full rounded-2xl bg-white px-5 text-[16px] font-semibold text-black transition active:scale-[0.98] disabled:opacity-55"
            >
              {isUpdating ? "Desbloqueando…" : "Desbloquear regalo en Home OS"}
            </button>
          </div>
        ) : (
          <div className="animate-gift-reveal flex w-full flex-col items-center gap-6">
            {/* Check minimalista Apple */}
            <div className="flex h-20 w-20 items-center justify-center rounded-full border border-white/15 bg-white/[0.08] backdrop-blur-xl">
              <Check className="h-9 w-9 text-white stroke-[2.2]" />
            </div>

            <div className="flex flex-col gap-2">
              <h1 className="text-[28px] leading-tight font-semibold tracking-tight text-white">
                Regalo desbloqueado
              </h1>
              <p className="mx-auto max-w-[280px] text-[15px] leading-relaxed text-white/65">
                Abre Home OS en tu pantalla de inicio para descubrirlo.
              </p>
            </div>

            <Link
              to="/"
              className="mt-4 inline-flex min-h-[44px] items-center justify-center px-4 text-[14px] font-medium text-white/45 transition active:text-white/80"
            >
              ¿Ya estás en Home OS? Ir a Hoy
            </Link>
          </div>
        )}
      </div>
    </div>
  );
}

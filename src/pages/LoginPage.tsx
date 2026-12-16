import { useState, type FormEvent } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { Eye, EyeOff, Lock, User } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "../context/AuthContext";
import { assetUrl, toPlayerKey, type PlayerKey } from "../lib/supabase";
import { WHATSAPP_FORGOT_PASSWORD_URL } from "../lib/constants";

const USERS: Record<
  PlayerKey,
  { label: string; initial: string; gradient: string; btnBg: string; ringClass: string }
> = {
  angel: {
    label: "Angel",
    initial: "A",
    gradient: "linear-gradient(135deg, #007AFF, #5AC8FA)",
    btnBg: "bg-[var(--hig-accent)]",
    ringClass: "border-[var(--hig-accent)] bg-[var(--hig-accent-soft)]",
  },
  lily: {
    label: "Lily",
    initial: "L",
    gradient: "linear-gradient(135deg, #FF2D55, #FF85A1)",
    btnBg: "bg-[var(--hig-pink)]",
    ringClass: "border-[var(--hig-pink)] bg-[var(--hig-pink-soft)]",
  },
};

export function sanitizeReturnRoute(raw: string | null): string {
  if (!raw) return "/";
  const trimmed = raw.trim();
  if (
    trimmed.startsWith("/") &&
    !trimmed.startsWith("//") &&
    !trimmed.startsWith("/login")
  ) {
    return trimmed;
  }
  return "/";
}

export function LoginPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { login, register } = useAuth();

  const returnTo = sanitizeReturnRoute(searchParams.get("return"));
  const [mode, setMode] = useState<"login" | "register">("login");
  const [username, setUsername] = useState("Angel");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const isRegister = mode === "register";
  const matchedKey: PlayerKey | null = toPlayerKey(username.trim());
  const activeCfg = USERS[matchedKey ?? "angel"];

  const handleSelectProfile = (key: PlayerKey) => {
    setUsername(USERS[key].label);
    setErrorMsg("");
  };

  const handleToggleMode = () => {
    setMode((prev) => (prev === "login" ? "register" : "login"));
    setPassword("");
    setShowPassword(false);
    setErrorMsg("");
  };

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const resolvedKey = toPlayerKey(username.trim());
    const trimmedPass = password.trim();

    if (!resolvedKey) {
      setErrorMsg("Escribe Angel o Lily en el campo de usuario.");
      return;
    }
    if (!trimmedPass) {
      setErrorMsg("Introduce tu contraseña.");
      return;
    }
    if (isRegister && trimmedPass.length < 3) {
      setErrorMsg("La palabra clave debe tener al menos 3 caracteres.");
      return;
    }

    setErrorMsg("");
    setSubmitting(true);
    try {
      if (isRegister) {
        await register(resolvedKey, trimmedPass);
        toast.success(`Cuenta de ${USERS[resolvedKey].label} creada`);
      } else {
        await login(resolvedKey, trimmedPass);
        toast.success(`Hola, ${USERS[resolvedKey].label}`);
      }
      navigate(returnTo, { replace: true });
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "Error al iniciar sesión.";
      setErrorMsg(msg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 flex flex-col items-center justify-center overflow-y-auto bg-[var(--hig-bg)] px-4"
      style={{
        paddingTop: "calc(24px + env(safe-area-inset-top, 0px))",
        paddingBottom: "calc(24px + env(safe-area-inset-bottom, 0px))",
      }}
    >
      <div className="flex w-full max-w-[400px] flex-col gap-6">
        {/* Cabecera centrada estilo Apple HIG */}
        <header className="flex flex-col items-center gap-2 text-center">
          <img
            src={assetUrl("icons/icon-192.png")}
            alt="Acasă OS"
            className="mb-1 h-[76px] w-[76px] rounded-[18px] border border-[var(--hig-border)] object-cover shadow-lg"
          />
          <h1 className="text-[28px] font-bold tracking-tight text-[var(--hig-label)]">
            {isRegister ? "Crear cuenta" : "Inicia sesión"}
          </h1>
          <p className="text-[15px] text-[var(--hig-label-secondary)]">
            {isRegister
              ? "Configura tu palabra clave para Acasă OS"
              : "¿Quién sos ud. 💙/💗?"}
          </p>
        </header>

        {/* Formulario real directo (100% compatible con Contraseñas de Apple / Face ID) */}
        <form
          method="post"
          onSubmit={handleSubmit}
          className="flex flex-col gap-4"
        >
          {/* Selector rápido Angel / Lily */}
          <div
            role="group"
            aria-label="Selector rápido de perfil"
            className="grid grid-cols-2 gap-2.5"
          >
            {(["angel", "lily"] as const).map((key) => {
              const cfg = USERS[key];
              const selected = matchedKey === key;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => handleSelectProfile(key)}
                  aria-pressed={selected}
                  className={`flex min-h-[60px] items-center gap-3 rounded-[16px] border px-3.5 py-2.5 text-left transition active:scale-[0.98] ${
                    selected
                      ? `${cfg.ringClass} shadow-xs`
                      : "border-[var(--hig-border)] bg-[var(--hig-surface)]"
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-[16px] font-bold text-white shadow-xs"
                    style={{ background: cfg.gradient }}
                  >
                    {cfg.initial}
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate text-[16px] font-semibold text-[var(--hig-label)]">
                      {cfg.label}
                    </span>
                    <span className="block text-[11px] text-[var(--hig-label-secondary)]">
                      {selected ? "Seleccionado" : "Tocar"}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>

          {/* Tarjeta Inset Grouped con campos reales username + password */}
          <div className="hig-card divide-y divide-[var(--hig-separator)] overflow-hidden">
            {/* Usuario (visible, nunca display:none para iCloud Keychain / Face ID) */}
            <div className="flex min-h-[54px] items-center gap-3 px-4">
              <label
                htmlFor="username"
                className="flex shrink-0 items-center gap-2 text-[14px] font-medium text-[var(--hig-label-secondary)]"
              >
                <User className="h-4 w-4 text-[var(--hig-label-tertiary)]" />
                <span className="sr-only">Usuario</span>
              </label>
              <input
                id="username"
                name="username"
                type="text"
                value={username}
                onChange={(e) => {
                  setUsername(e.target.value);
                  if (errorMsg) setErrorMsg("");
                }}
                placeholder="Angel o Lily"
                autoComplete="username"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                required
                className="min-h-[48px] w-full border-0 bg-transparent text-[16px] font-medium text-[var(--hig-label)] placeholder:text-[var(--hig-label-tertiary)] caret-[var(--hig-accent)] outline-none ring-0 focus:outline-none focus:ring-0 focus-visible:outline-none"
              />
            </div>

            {/* Contraseña */}
            <div className="flex min-h-[54px] items-center gap-3 pr-1.5 pl-4">
              <label
                htmlFor="password"
                className="flex shrink-0 items-center gap-2 text-[14px] font-medium text-[var(--hig-label-secondary)]"
              >
                <Lock className="h-4 w-4 text-[var(--hig-label-tertiary)]" />
                <span className="sr-only">Contraseña</span>
              </label>
              <input
                id="password"
                name="password"
                type={showPassword ? "text" : "password"}
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  if (errorMsg) setErrorMsg("");
                }}
                placeholder={
                  isRegister ? "Elige tu palabra clave…" : "Contraseña"
                }
                autoComplete={isRegister ? "new-password" : "current-password"}
                enterKeyHint={isRegister ? "done" : "go"}
                required
                className="min-h-[48px] w-full border-0 bg-transparent text-[16px] text-[var(--hig-label)] placeholder:text-[var(--hig-label-tertiary)] caret-[var(--hig-accent)] outline-none ring-0 focus:outline-none focus:ring-0 focus-visible:outline-none"
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                aria-label={
                  showPassword ? "Ocultar contraseña" : "Mostrar contraseña"
                }
                className="flex h-[44px] w-[44px] shrink-0 items-center justify-center rounded-full text-[var(--hig-label-secondary)] active:bg-[var(--hig-fill-subtle)]"
              >
                {showPassword ? (
                  <EyeOff className="h-5 w-5" />
                ) : (
                  <Eye className="h-5 w-5" />
                )}
              </button>
            </div>
          </div>

          {errorMsg && (
            <p
              className="px-1 text-center text-[13px] font-semibold text-[var(--hig-red)]"
              role="alert"
            >
              {errorMsg}
            </p>
          )}

          {/* Botón submit principal */}
          <button
            type="submit"
            disabled={submitting}
            className={`min-h-[52px] w-full rounded-[14px] px-4 text-[16px] font-semibold text-white shadow-sm transition active:scale-[0.985] disabled:opacity-55 ${activeCfg.btnBg}`}
          >
            {submitting
              ? isRegister
                ? "Creando cuenta…"
                : "Entrando…"
              : isRegister
              ? "Crear cuenta"
              : "Entrar"}
          </button>
        </form>

        {/* Enlaces secundarios discretos */}
        <footer className="flex flex-col items-center gap-2.5 text-center">
          <p className="text-[13px] text-[var(--hig-label-secondary)]">
            {isRegister ? "¿Ya tienes cuenta? " : "¿No tienes cuenta? "}
            <button
              type="button"
              onClick={handleToggleMode}
              className="font-semibold text-[var(--hig-accent)]"
            >
              {isRegister ? "Inicia sesión" : "Crear cuenta"}
            </button>
          </p>

          {!isRegister && (
            <a
              href={WHATSAPP_FORGOT_PASSWORD_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="text-[13px] font-semibold text-[var(--hig-accent)]"
            >
              ¿Olvidaste la contraseña?
            </a>
          )}
        </footer>
      </div>
    </div>
  );
}

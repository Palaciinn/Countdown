import {
  createContext,
  useCallback,
  useContext,
  useState,
  type ReactNode,
} from "react";
import {
  supabase,
  toDbPlayerName,
  toPlayerKey,
  type PlayerDbName,
  type PlayerKey,
} from "../lib/supabase";

const SESSION_KEY = "playerSession";
export const SESSION_WINDOW_MS = 30 * 24 * 60 * 60 * 1000; // 30 días

interface StoredSession {
  name: PlayerKey;
  expiresAt: number;
}

interface AuthContextValue {
  playerKey: PlayerKey | null;
  playerDbName: PlayerDbName | null;
  isAuthenticated: boolean;
  login: (name: PlayerKey, passphrase: string) => Promise<void>;
  register: (name: PlayerKey, passphrase: string) => Promise<void>;
  logout: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

async function sha256Hex(str: string): Promise<string> {
  const data = new TextEncoder().encode(str);
  const hashBuffer = await crypto.subtle.digest("SHA-256", data);
  return [...new Uint8Array(hashBuffer)]
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

async function deriveHash(name: string, passphrase: string): Promise<string> {
  return sha256Hex(`${name.toLowerCase()}:${passphrase}`);
}

function readStoredSession(): PlayerKey | null {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredSession>;
    const key = toPlayerKey(parsed.name);
    if (!key || !parsed.expiresAt) return null;
    if (Date.now() >= parsed.expiresAt) {
      localStorage.removeItem(SESSION_KEY);
      return null;
    }
    return key;
  } catch {
    return null;
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [playerKey, setPlayerKey] = useState<PlayerKey | null>(readStoredSession);

  const persistSession = useCallback((name: PlayerKey) => {
    const expiresAt = Date.now() + SESSION_WINDOW_MS;
    try {
      localStorage.setItem(SESSION_KEY, JSON.stringify({ name, expiresAt }));
    } catch {}
    setPlayerKey(name);
  }, []);

  const login = useCallback(
    async (name: PlayerKey, passphrase: string) => {
      const n = toPlayerKey(name);
      if (!n) throw new Error("Usuario inválido. Usa Angel o Lily.");

      const inputHash = await deriveHash(n, passphrase);
      const { data, error } = await supabase
        .from("players")
        .select("secret_hash")
        .eq("name", n)
        .maybeSingle();

      if (error) throw error;
      if (!data) throw new Error("Usuario no encontrado. ¿Te has registrado?");
      if (data.secret_hash !== inputHash) {
        throw new Error("Palabra clave incorrecta.");
      }

      persistSession(n);
    },
    [persistSession]
  );

  const register = useCallback(
    async (name: PlayerKey, passphrase: string) => {
      const n = toPlayerKey(name);
      if (!n) throw new Error("Debes elegir Angel o Lily.");
      if (!passphrase || passphrase.length < 3) {
        throw new Error("La palabra clave debe tener al menos 3 caracteres.");
      }

      const { data: existing, error: selErr } = await supabase
        .from("players")
        .select("id")
        .eq("name", n)
        .maybeSingle();
      if (selErr) throw selErr;
      if (existing) throw new Error("Ese usuario ya está registrado.");

      const secret_hash = await deriveHash(n, passphrase);
      const { error } = await supabase
        .from("players")
        .insert({ name: n, secret_hash });
      if (error) throw error;

      persistSession(n);
    },
    [persistSession]
  );

  const logout = useCallback(() => {
    try {
      localStorage.removeItem(SESSION_KEY);
    } catch {}
    setPlayerKey(null);
  }, []);

  return (
    <AuthContext.Provider
      value={{
        playerKey,
        playerDbName: toDbPlayerName(playerKey),
        isAuthenticated: playerKey !== null,
        login,
        register,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth debe usarse dentro de AuthProvider");
  return ctx;
}

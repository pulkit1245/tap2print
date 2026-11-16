import type { LoginRequest, RegisterRequest, UserSummary } from "@tap2print/shared";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode
} from "react";
import { api, tokens } from "@/lib/api";

type AuthStatus = "loading" | "anonymous" | "authenticated";

interface AuthContextValue {
  readonly status: AuthStatus;
  readonly user: UserSummary | null;
  readonly login: (body: LoginRequest) => Promise<void>;
  readonly register: (body: RegisterRequest) => Promise<void>;
  readonly logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<AuthStatus>(() =>
    tokens.hasRefreshToken() ? "loading" : "anonymous"
  );
  const [user, setUser] = useState<UserSummary | null>(null);

  useEffect(() => {
    const unsubscribe = tokens.subscribe((session) => {
      if (session?.user) {
        setUser(session.user);
        setStatus("authenticated");
      } else {
        setUser(null);
        setStatus("anonymous");
      }
    });
    if (tokens.hasRefreshToken()) {
      void tokens.refresh().then((ok) => {
        if (!ok) {
          setStatus("anonymous");
        }
      });
    }
    return unsubscribe;
  }, []);

  const login = useCallback(async (body: LoginRequest) => {
    const session = await api.auth.login(body);
    setUser(session.user);
    setStatus("authenticated");
  }, []);

  const register = useCallback(async (body: RegisterRequest) => {
    const session = await api.auth.register(body);
    setUser(session.user);
    setStatus("authenticated");
  }, []);

  const logout = useCallback(async () => {
    await api.auth.logout();
    setUser(null);
    setStatus("anonymous");
  }, []);

  const value = useMemo(
    () => ({ status, user, login, register, logout }),
    [status, user, login, register, logout]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAuth(): AuthContextValue {
  const value = useContext(AuthContext);
  if (!value) {
    throw new Error("useAuth must be used inside AuthProvider");
  }
  return value;
}

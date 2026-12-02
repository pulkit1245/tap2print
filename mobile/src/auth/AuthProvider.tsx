import type {
  LoginRequest,
  RegisterRequest,
  UserSummary
} from "@tap2print/shared";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode
} from "react";
import { api, storageReady, tokens } from "@/api/client";

export type AuthStatus = "loading" | "anonymous" | "authenticated";

interface AuthContextValue {
  readonly status: AuthStatus;
  readonly user: UserSummary | null;
  readonly login: (body: LoginRequest) => Promise<void>;
  readonly register: (body: RegisterRequest) => Promise<void>;
  readonly logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<AuthStatus>("loading");
  const [user, setUser] = useState<UserSummary | null>(null);

  useEffect(() => {
    let active = true;
    const unsubscribe = tokens.subscribe((session) => {
      if (session?.user) {
        setUser(session.user);
        setStatus("authenticated");
      } else {
        setUser(null);
        setStatus("anonymous");
      }
    });

    void storageReady.then(async () => {
      if (!active) return;
      if (!tokens.hasRefreshToken()) {
        setStatus("anonymous");
        return;
      }
      const refreshed = await tokens.refresh();
      if (active && !refreshed) {
        setStatus("anonymous");
      }
    });

    return () => {
      active = false;
      unsubscribe();
    };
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

export function useAuth(): AuthContextValue {
  const value = useContext(AuthContext);
  if (!value) {
    throw new Error("useAuth must be used inside AuthProvider");
  }
  return value;
}

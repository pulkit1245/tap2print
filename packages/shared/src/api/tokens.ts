import type { AuthResponse } from "./models";

export interface RefreshStorage {
  read(): string | null;
  write(token: string): void;
  clear(): void;
}

export type RefreshSession = (refreshToken: string) => Promise<AuthResponse>;

export interface TokenManagerOptions {
  readonly storage: RefreshStorage;
  readonly refresh: RefreshSession;
  readonly now?: () => number;
  readonly onSession?: (session: AuthResponse | null) => void;
}

/**
 * Holds the access token in memory only, persists the refresh token through an
 * injected storage adapter, and guarantees at most one refresh request is in
 * flight. A successful refresh rotates both tokens atomically.
 */
export class TokenManager {
  private accessToken: string | null = null;
  private accessExpiresAt = 0;
  private inFlight: Promise<boolean> | null = null;
  private readonly listeners = new Set<(session: AuthResponse | null) => void>();
  private readonly now: () => number;

  constructor(private readonly options: TokenManagerOptions) {
    this.now = options.now ?? (() => Date.now());
  }

  getAccessToken(): string | null {
    return this.accessToken;
  }

  getRefreshToken(): string | null {
    return this.options.storage.read();
  }

  hasRefreshToken(): boolean {
    return Boolean(this.options.storage.read());
  }

  isAccessTokenFresh(skewSeconds = 0): boolean {
    return this.accessToken !== null && this.accessExpiresAt - skewSeconds * 1000 > this.now();
  }

  setSession(session: AuthResponse): void {
    this.accessToken = session.accessToken ?? null;
    const ttl = typeof session.expiresInSeconds === "number" ? session.expiresInSeconds : 0;
    this.accessExpiresAt = this.now() + Math.max(0, ttl) * 1000;
    if (session.refreshToken) {
      this.options.storage.write(session.refreshToken);
    }
    this.emit(session);
  }

  clear(): void {
    this.accessToken = null;
    this.accessExpiresAt = 0;
    this.options.storage.clear();
    this.emit(null);
  }

  subscribe(listener: (session: AuthResponse | null) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  /**
   * Refreshes once; concurrent callers share the same promise. Resolves `false`
   * when there is no refresh token or the server rejects it.
   */
  refresh(): Promise<boolean> {
    if (this.inFlight) {
      return this.inFlight;
    }
    const refreshToken = this.options.storage.read();
    if (!refreshToken) {
      this.clear();
      return Promise.resolve(false);
    }
    const run = this.options
      .refresh(refreshToken)
      .then((session) => {
        this.setSession(session);
        return true;
      })
      .catch(() => {
        this.clear();
        return false;
      })
      .finally(() => {
        this.inFlight = null;
      });
    this.inFlight = run;
    return run;
  }

  private emit(session: AuthResponse | null): void {
    this.options.onSession?.(session);
    for (const listener of this.listeners) {
      listener(session);
    }
  }
}

/** In-memory refresh storage for tests and non-persistent clients. */
export class MemoryRefreshStorage implements RefreshStorage {
  private token: string | null = null;

  read(): string | null {
    return this.token;
  }

  write(token: string): void {
    this.token = token;
  }

  clear(): void {
    this.token = null;
  }
}

/** Browser storage adapter. Only ever stores the refresh token. */
export class WebRefreshStorage implements RefreshStorage {
  constructor(private readonly key = "tap2print.refreshToken") {}

  read(): string | null {
    try {
      return window.localStorage.getItem(this.key);
    } catch {
      return null;
    }
  }

  write(token: string): void {
    try {
      window.localStorage.setItem(this.key, token);
    } catch {
      // Storage may be unavailable in private browsing; the session stays in memory.
    }
  }

  clear(): void {
    try {
      window.localStorage.removeItem(this.key);
    } catch {
      // Ignore unavailable storage.
    }
  }
}

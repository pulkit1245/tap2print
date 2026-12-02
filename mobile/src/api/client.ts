import {
  createApiClient,
  createTokenManager,
  type RefreshStorage
} from "@tap2print/shared";
import * as SecureStore from "expo-secure-store";
import { API_BASE_URL } from "@/config";

const REFRESH_TOKEN_KEY = "tap2print.refreshToken";

/**
 * SecureStore is async, but TokenManager needs a synchronous read. The token is
 * mirrored in memory and hydrated once during startup; writes are persisted in
 * the background. Only the refresh token is ever persisted.
 */
export class SecureRefreshStorage implements RefreshStorage {
  private token: string | null = null;

  async hydrate(): Promise<void> {
    try {
      this.token = await SecureStore.getItemAsync(REFRESH_TOKEN_KEY);
    } catch {
      this.token = null;
    }
  }

  read(): string | null {
    return this.token;
  }

  write(token: string): void {
    this.token = token;
    void SecureStore.setItemAsync(REFRESH_TOKEN_KEY, token).catch(() => undefined);
  }

  clear(): void {
    this.token = null;
    void SecureStore.deleteItemAsync(REFRESH_TOKEN_KEY).catch(() => undefined);
  }
}

export const refreshStorage = new SecureRefreshStorage();

/** Resolves once the refresh token has been loaded from SecureStore. */
export const storageReady = refreshStorage.hydrate();

export const tokens = createTokenManager({
  baseUrl: API_BASE_URL,
  storage: refreshStorage
});

export const api = createApiClient({ baseUrl: API_BASE_URL, tokens });

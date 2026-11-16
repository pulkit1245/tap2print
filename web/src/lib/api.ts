import {
  createApiClient,
  createTokenManager,
  WebRefreshStorage
} from "@tap2print/shared";
import { API_BASE_URL } from "@/config";

/**
 * One token manager per tab. The access token lives only in this module's
 * memory; the refresh token is the only value written to storage.
 */
const refreshStorage = new WebRefreshStorage();

export const tokens = createTokenManager({
  baseUrl: API_BASE_URL,
  storage: refreshStorage
});

export const api = createApiClient({ baseUrl: API_BASE_URL, tokens });

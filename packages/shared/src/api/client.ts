import createClient, { type Client } from "openapi-fetch";
import type { paths } from "./schema";
import { ApiError, isApiError, toApiError } from "./errors";
import type {
  AuthResponse,
  ClaimResponse,
  CreateShopRequest,
  CreateWalkInJobRequest,
  DeviceResponse,
  DownloadAuthorizationResponse,
  FailureReason,
  JobStatus,
  LoginRequest,
  MarkPaidRequest,
  PageResponse,
  PaymentMethod,
  UpiIntentResponse,
  PickupVerificationResponse,
  PrintAttemptResponse,
  PrintingJobResponse,
  PublicQrInfoResponse,
  PublicTrackingResponse,
  PublicUploadCompleteResponse,
  PublicUploadCreatedResponse,
  PublicUploadRequest,
  QrSessionCreatedResponse,
  ReceiptResponse,
  RegisterDeviceRequest,
  RegisterRequest,
  Role,
  ShopEventResponse,
  ShopMemberResponse,
  ShopResponse,
  ShopSettingsResponse,
  UpdateShopSettingsRequest,
  UserSummary,
  WalkInJobCreatedResponse
} from "./models";
import { TokenManager, type RefreshSession, type RefreshStorage } from "./tokens";

type ApiClient = Client<paths>;

export interface CreateTokenManagerOptions {
  readonly baseUrl: string;
  readonly storage: RefreshStorage;
  readonly onSession?: (session: AuthResponse | null) => void;
  readonly fetchImpl?: typeof fetch;
}

/** Builds the refresh call used by {@link TokenManager}; never stores tokens anywhere else. */
export function createTokenManager(options: CreateTokenManagerOptions): TokenManager {
  const base = trimBase(options.baseUrl);
  const fetchImpl = options.fetchImpl ?? globalThis.fetch;
  const refresh: RefreshSession = async (refreshToken) => {
    const response = await fetchImpl(`${base}/api/v1/auth/refresh`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ refreshToken })
    });
    if (!response.ok) {
      throw await toApiError(response);
    }
    return (await response.json()) as AuthResponse;
  };
  const managerOptions = options.onSession
    ? { storage: options.storage, refresh, onSession: options.onSession }
    : { storage: options.storage, refresh };
  return new TokenManager(managerOptions);
}

export interface CreateApiClientOptions {
  readonly baseUrl: string;
  readonly tokens: TokenManager;
  readonly fetchImpl?: typeof fetch;
}

export interface Tap2PrintApi {
  readonly baseUrl: string;
  readonly tokens: TokenManager;
  /** Authenticated fetch with single-flight refresh + one retry; used by the SSE stream. */
  readonly fetch: typeof fetch;
  readonly raw: ApiClient;
  readonly auth: {
    login(body: LoginRequest): Promise<AuthResponse>;
    register(body: RegisterRequest): Promise<AuthResponse>;
    logout(): Promise<void>;
    me(): Promise<UserSummary>;
  };
  readonly shops: {
    create(body: CreateShopRequest): Promise<ShopResponse>;
    mine(): Promise<PageResponse<ShopResponse>>;
    get(id: string): Promise<ShopResponse>;
    updateSettings(id: string, body: UpdateShopSettingsRequest): Promise<ShopSettingsResponse>;
    addMember(id: string, email: string): Promise<ShopMemberResponse>;
    removeMember(id: string, userId: string): Promise<void>;
  };
  readonly devices: {
    register(shopId: string, body: RegisterDeviceRequest): Promise<DeviceResponse>;
    list(shopId: string): Promise<PageResponse<DeviceResponse>>;
    heartbeat(id: string): Promise<DeviceResponse>;
    revoke(shopId: string, deviceId: string): Promise<void>;
  };
  readonly qr: {
    create(shopId: string): Promise<QrSessionCreatedResponse>;
    revoke(shopId: string, sessionId: string): Promise<void>;
  };
  readonly jobs: {
    createWalkIn(
      shopId: string,
      body: CreateWalkInJobRequest,
      idempotencyKey: string
    ): Promise<WalkInJobCreatedResponse>;
    list(
      shopId: string,
      query?: { status?: JobStatus[]; page?: number; size?: number }
    ): Promise<PageResponse<PrintingJobResponse>>;
    get(id: string): Promise<PrintingJobResponse>;
    cancel(id: string): Promise<PrintingJobResponse>;
    requeue(id: string): Promise<PrintingJobResponse>;
    claim(id: string, deviceId: string): Promise<ClaimResponse>;
    downloadAuthorization(id: string, deviceId: string): Promise<DownloadAuthorizationResponse>;
    verifyPickup(id: string, code: string): Promise<PickupVerificationResponse>;
    markPaid(id: string, body: MarkPaidRequest): Promise<PrintingJobResponse>;
    resetPayment(id: string): Promise<PrintingJobResponse>;
  };
  readonly attempts: {
    complete(
      id: string,
      body: { printerLabel?: string },
      idempotencyKey: string
    ): Promise<ReceiptResponse>;
    fail(
      id: string,
      body: { reason: FailureReason; note?: string; requeue: boolean }
    ): Promise<PrintAttemptResponse>;
    extendLease(id: string, deviceId: string): Promise<ClaimResponse>;
    reprint(jobId: string, deviceId: string, idempotencyKey: string): Promise<PrintAttemptResponse>;
  };
  readonly receipts: {
    listForJob(jobId: string): Promise<PageResponse<ReceiptResponse>>;
    get(id: string): Promise<ReceiptResponse>;
    listForShop(
      shopId: string,
      query?: { from?: string; to?: string; page?: number; size?: number }
    ): Promise<PageResponse<ReceiptResponse>>;
  };
  readonly events: {
    list(shopId: string, since?: number): Promise<ShopEventResponse[]>;
  };
  readonly publicApi: {
    qrInfo(token: string): Promise<PublicQrInfoResponse>;
    createUpload(
      token: string,
      body: PublicUploadRequest,
      idempotencyKey: string
    ): Promise<PublicUploadCreatedResponse>;
    completeUpload(jobId: string, uploadToken: string): Promise<PublicUploadCompleteResponse>;
    track(trackingToken: string): Promise<PublicTrackingResponse>;
    deleteDocument(trackingToken: string): Promise<void>;
    selectPaymentMethod(
      trackingToken: string,
      method: PaymentMethod
    ): Promise<PublicTrackingResponse>;
    requestUpiIntent(trackingToken: string): Promise<UpiIntentResponse>;
    submitUpiPayment(
      trackingToken: string,
      reference?: string
    ): Promise<PublicTrackingResponse>;
  };
}

type FetchResult<T> = {
  data?: T;
  error?: unknown;
  response: Response;
};

function unwrap<T>(result: FetchResult<unknown>): T {
  if (result.response.ok) {
    return result.data as T;
  }
  const status = result.response.status;
  const body = result.error;
  if (body && typeof body === "object") {
    const record = body as Record<string, unknown>;
    const code = typeof record.code === "string" ? record.code : `HTTP_${status}`;
    const message =
      typeof record.message === "string" && record.message.length > 0
        ? record.message
        : result.response.statusText || "Request failed";
    const path = typeof record.path === "string" ? record.path : null;
    throw new ApiError(status, code, message, path);
  }
  throw new ApiError(status, `HTTP_${status}`, result.response.statusText || "Request failed");
}

function trimBase(baseUrl: string): string {
  return baseUrl.endsWith("/") ? baseUrl.slice(0, -1) : baseUrl;
}

function isAuthPath(url: string): boolean {
  try {
    return new URL(url, "http://localhost").pathname.startsWith("/api/v1/auth/");
  } catch {
    return false;
  }
}

function withBearer(headers: Headers, token: string | null): Headers {
  const next = new Headers(headers);
  if (token) {
    next.set("Authorization", `Bearer ${token}`);
  } else {
    next.delete("Authorization");
  }
  return next;
}

export function createApiClient(options: CreateApiClientOptions): Tap2PrintApi {
  const baseUrl = trimBase(options.baseUrl);
  const { tokens } = options;
  const baseFetch = options.fetchImpl ?? globalThis.fetch;

  const authFetch: typeof fetch = async (input, init) => {
    const request = input instanceof Request ? input : new Request(input, init);
    const first = new Request(request, {
      headers: withBearer(request.headers, tokens.getAccessToken())
    });
    const retrySource = first.clone();
    let response = await baseFetch(first);
    if (response.status !== 401 || isAuthPath(request.url) || request.headers.has("X-Retry")) {
      return response;
    }
    const refreshed = await tokens.refresh();
    if (!refreshed) {
      return response;
    }
    const headers = withBearer(retrySource.headers, tokens.getAccessToken());
    headers.set("X-Retry", "1");
    const retry = new Request(retrySource, { headers });
    response = await baseFetch(retry);
    return response;
  };

  const raw = createClient<paths>({ baseUrl, fetch: authFetch });

  return {
    baseUrl,
    tokens,
    fetch: authFetch,
    raw,
    auth: {
      async login(body) {
        const session = unwrap<AuthResponse>(await raw.POST("/api/v1/auth/login", { body }));
        tokens.setSession(session);
        return session;
      },
      async register(body) {
        const session = unwrap<AuthResponse>(await raw.POST("/api/v1/auth/register", { body }));
        tokens.setSession(session);
        return session;
      },
      async logout() {
        const refreshToken = tokens.getRefreshToken();
        if (refreshToken) {
          try {
            await raw.POST("/api/v1/auth/logout", { body: { refreshToken } });
          } catch (error) {
            if (!isApiError(error)) {
              throw error;
            }
          }
        }
        tokens.clear();
      },
      async me() {
        return unwrap<UserSummary>(await raw.GET("/api/v1/users/me"));
      }
    },
    shops: {
      async create(body) {
        return unwrap<ShopResponse>(await raw.POST("/api/v1/shops", { body }));
      },
      async mine() {
        return unwrap<PageResponse<ShopResponse>>(await raw.GET("/api/v1/shops/mine"));
      },
      async get(id) {
        return unwrap<ShopResponse>(
          await raw.GET("/api/v1/shops/{id}", { params: { path: { id } } })
        );
      },
      async updateSettings(id, body) {
        return unwrap<ShopSettingsResponse>(
          await raw.PATCH("/api/v1/shops/{id}/settings", { params: { path: { id } }, body })
        );
      },
      async addMember(id, email) {
        return unwrap<ShopMemberResponse>(
          await raw.POST("/api/v1/shops/{id}/members", {
            params: { path: { id } },
            body: { email }
          })
        );
      },
      async removeMember(id, userId) {
        unwrap<undefined>(
          await raw.DELETE("/api/v1/shops/{id}/members/{userId}", {
            params: { path: { id, userId } }
          })
        );
      }
    },
    devices: {
      async register(shopId, body) {
        return unwrap<DeviceResponse>(
          await raw.POST("/api/v1/shops/{id}/devices", {
            params: { path: { id: shopId } },
            body
          })
        );
      },
      async list(shopId) {
        return unwrap<PageResponse<DeviceResponse>>(
          await raw.GET("/api/v1/shops/{id}/devices", { params: { path: { id: shopId } } })
        );
      },
      async heartbeat(id) {
        return unwrap<DeviceResponse>(
          await raw.POST("/api/v1/devices/{id}/heartbeat", { params: { path: { id } } })
        );
      },
      async revoke(shopId, deviceId) {
        unwrap<undefined>(
          await raw.DELETE("/api/v1/shops/{id}/devices/{deviceId}", {
            params: { path: { id: shopId, deviceId } }
          })
        );
      }
    },
    qr: {
      async create(shopId) {
        return unwrap<QrSessionCreatedResponse>(
          await raw.POST("/api/v1/shops/{id}/qr-sessions", { params: { path: { id: shopId } } })
        );
      },
      async revoke(shopId, sessionId) {
        unwrap<undefined>(
          await raw.DELETE("/api/v1/shops/{id}/qr-sessions/{sessionId}", {
            params: { path: { id: shopId, sessionId } }
          })
        );
      }
    },
    jobs: {
      async createWalkIn(shopId, body, idempotencyKey) {
        return unwrap<WalkInJobCreatedResponse>(
          await raw.POST("/api/v1/shops/{id}/printing-jobs", {
            params: { path: { id: shopId } },
            body,
            headers: { "Idempotency-Key": idempotencyKey }
          })
        );
      },
      async list(shopId, query) {
        return unwrap<PageResponse<PrintingJobResponse>>(
          await raw.GET("/api/v1/shops/{id}/printing-jobs", {
            params: { path: { id: shopId }, query: query ?? {} }
          })
        );
      },
      async get(id) {
        return unwrap<PrintingJobResponse>(
          await raw.GET("/api/v1/printing-jobs/{id}", { params: { path: { id } } })
        );
      },
      async cancel(id) {
        return unwrap<PrintingJobResponse>(
          await raw.POST("/api/v1/printing-jobs/{id}/cancel", { params: { path: { id } } })
        );
      },
      async requeue(id) {
        return unwrap<PrintingJobResponse>(
          await raw.POST("/api/v1/printing-jobs/{id}/requeue", { params: { path: { id } } })
        );
      },
      async claim(id, deviceId) {
        return unwrap<ClaimResponse>(
          await raw.POST("/api/v1/printing-jobs/{id}/claim", {
            params: { path: { id } },
            body: { deviceId }
          })
        );
      },
      async downloadAuthorization(id, deviceId) {
        return unwrap<DownloadAuthorizationResponse>(
          await raw.POST("/api/v1/printing-jobs/{id}/download-authorization", {
            params: { path: { id } },
            body: { deviceId }
          })
        );
      },
      async verifyPickup(id, code) {
        return unwrap<PickupVerificationResponse>(
          await raw.POST("/api/v1/printing-jobs/{id}/verify-pickup", {
            params: { path: { id } },
            body: { code }
          })
        );
      },
      async markPaid(id, body) {
        return unwrap<PrintingJobResponse>(
          await raw.POST("/api/v1/printing-jobs/{id}/payment/mark-paid", {
            params: { path: { id } },
            body
          })
        );
      },
      async resetPayment(id) {
        return unwrap<PrintingJobResponse>(
          await raw.POST("/api/v1/printing-jobs/{id}/payment/reset", {
            params: { path: { id } }
          })
        );
      }
    },
    attempts: {
      async complete(id, body, idempotencyKey) {
        return unwrap<ReceiptResponse>(
          await raw.POST("/api/v1/print-attempts/{id}/complete", {
            params: { path: { id } },
            body,
            headers: { "Idempotency-Key": idempotencyKey }
          })
        );
      },
      async fail(id, body) {
        return unwrap<PrintAttemptResponse>(
          await raw.POST("/api/v1/print-attempts/{id}/fail", {
            params: { path: { id } },
            body
          })
        );
      },
      async extendLease(id, deviceId) {
        return unwrap<ClaimResponse>(
          await raw.POST("/api/v1/print-attempts/{id}/extend-lease", {
            params: { path: { id } },
            body: { deviceId }
          })
        );
      },
      async reprint(jobId, deviceId, idempotencyKey) {
        return unwrap<PrintAttemptResponse>(
          await raw.POST("/api/v1/printing-jobs/{id}/reprints", {
            params: { path: { id: jobId } },
            body: { deviceId },
            headers: { "Idempotency-Key": idempotencyKey }
          })
        );
      }
    },
    receipts: {
      async listForJob(jobId) {
        return unwrap<PageResponse<ReceiptResponse>>(
          await raw.GET("/api/v1/printing-jobs/{id}/receipts", {
            params: { path: { id: jobId } }
          })
        );
      },
      async get(id) {
        return unwrap<ReceiptResponse>(
          await raw.GET("/api/v1/receipts/{id}", { params: { path: { id } } })
        );
      },
      async listForShop(shopId, query) {
        return unwrap<PageResponse<ReceiptResponse>>(
          await raw.GET("/api/v1/shops/{id}/receipts", {
            params: { path: { id: shopId }, query: query ?? {} }
          })
        );
      }
    },
    events: {
      async list(shopId, since) {
        return unwrap<ShopEventResponse[]>(
          await raw.GET("/api/v1/shops/{id}/events", {
            params: { path: { id: shopId }, query: since === undefined ? {} : { since } }
          })
        );
      }
    },
    publicApi: {
      async qrInfo(token) {
        return unwrap<PublicQrInfoResponse>(
          await raw.GET("/api/v1/public/qr/{token}", { params: { path: { token } } })
        );
      },
      async createUpload(token, body, idempotencyKey) {
        return unwrap<PublicUploadCreatedResponse>(
          await raw.POST("/api/v1/public/qr/{token}/uploads", {
            params: { path: { token } },
            body,
            headers: { "Idempotency-Key": idempotencyKey }
          })
        );
      },
      async completeUpload(jobId, uploadToken) {
        return unwrap<PublicUploadCompleteResponse>(
          await raw.POST("/api/v1/public/uploads/{jobId}/complete", {
            params: { path: { jobId } },
            headers: { "X-Upload-Token": uploadToken }
          })
        );
      },
      async track(trackingToken) {
        return unwrap<PublicTrackingResponse>(
          await raw.GET("/api/v1/public/track/{trackingToken}", {
            params: { path: { trackingToken } }
          })
        );
      },
      async deleteDocument(trackingToken) {
        unwrap<undefined>(
          await raw.DELETE("/api/v1/public/track/{trackingToken}/document", {
            params: { path: { trackingToken } }
          })
        );
      },
      async selectPaymentMethod(trackingToken, method) {
        return unwrap<PublicTrackingResponse>(
          await raw.POST("/api/v1/public/track/{trackingToken}/payment/method", {
            params: { path: { trackingToken } },
            body: { method }
          })
        );
      },
      async requestUpiIntent(trackingToken) {
        return unwrap<UpiIntentResponse>(
          await raw.POST("/api/v1/public/track/{trackingToken}/payment/upi-intent", {
            params: { path: { trackingToken } }
          })
        );
      },
      async submitUpiPayment(trackingToken, reference) {
        const trimmed = reference?.trim();
        return unwrap<PublicTrackingResponse>(
          await raw.POST("/api/v1/public/track/{trackingToken}/payment/submitted", {
            params: { path: { trackingToken } },
            ...(trimmed ? { body: { reference: trimmed } } : { body: {} })
          })
        );
      }
    }
  };
}

/** Available for typed role checks. */
export type { Role };

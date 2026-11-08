export interface ApiErrorBody {
  readonly timestamp?: string;
  readonly status?: number;
  readonly code?: string;
  readonly message?: string;
  readonly path?: string;
}

/**
 * Normalized error for every non-2xx API response. Never includes request
 * headers, tokens, presigned URLs or file contents.
 */
export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly path: string | null;

  constructor(status: number, code: string, message: string, path: string | null = null) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.path = path;
  }

  get isUnauthorized(): boolean {
    return this.status === 401;
  }

  get isConflict(): boolean {
    return this.status === 409;
  }

  get isGone(): boolean {
    return this.status === 410;
  }
}

export async function toApiError(response: Response): Promise<ApiError> {
  let body: ApiErrorBody | null = null;
  try {
    const parsed: unknown = await response.json();
    if (parsed && typeof parsed === "object") {
      body = parsed as ApiErrorBody;
    }
  } catch {
    body = null;
  }
  const message =
    typeof body?.message === "string" && body.message.length > 0
      ? body.message
      : response.statusText || "Request failed";
  return new ApiError(
    response.status,
    typeof body?.code === "string" ? body.code : `HTTP_${response.status}`,
    message,
    typeof body?.path === "string" ? body.path : null
  );
}

export function isApiError(value: unknown): value is ApiError {
  return value instanceof ApiError;
}

export function errorMessage(error: unknown): string {
  if (error instanceof Error && error.message) {
    return error.message;
  }
  return "Something went wrong";
}

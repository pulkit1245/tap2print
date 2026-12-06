import {
  isApiError,
  type ClaimResponse,
  type DownloadAuthorizationResponse,
  type FailureReason,
  type PrintAttemptResponse,
  type PrintingJobResponse,
  type ReceiptResponse,
  type Vault
} from "@tap2print/shared";
import { newIdempotencyKey } from "@/lib/idempotency";

export type FlowPhase =
  | "idle"
  | "claiming"
  | "downloading"
  | "storing"
  | "ready"
  | "printing"
  | "printed"
  | "confirming"
  | "done"
  | "failed";

export type FlowErrorCode =
  | "CLAIM_CONFLICT"
  | "CLAIM_FAILED"
  | "DOWNLOAD_FAILED"
  | "VAULT_FAILED"
  | "PRINT_FAILED"
  | "LEASE_LOST"
  | "CONFIRM_CONFLICT"
  | "CONFIRM_FAILED"
  | "REPORTED";

export interface ClaimFlowError {
  readonly code: FlowErrorCode;
  readonly message: string;
  readonly retryable: boolean;
}

export interface ClaimFlowState {
  readonly phase: FlowPhase;
  readonly job: PrintingJobResponse | null;
  readonly claim: ClaimResponse | null;
  readonly receipt: ReceiptResponse | null;
  readonly error: ClaimFlowError | null;
}

export interface ClaimFlowApi {
  claim(jobId: string, deviceId: string): Promise<ClaimResponse>;
  reprint(
    jobId: string,
    deviceId: string,
    idempotencyKey: string
  ): Promise<PrintAttemptResponse>;
  downloadAuthorization(
    jobId: string,
    deviceId: string
  ): Promise<DownloadAuthorizationResponse>;
  complete(
    attemptId: string,
    body: { printerLabel?: string },
    idempotencyKey: string
  ): Promise<ReceiptResponse>;
  fail(
    attemptId: string,
    body: { reason: FailureReason; note?: string; requeue: boolean }
  ): Promise<PrintAttemptResponse>;
  extendLease(attemptId: string, deviceId: string): Promise<ClaimResponse>;
}

export interface ClaimFlowDependencies {
  readonly api: ClaimFlowApi;
  readonly vault: Pick<Vault, "store" | "openForPrint" | "purge">;
  readonly printer: { print(bytes: Uint8Array, jobName: string): Promise<void> };
  readonly download?: (url: string) => Promise<Uint8Array>;
  readonly idempotencyKey?: () => string;
}

const initialState: ClaimFlowState = {
  phase: "idle",
  job: null,
  claim: null,
  receipt: null,
  error: null
};

async function defaultDownload(url: string): Promise<Uint8Array> {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`Download failed (${response.status})`);
  }
  return new Uint8Array(await response.arrayBuffer());
}

function errorOf(error: unknown): ClaimFlowError {
  if (isApiError(error)) {
    return {
      code: error.status === 409 ? "CONFIRM_CONFLICT" : "CONFIRM_FAILED",
      message: error.message,
      retryable: error.status !== 409
    };
  }
  const message = error instanceof Error ? error.message : "Printing failed";
  return { code: "CONFIRM_FAILED", message, retryable: true };
}

/**
 * Claim -> download -> encrypted store -> print -> confirm state machine.
 *
 * A 409 from claim is reported as CLAIM_CONFLICT, a 409 from extend-lease as
 * LEASE_LOST (stop; never confirm under a lost lease), and a 409 from complete
 * as CONFIRM_CONFLICT. No document bytes are retained after printing.
 */
export class ClaimPrintFlow {
  private state: ClaimFlowState = initialState;
  private readonly listeners = new Set<(state: ClaimFlowState) => void>();
  private job: PrintingJobResponse | null = null;
  private claim: ClaimResponse | null = null;
  private deviceId = "";
  private confirmKey: string | null = null;
  private readonly api: ClaimFlowApi;
  private readonly vault: ClaimFlowDependencies["vault"];
  private readonly printer: ClaimFlowDependencies["printer"];
  private readonly download: (url: string) => Promise<Uint8Array>;
  private readonly idempotencyKey: () => string;

  constructor(dependencies: ClaimFlowDependencies) {
    this.api = dependencies.api;
    this.vault = dependencies.vault;
    this.printer = dependencies.printer;
    this.download = dependencies.download ?? defaultDownload;
    this.idempotencyKey = dependencies.idempotencyKey ?? newIdempotencyKey;
  }

  getState(): ClaimFlowState {
    return this.state;
  }

  subscribe(listener: (state: ClaimFlowState) => void): () => void {
    this.listeners.add(listener);
    listener(this.state);
    return () => {
      this.listeners.delete(listener);
    };
  }

  reset(): void {
    this.job = null;
    this.claim = null;
    this.deviceId = "";
    this.confirmKey = null;
    this.setState(initialState);
  }

  async start(
    job: PrintingJobResponse,
    deviceId: string,
    mode: "claim" | "reprint" = "claim"
  ): Promise<void> {
    if (this.state.phase !== "idle" && this.state.phase !== "failed" && this.state.phase !== "done") {
      return;
    }
    this.job = job;
    this.deviceId = deviceId;
    this.claim = null;
    this.confirmKey = null;
    this.setState({
      phase: "claiming",
      job,
      claim: null,
      receipt: null,
      error: null
    });

    try {
      if (mode === "claim") {
        this.claim = await this.api.claim(job.id, deviceId);
      } else {
        const attempt = await this.api.reprint(job.id, deviceId, this.idempotencyKey());
        this.claim = {
          jobId: job.id,
          attemptId: attempt.id,
          leaseExpiresAt: new Date(Date.now() + 5 * 60_000).toISOString()
        };
      }
    } catch (error) {
      const conflict = isApiError(error) && error.status === 409;
      this.fail({
        code: conflict ? "CLAIM_CONFLICT" : "CLAIM_FAILED",
        message: conflict
          ? "Another device already claimed this job."
          : "Could not claim the job.",
        retryable: true
      });
      return;
    }

    const claim = this.claim;
    this.setState({ phase: "downloading", claim });

    let authorization: DownloadAuthorizationResponse;
    try {
      authorization = await this.api.downloadAuthorization(job.id, deviceId);
    } catch {
      await this.releaseAfterFailure("Download authorization failed");
      this.fail({
        code: "DOWNLOAD_FAILED",
        message: "The document is no longer available.",
        retryable: false
      });
      return;
    }

    try {
      const bytes = await this.download(authorization.url);
      this.setState({ phase: "storing" });
      await this.vault.store(job.id, bytes, {
        expiresAt: new Date(authorization.expiresAt),
        checksumSha256: authorization.checksumSha256,
        sizeBytes: authorization.sizeBytes
      });
    } catch {
      await this.vault.purge(job.id).catch(() => undefined);
      await this.releaseAfterFailure("Download could not be stored");
      this.fail({
        code: "VAULT_FAILED",
        message: "The download failed its integrity check.",
        retryable: true
      });
      return;
    }

    this.setState({ phase: "ready", claim });
  }

  async print(): Promise<void> {
    if (this.state.phase !== "ready" || !this.job || !this.claim) {
      return;
    }
    const job = this.job;
    const claim = this.claim;
    this.setState({ phase: "printing" });

    try {
      await this.api.extendLease(claim.attemptId, this.deviceId);
    } catch (error) {
      this.fail(
        isApiError(error) && error.status === 409
          ? {
              code: "LEASE_LOST",
              message: "The print lease expired on another device.",
              retryable: true
            }
          : {
              code: "LEASE_LOST",
              message: "Could not confirm the print lease.",
              retryable: true
            }
      );
      return;
    }

    try {
      const bytes = await this.vault.openForPrint(job.id);
      try {
        await this.printer.print(bytes, `Tap2Print ${job.id.slice(-6)}`);
      } finally {
        bytes.fill(0);
      }
      this.setState({ phase: "printed", claim });
    } catch {
      this.fail({
        code: "PRINT_FAILED",
        message: "The document could not be opened for printing.",
        retryable: true
      });
    }
  }

  async confirm(
    printerLabel?: string,
    deleteLocalAfterPrint = false
  ): Promise<void> {
    if (this.state.phase !== "printed" || !this.job || !this.claim) {
      return;
    }
    const job = this.job;
    const claim = this.claim;
    this.setState({ phase: "confirming" });

    try {
      await this.api.extendLease(claim.attemptId, this.deviceId);
    } catch (error) {
      this.fail({
        code: "LEASE_LOST",
        message: isApiError(error) && error.status === 409
          ? "The print lease expired before confirmation."
          : "Could not confirm the print lease.",
        retryable: true
      });
      return;
    }

    this.confirmKey ??= this.idempotencyKey();
    try {
      const body = printerLabel && printerLabel.length > 0
        ? { printerLabel }
        : {};
      const receipt = await this.api.complete(claim.attemptId, body, this.confirmKey);
      if (deleteLocalAfterPrint) {
        await this.vault.purge(job.id).catch(() => undefined);
      }
      this.setState({ phase: "done", receipt });
    } catch (error) {
      if (isApiError(error) && error.status === 409) {
        this.fail({
          code: "CONFIRM_CONFLICT",
          message: "This attempt is no longer active. Refresh the queue.",
          retryable: false
        });
        return;
      }
      this.fail(errorOf(error));
    }
  }

  /**
   * Retries a transient completion failure with the same idempotency key. A
   * server that already committed the receipt returns it again; no duplicate
   * receipt is created.
   */
  async retryConfirm(
    printerLabel?: string,
    deleteLocalAfterPrint = false
  ): Promise<void> {
    if (
      this.state.phase !== "failed" ||
      this.state.error?.code !== "CONFIRM_FAILED" ||
      !this.job ||
      !this.claim
    ) {
      return;
    }
    this.setState({ phase: "printed", error: null });
    await this.confirm(printerLabel, deleteLocalAfterPrint);
  }

  async reportFailure(
    reason: FailureReason,
    note: string | undefined,
    requeue: boolean
  ): Promise<void> {
    const claim = this.claim;
    const job = this.job;
    if (!claim || !job) {
      return;
    }
    try {
      await this.api.fail(claim.attemptId, {
        reason,
        requeue,
        ...(note && note.trim().length > 0 ? { note: note.trim() } : {})
      });
      await this.vault.purge(job.id).catch(() => undefined);
      this.fail({
        code: "REPORTED",
        message: requeue ? "Job returned to the queue." : "Job marked failed.",
        retryable: true
      });
    } catch {
      this.fail({
        code: "CONFIRM_FAILED",
        message: "Could not report the failure. Try again.",
        retryable: true
      });
    }
  }

  private async releaseAfterFailure(note: string): Promise<void> {
    if (!this.claim) return;
    await this.api
      .fail(this.claim.attemptId, { reason: "OTHER", note, requeue: true })
      .catch(() => undefined);
  }

  private fail(error: ClaimFlowError): void {
    this.setState({ phase: "failed", error });
  }

  private setState(patch: Partial<ClaimFlowState>): void {
    this.state = { ...this.state, ...patch };
    for (const listener of this.listeners) {
      listener(this.state);
    }
  }
}

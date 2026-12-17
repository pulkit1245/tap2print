/// <reference types="jest" />
import {
  ApiError,
  type PrintingJobResponse,
  type ReceiptResponse
} from "@tap2print/shared";
import { ClaimPrintFlow } from "@/print/claimFlow";

const job = {
  id: "job-123456",
  shopId: "shop-1",
  status: "QUEUED",
  createdAt: "2026-12-16T00:00:00Z",
  updatedAt: "2026-12-16T00:00:00Z",
  expiresAt: "2026-12-17T00:00:00Z",
  scheduledFor: null,
  source: "CUSTOMER_QR",
  customerLabel: "Asha",
  options: {
    copies: 2,
    color: "BW",
    paperSize: "A4",
    duplex: false
  },
  document: {
    filenameSanitized: "notes.pdf",
    contentType: "application/pdf",
    sizeBytes: 4,
    pageCount: 2,
    cloudStatus: "UPLOADED"
  },
  pickupVerifiedAt: null,
  pickupLocked: false,
  documentDeletedAt: null,
  version: 1,
  paymentMethod: null,
  paymentStatus: "UNPAID",
  amountDueMinor: 800,
  paymentReference: null,
  paidAt: null
} satisfies PrintingJobResponse;

const receipt = {
  id: "receipt-1",
  receiptNumber: "R-000001",
  shopId: "shop-1",
  shopName: "Shop",
  jobId: job.id,
  printAttemptId: "attempt-1",
  originalReceiptId: null,
  type: "ORIGINAL",
  pages: 2,
  copies: 2,
  color: "BW",
  duplex: false,
  amountMinor: 800,
  currency: "INR",
  issuedAt: "2026-12-16T00:01:00Z",
  documentDeletedAt: null,
  upiUri: null,
  paymentMethod: null,
  paymentStatus: "UNPAID",
  amountDueMinor: 800,
  paymentReference: null,
  paidAt: null
} satisfies ReceiptResponse;

const documentBytes = new Uint8Array([1, 2, 3, 4]);

function makeFlow(overrides: Partial<Record<string, jest.Mock>> = {}) {
  const api = {
    claim: jest.fn(async () => ({
      jobId: job.id,
      attemptId: "attempt-1",
      leaseExpiresAt: "2026-12-16T00:05:00Z"
    })),
    reprint: jest.fn(),
    downloadAuthorization: jest.fn(async () => ({
      url: "https://example.invalid/document",
      sizeBytes: documentBytes.length,
      checksumSha256: "a".repeat(64),
      expiresAt: "2026-12-16T01:00:00Z"
    })),
    complete: jest.fn(async () => receipt),
    fail: jest.fn(async () => ({
      id: "attempt-1",
      jobId: job.id,
      shopId: "shop-1",
      attemptNumber: 1,
      type: "ORIGINAL" as const,
      deviceId: "device-1",
      status: "FAILED" as const,
      printerLabel: null,
      startedAt: "2026-12-16T00:00:00Z",
      endedAt: null,
      failureReason: "PAPER_JAM" as const,
      failureNote: null
    })),
    extendLease: jest.fn(async () => ({
      jobId: job.id,
      attemptId: "attempt-1",
      leaseExpiresAt: "2026-12-16T00:10:00Z"
    })),
    ...overrides
  };
  const vault = {
    store: jest.fn(async () => undefined),
    openForPrint: jest.fn(async () => documentBytes.slice()),
    purge: jest.fn(async () => undefined)
  };
  const printed: Uint8Array[] = [];
  const printer = {
    print: jest.fn(async (bytes: Uint8Array) => {
      printed.push(bytes.slice());
    })
  };
  const flow = new ClaimPrintFlow({
    api,
    vault,
    printer,
    download: jest.fn(async () => documentBytes),
    idempotencyKey: () => "idem-1"
  });
  return { flow, api, vault, printer, printed };
}

describe("ClaimPrintFlow", () => {
  it("claims, stores, prints and confirms with an idempotent completion key", async () => {
    const { flow, api, vault, printed } = makeFlow();

    await flow.start(job, "device-1");
    expect(flow.getState().phase).toBe("ready");
    expect(api.claim).toHaveBeenCalledWith(job.id, "device-1");
    expect(vault.store).toHaveBeenCalledWith(
      job.id,
      documentBytes,
      expect.objectContaining({ checksumSha256: "a".repeat(64) })
    );

    await flow.print();
    expect(flow.getState().phase).toBe("printed");
    expect(printed[0]).toEqual(documentBytes);

    await flow.confirm("Counter printer", true);
    expect(flow.getState().phase).toBe("done");
    expect(api.complete).toHaveBeenCalledWith(
      "attempt-1",
      { printerLabel: "Counter printer" },
      "idem-1"
    );
    expect(vault.purge).toHaveBeenCalledWith(job.id);
  });

  it("reports a lost lease and never completes the attempt", async () => {
    const { flow, api } = makeFlow();
    await flow.start(job, "device-1");
    await flow.print();

    api.extendLease.mockRejectedValueOnce(
      new ApiError(409, "JOB_STATE_CONFLICT", "Lease expired")
    );
    await flow.confirm();

    expect(flow.getState().phase).toBe("failed");
    expect(flow.getState().error?.code).toBe("LEASE_LOST");
    expect(api.complete).not.toHaveBeenCalled();
  });

  it("maps a claim 409 to CLAIM_CONFLICT", async () => {
    const { flow } = makeFlow({
      claim: jest.fn(async () => {
        throw new ApiError(409, "JOB_ALREADY_CLAIMED", "Already claimed");
      })
    });

    await flow.start(job, "device-1");
    expect(flow.getState().phase).toBe("failed");
    expect(flow.getState().error?.code).toBe("CLAIM_CONFLICT");
  });

  it("maps a completion 409 to CONFIRM_CONFLICT and keeps the local copy", async () => {
    const { flow, api, vault } = makeFlow();
    await flow.start(job, "device-1");
    await flow.print();

    api.complete.mockRejectedValueOnce(
      new ApiError(409, "ATTEMPT_NOT_ACTIVE", "Attempt is not active")
    );
    await flow.confirm();

    expect(flow.getState().phase).toBe("failed");
    expect(flow.getState().error?.code).toBe("CONFIRM_CONFLICT");
    expect(vault.purge).not.toHaveBeenCalled();
  });
});

const BATCH_PREFIX = "tap2print.batch.";
const TOKEN_PREFIX = "tap2print.batch.token.";

export interface BatchJob {
  readonly trackingToken: string;
  readonly pickupCode: string;
  readonly name: string;
  readonly pageCount: number | null;
}

export interface BatchRecord {
  readonly id: string;
  readonly createdAt: string;
  readonly jobs: BatchJob[];
}

export function newBatchId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }
  return `batch-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

export function saveBatch(id: string, jobs: readonly BatchJob[]): void {
  const record: BatchRecord = {
    id,
    createdAt: new Date().toISOString(),
    jobs: [...jobs]
  };
  try {
    sessionStorage.setItem(`${BATCH_PREFIX}${id}`, JSON.stringify(record));
    for (const job of jobs) {
      sessionStorage.setItem(`${TOKEN_PREFIX}${job.trackingToken}`, id);
    }
  } catch {
    // Session storage can be unavailable; the in-page confirmation still shows the batch.
  }
}

export function readBatch(id: string): BatchRecord | null {
  try {
    const raw = sessionStorage.getItem(`${BATCH_PREFIX}${id}`);
    if (!raw) {
      return null;
    }
    return JSON.parse(raw) as BatchRecord;
  } catch {
    return null;
  }
}

export function readBatchForToken(trackingToken: string): BatchRecord | null {
  try {
    const id = sessionStorage.getItem(`${TOKEN_PREFIX}${trackingToken}`);
    return id ? readBatch(id) : null;
  } catch {
    return null;
  }
}

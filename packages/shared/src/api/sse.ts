import type { ShopEventResponse } from "./models";

export interface SseEvent {
  readonly id?: string;
  readonly type?: string;
  readonly data: string;
}

/**
 * Incremental Server-Sent Events parser. Feed decoded text chunks; it returns
 * complete events plus the unconsumed tail. Comments (heartbeats) are ignored.
 */
export function parseSseChunks(buffer: string, chunk: string): { events: SseEvent[]; rest: string } {
  const combined = (buffer + chunk).replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  const blocks = combined.split("\n\n");
  const rest = blocks.pop() ?? "";
  const events: SseEvent[] = [];
  for (const block of blocks) {
    if (!block.trim()) {
      continue;
    }
    let id: string | undefined;
    let type: string | undefined;
    const data: string[] = [];
    for (const line of block.split("\n")) {
      if (!line || line.startsWith(":")) {
        continue;
      }
      const colon = line.indexOf(":");
      const field = colon === -1 ? line : line.slice(0, colon);
      let value = colon === -1 ? "" : line.slice(colon + 1);
      if (value.startsWith(" ")) {
        value = value.slice(1);
      }
      if (field === "id") {
        id = value;
      } else if (field === "event") {
        type = value;
      } else if (field === "data") {
        data.push(value);
      }
    }
    if (data.length === 0 && id === undefined && type === undefined) {
      continue;
    }
    const event: SseEvent = { data: data.join("\n") };
    if (id !== undefined) {
      (event as { id?: string }).id = id;
    }
    if (type !== undefined) {
      (event as { type?: string }).type = type;
    }
    events.push(event);
  }
  return { events, rest };
}

/** Reads a fetch response body as SSE events until the stream ends. */
export async function* readSseStream(
  body: ReadableStream<Uint8Array>
): AsyncGenerator<SseEvent, void, unknown> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) {
        break;
      }
      const parsed = parseSseChunks(buffer, decoder.decode(value, { stream: true }));
      buffer = parsed.rest;
      for (const event of parsed.events) {
        yield event;
      }
    }
    buffer += decoder.decode();
    if (buffer.trim()) {
      const parsed = parseSseChunks(buffer, "\n\n");
      for (const event of parsed.events) {
        yield event;
      }
    }
  } finally {
    reader.releaseLock();
  }
}

export function parseShopEvent(event: SseEvent): ShopEventResponse | null {
  if (!event.data) {
    return null;
  }
  try {
    const parsed: unknown = JSON.parse(event.data);
    if (!parsed || typeof parsed !== "object") {
      return null;
    }
    const record = parsed as Record<string, unknown>;
    if (typeof record.seq !== "number" || typeof record.type !== "string") {
      return null;
    }
    return parsed as ShopEventResponse;
  } catch {
    return null;
  }
}

export interface RealtimeState {
  readonly lastEventId: number;
  readonly lastEventAt: number | null;
  readonly needsReconcile: boolean;
  readonly dirtyJobIds: readonly string[];
  readonly applied: number;
}

export type RealtimeAction =
  | { readonly type: "reset"; readonly since: number }
  | { readonly type: "event"; readonly event: ShopEventResponse }
  | { readonly type: "reconciled"; readonly through: number };

export function createRealtimeState(since = 0): RealtimeState {
  return {
    lastEventId: Math.max(0, since),
    lastEventAt: null,
    needsReconcile: false,
    dirtyJobIds: [],
    applied: 0
  };
}

/**
 * Pure reducer for streamed events. Replayed duplicates are ignored, gaps mark
 * the state dirty (REST reconcile required), and dirty job ids are accumulated
 * so callers can invalidate only what changed.
 */
export function realtimeReducer(state: RealtimeState, action: RealtimeAction): RealtimeState {
  switch (action.type) {
    case "reset":
      return createRealtimeState(action.since);
    case "reconciled":
      return {
        ...state,
        lastEventId: Math.max(state.lastEventId, action.through),
        needsReconcile: false,
        dirtyJobIds: []
      };
    case "event": {
      const seq = action.event.seq;
      if (typeof seq !== "number" || seq <= state.lastEventId) {
        return state;
      }
      const gap = seq > state.lastEventId + 1;
      const jobId = action.event.jobId;
      const dirty = jobId && !state.dirtyJobIds.includes(jobId)
        ? [...state.dirtyJobIds, jobId]
        : state.dirtyJobIds;
      return {
        lastEventId: seq,
        lastEventAt: Date.now(),
        needsReconcile: state.needsReconcile || gap,
        dirtyJobIds: dirty,
        applied: state.applied + 1
      };
    }
    default:
      return state;
  }
}

/** Exponential reconnect backoff, capped so a long outage never freezes the UI. */
export function reconnectDelay(attempt: number, baseMs = 1000, maxMs = 30_000): number {
  const safeAttempt = Math.max(0, Math.floor(attempt));
  return Math.min(maxMs, baseMs * 2 ** safeAttempt);
}

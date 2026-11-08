import { describe, expect, it } from "vitest";
import {
  createRealtimeState,
  parseSseChunks,
  parseShopEvent,
  readSseStream,
  realtimeReducer,
  reconnectDelay
} from "../src/api/sse";
import type { ShopEventResponse } from "../src/api/models";

function event(seq: number, jobId = "job-1"): ShopEventResponse {
  return {
    id: `e${seq}`,
    shopId: "shop-1",
    seq,
    type: "JOB_QUEUED",
    jobId,
    createdAt: "2026-12-15T00:00:00Z"
  };
}

describe("parseSseChunks", () => {
  it("parses events split across chunks and ignores heartbeats", () => {
    const first = parseSseChunks(
      "",
      ': heartbeat\n\nevent: JOB_QUEUED\nid: 7\ndata: {"seq":7,"type":"JOB_QUEUED"}\n\nevent: JO'
    );
    expect(first.events).toHaveLength(1);
    expect(first.events[0]).toEqual({
      id: "7",
      type: "JOB_QUEUED",
      data: '{"seq":7,"type":"JOB_QUEUED"}'
    });
    const second = parseSseChunks(first.rest, 'B_PRINTED\nid: 8\ndata: {"seq":8}\n\n');
    expect(second.events).toHaveLength(1);
    expect(second.events[0]?.type).toBe("JOB_PRINTED");
  });

  it("joins multi-line data and normalizes CRLF", () => {
    const parsed = parseSseChunks("", "id: 1\r\ndata: a\r\ndata: b\r\n\r\n");
    expect(parsed.events[0]?.data).toBe("a\nb");
    expect(parseShopEvent({ data: "not-json" })).toBeNull();
  });

  it("reads a whole stream", async () => {
    const encoder = new TextEncoder();
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(encoder.encode('id: 1\ndata: {"seq":1,"type":"JOB_QUEUED"}\n\n'));
        controller.enqueue(encoder.encode('id: 2\ndata: {"seq":2,"type":"JOB_PRINTED"}\n\n'));
        controller.close();
      }
    });
    const seen: string[] = [];
    for await (const item of readSseStream(stream)) {
      seen.push(item.id ?? "");
    }
    expect(seen).toEqual(["1", "2"]);
  });
});

describe("realtimeReducer", () => {
  it("dedupes replayed events and accumulates dirty job ids", () => {
    let state = createRealtimeState(5);
    state = realtimeReducer(state, { type: "event", event: event(6) });
    state = realtimeReducer(state, { type: "event", event: event(6) });
    state = realtimeReducer(state, { type: "event", event: event(7, "job-2") });
    expect(state.applied).toBe(2);
    expect(state.lastEventId).toBe(7);
    expect(state.dirtyJobIds).toEqual(["job-1", "job-2"]);
    expect(state.needsReconcile).toBe(false);
  });

  it("flags a gap for REST reconciliation", () => {
    let state = createRealtimeState(0);
    state = realtimeReducer(state, { type: "event", event: event(2) });
    expect(state.needsReconcile).toBe(true);
    state = realtimeReducer(state, { type: "reconciled", through: 2 });
    expect(state.needsReconcile).toBe(false);
    expect(state.dirtyJobIds).toEqual([]);
  });

  it("resets the last event id on a fresh session", () => {
    let state = createRealtimeState(0);
    state = realtimeReducer(state, { type: "event", event: event(3) });
    state = realtimeReducer(state, { type: "reset", since: 20 });
    expect(state.lastEventId).toBe(20);
    expect(realtimeReducer(state, { type: "event", event: event(20) })).toBe(state);
  });
});

describe("reconnectDelay", () => {
  it("backs off exponentially and caps at 30 seconds", () => {
    expect(reconnectDelay(0)).toBe(1000);
    expect(reconnectDelay(1)).toBe(2000);
    expect(reconnectDelay(4)).toBe(16000);
    expect(reconnectDelay(10)).toBe(30000);
  });
});

import {
  createRealtimeState,
  parseShopEvent,
  readSseStream,
  realtimeReducer,
  reconnectDelay
} from "@tap2print/shared";
import { useEffect, useRef, useState } from "react";
import { api } from "./api";

export type LiveStatus = "connecting" | "open" | "offline";

/**
 * Fetch-based SSE with the Authorization header (never EventSource), replay via
 * Last-Event-ID, and exponential reconnect. Every event is treated as a hint:
 * the caller reconciles through REST, never by trusting the event payload.
 */
export function useShopEvents(shopId: string, onEvent: () => void): LiveStatus {
  const [status, setStatus] = useState<LiveStatus>("connecting");
  const stateRef = useRef(createRealtimeState(0));
  const onEventRef = useRef(onEvent);

  useEffect(() => {
    onEventRef.current = onEvent;
  }, [onEvent]);

  useEffect(() => {
    let aborted = false;
    let attempt = 0;
    let controller: AbortController | null = null;
    let timer: number | null = null;
    let debounce: number | null = null;

    const signal = () => {
      if (debounce !== null) {
        return;
      }
      debounce = window.setTimeout(() => {
        debounce = null;
        onEventRef.current();
        stateRef.current = realtimeReducer(stateRef.current, {
          type: "reconciled",
          through: stateRef.current.lastEventId
        });
      }, 120);
    };

    const connect = async () => {
      if (aborted) {
        return;
      }
      controller = new AbortController();
      setStatus((current) => (current === "open" ? current : "connecting"));
      const since = stateRef.current.lastEventId;
      const headers = new Headers({ Accept: "text/event-stream" });
      if (since > 0) {
        headers.set("Last-Event-ID", String(since));
      }
      try {
        const request = new Request(
          `${api.baseUrl}/api/v1/shops/${encodeURIComponent(shopId)}/events/stream?since=${since}`,
          { headers, signal: controller.signal }
        );
        const response = await api.fetch(request);
        if (!response.ok || !response.body) {
          throw new Error(`Stream unavailable (${response.status})`);
        }
        attempt = 0;
        setStatus("open");
        for await (const sse of readSseStream(response.body)) {
          if (aborted) {
            break;
          }
          const event = parseShopEvent(sse);
          if (!event) {
            continue;
          }
          const next = realtimeReducer(stateRef.current, { type: "event", event });
          if (next === stateRef.current) {
            continue;
          }
          stateRef.current = next;
          signal();
        }
      } catch (error) {
        if (
          aborted ||
          (error instanceof DOMException && error.name === "AbortError")
        ) {
          return;
        }
      }
      if (aborted) {
        return;
      }
      setStatus("offline");
      const delay = reconnectDelay(attempt);
      attempt += 1;
      timer = window.setTimeout(() => void connect(), delay);
    };

    void connect();
    return () => {
      aborted = true;
      controller?.abort();
      if (timer !== null) {
        window.clearTimeout(timer);
      }
      if (debounce !== null) {
        window.clearTimeout(debounce);
      }
    };
  }, [shopId]);

  return status;
}

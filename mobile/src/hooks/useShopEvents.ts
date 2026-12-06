import {
  createRealtimeState,
  parseShopEvent,
  readSseStream,
  realtimeReducer,
  reconnectDelay,
  type RealtimeState
} from "@tap2print/shared";
import { fetch as expoFetch } from "expo/fetch";
import { useEffect, useRef, useState } from "react";
import { API_BASE_URL } from "@/config";
import { tokens } from "@/api/client";

export type LiveStatus = "connecting" | "open" | "offline";

async function openStream(
  shopId: string,
  since: number,
  signal: AbortSignal
): Promise<Response> {
  const url = `${API_BASE_URL}/api/v1/shops/${encodeURIComponent(shopId)}/events/stream?since=${since}`;
  const buildHeaders = (): Headers => {
    const headers = new Headers({ Accept: "text/event-stream" });
    const accessToken = tokens.getAccessToken();
    if (accessToken) headers.set("Authorization", `Bearer ${accessToken}`);
    if (since > 0) headers.set("Last-Event-ID", String(since));
    return headers;
  };

  let response = await expoFetch(url, { headers: buildHeaders(), signal });
  if (response.status === 401 && (await tokens.refresh())) {
    response = await expoFetch(url, { headers: buildHeaders(), signal });
  }
  return response;
}

/**
 * Authenticated SSE. Events are hints only: the callback reconciles through
 * REST, and a gap forces the same reconciliation. FCM wake-ups feed the same
 * callback, so a killed stream still recovers quickly.
 */
export function useShopEvents(shopId: string, onEvent: () => void): LiveStatus {
  const [status, setStatus] = useState<LiveStatus>("connecting");
  const stateRef = useRef<RealtimeState>(createRealtimeState(0));
  const onEventRef = useRef(onEvent);
  const [generation, setGeneration] = useState(0);

  useEffect(() => {
    onEventRef.current = onEvent;
  }, [onEvent]);

  useEffect(() => {
    let aborted = false;
    let attempt = 0;
    let controller: AbortController | null = null;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let debounce: ReturnType<typeof setTimeout> | null = null;

    const signal = () => {
      if (debounce) return;
      debounce = setTimeout(() => {
        debounce = null;
        onEventRef.current();
        stateRef.current = realtimeReducer(stateRef.current, {
          type: "reconciled",
          through: stateRef.current.lastEventId
        });
      }, 120);
    };

    const connect = async () => {
      if (aborted) return;
      controller = new AbortController();
      setStatus((current) => (current === "open" ? current : "connecting"));
      const since = stateRef.current.lastEventId;
      try {
        const response = await openStream(shopId, since, controller.signal);
        if (!response.ok || !response.body) {
          throw new Error(`Stream unavailable (${response.status})`);
        }
        attempt = 0;
        setStatus("open");
        for await (const sse of readSseStream(response.body)) {
          if (aborted) break;
          const event = parseShopEvent(sse);
          if (!event) continue;
          const next = realtimeReducer(stateRef.current, { type: "event", event });
          if (next === stateRef.current) continue;
          const gap = next.needsReconcile;
          stateRef.current = next;
          signal();
          if (gap) {
            stateRef.current = realtimeReducer(stateRef.current, {
              type: "reset",
              since: next.lastEventId
            });
          }
        }
      } catch {
        // Reconnect below. No payload or token is logged.
      }
      if (aborted) return;
      setStatus("offline");
      const delay = reconnectDelay(attempt);
      attempt += 1;
      timer = setTimeout(() => void connect(), delay);
    };

    void connect();
    return () => {
      aborted = true;
      controller?.abort();
      if (timer) clearTimeout(timer);
      if (debounce) clearTimeout(debounce);
    };
  }, [shopId, generation]);

  // FCM wake-up hook can bump generation to force an immediate reconnect.
  useEffect(() => {
    const onWake = () => setGeneration((value) => value + 1);
    const globalScope = globalThis as { __tap2printWake?: () => void };
    globalScope.__tap2printWake = onWake;
    return () => {
      if (globalScope.__tap2printWake === onWake) {
        delete globalScope.__tap2printWake;
      }
    };
  }, []);

  return status;
}

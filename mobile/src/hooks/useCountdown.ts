import { computeCountdown, type Countdown } from "@tap2print/shared";
import { useEffect, useState } from "react";

/**
 * Ticks once per second. Pass `now` in tests (or to freeze the clock).
 */
export function useCountdown(
  target: string | null | undefined,
  now?: () => number
): Countdown {
  const [tick, setTick] = useState(() => (now ? now() : Date.now()));

  useEffect(() => {
    if (now) {
      setTick(now());
      return;
    }
    const id = setInterval(() => setTick(Date.now()), 1000);
    return () => clearInterval(id);
  }, [now]);

  return computeCountdown(now ? now() : tick, target);
}

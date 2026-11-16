import { computeCountdown, formatCountdown } from "@tap2print/shared";
import { useEffect, useState } from "react";

export function LiveCountdown({
  target,
  nowMs,
  className
}: {
  target: string | null;
  nowMs?: number;
  className?: string;
}) {
  const [tick, setTick] = useState(() => Date.now());

  useEffect(() => {
    if (nowMs !== undefined) {
      return;
    }
    const id = window.setInterval(() => setTick(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [nowMs]);

  const current = nowMs ?? tick;
  const countdown = computeCountdown(current, target);
  return (
    <span className={className} data-expired={countdown.expired ? "true" : "false"}>
      {formatCountdown(countdown)}
    </span>
  );
}

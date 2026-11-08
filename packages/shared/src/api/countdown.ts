export interface Countdown {
  readonly totalMs: number;
  readonly expired: boolean;
  readonly days: number;
  readonly hours: number;
  readonly minutes: number;
  readonly seconds: number;
}

/** Time remaining to an ISO instant; never negative. */
export function computeCountdown(nowMs: number, targetIso: string | null | undefined): Countdown {
  if (!targetIso) {
    return { totalMs: 0, expired: true, days: 0, hours: 0, minutes: 0, seconds: 0 };
  }
  const target = Date.parse(targetIso);
  if (Number.isNaN(target)) {
    return { totalMs: 0, expired: true, days: 0, hours: 0, minutes: 0, seconds: 0 };
  }
  const remaining = Math.max(0, target - nowMs);
  const totalSeconds = Math.floor(remaining / 1000);
  return {
    totalMs: remaining,
    expired: remaining <= 0,
    days: Math.floor(totalSeconds / 86_400),
    hours: Math.floor((totalSeconds % 86_400) / 3600),
    minutes: Math.floor((totalSeconds % 3600) / 60),
    seconds: totalSeconds % 60
  };
}

export function formatCountdown(countdown: Countdown): string {
  if (countdown.expired) {
    return "Expired";
  }
  const pad = (value: number) => String(value).padStart(2, "0");
  if (countdown.days > 0) {
    return `${countdown.days}d ${pad(countdown.hours)}:${pad(countdown.minutes)}:${pad(countdown.seconds)}`;
  }
  return `${pad(countdown.hours)}:${pad(countdown.minutes)}:${pad(countdown.seconds)}`;
}

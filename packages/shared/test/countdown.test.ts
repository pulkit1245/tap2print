import { describe, expect, it } from "vitest";
import { computeCountdown, formatCountdown } from "../src/api/countdown";

const now = Date.parse("2026-12-15T10:00:00Z");

describe("computeCountdown", () => {
  it("breaks the remaining time into days, hours, minutes and seconds", () => {
    const countdown = computeCountdown(now, "2026-12-16T11:02:03Z");
    expect(countdown).toMatchObject({
      expired: false,
      days: 1,
      hours: 1,
      minutes: 2,
      seconds: 3
    });
    expect(formatCountdown(countdown)).toBe("1d 01:02:03");
  });

  it("never goes negative and treats past or missing targets as expired", () => {
    expect(computeCountdown(now, "2026-12-15T09:00:00Z")).toMatchObject({
      expired: true,
      totalMs: 0,
      seconds: 0
    });
    expect(computeCountdown(now, null).expired).toBe(true);
    expect(computeCountdown(now, "not-a-date").expired).toBe(true);
    expect(formatCountdown(computeCountdown(now, null))).toBe("Expired");
  });

  it("formats sub-day values with a zero-padded clock", () => {
    expect(formatCountdown(computeCountdown(now, "2026-12-15T10:05:09Z"))).toBe("00:05:09");
  });
});

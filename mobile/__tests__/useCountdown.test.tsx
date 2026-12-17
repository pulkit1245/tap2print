/// <reference types="jest" />
import { act, renderHook } from "@testing-library/react-native";
import { useCountdown } from "@/hooks/useCountdown";

describe("useCountdown", () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date("2026-12-16T10:00:00Z"));
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it("ticks down once per second", async () => {
    const { result } = await renderHook(() =>
      useCountdown("2026-12-16T10:00:10Z")
    );
    expect(result.current.seconds).toBe(10);
    expect(result.current.expired).toBe(false);

    await act(async () => {
      jest.advanceTimersByTime(2_000);
    });

    expect(result.current.seconds).toBe(8);
  });

  it("never goes below zero and marks the target expired", async () => {
    const { result } = await renderHook(() =>
      useCountdown("2026-12-16T09:59:00Z")
    );
    expect(result.current.expired).toBe(true);
    expect(result.current.totalMs).toBe(0);
  });
});

import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { LiveCountdown } from "./LiveCountdown";

describe("LiveCountdown", () => {
  it("renders a deterministic remaining time", () => {
    const now = Date.parse("2026-12-15T10:00:00Z");
    render(<LiveCountdown target="2026-12-15T10:05:09Z" nowMs={now} />);
    expect(screen.getByText("00:05:09")).toBeInTheDocument();
  });

  it("marks an expired target", () => {
    const now = Date.parse("2026-12-15T10:00:00Z");
    render(<LiveCountdown target="2026-12-15T09:00:00Z" nowMs={now} />);
    expect(screen.getByText("Expired")).toBeInTheDocument();
  });
});

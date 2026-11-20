import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { resolveCustomerQrTarget } from "@/lib/qr";
import { LandingPage } from "./LandingPage";

vi.mock("@/auth/AuthProvider", () => ({
  useAuth: () => ({ status: "unauthenticated" })
}));

function renderLanding() {
  return render(
    <MemoryRouter initialEntries={["/"]}>
      <Routes>
        <Route path="/" element={<LandingPage />} />
        <Route path="/s/:token" element={<p>Shop QR Route</p>} />
        <Route path="/track/:trackingToken" element={<p>Tracking Route</p>} />
      </Routes>
    </MemoryRouter>
  );
}

describe("resolveCustomerQrTarget", () => {
  it("resolves a full shop QR URL, relative path, tracking URL, and raw token", () => {
    expect(resolveCustomerQrTarget("https://tap2print.example/s/abc-123")).toBe("/s/abc-123");
    expect(resolveCustomerQrTarget("/s/xyz987/")).toBe("/s/xyz987");
    expect(resolveCustomerQrTarget("http://localhost:5173/track/trk-456")).toBe("/track/trk-456");
    expect(resolveCustomerQrTarget("  rawToken123  ")).toBe("/s/rawToken123");
  });

  it("rejects empty, whitespace-containing, or unrelated URLs", () => {
    expect(resolveCustomerQrTarget("")).toBeNull();
    expect(resolveCustomerQrTarget("   ")).toBeNull();
    expect(resolveCustomerQrTarget("two tokens")).toBeNull();
    expect(resolveCustomerQrTarget("https://tap2print.example/login")).toBeNull();
  });
});

describe("LandingPage", () => {
  it("opens the shop QR modal on click, validates input, and navigates to the shop route", async () => {
    const user = userEvent.setup();
    renderLanding();

    await user.click(screen.getByRole("button", { name: "I have a shop QR" }));

    expect(screen.getByRole("dialog", { name: "Open a shop QR" })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Open upload page" }));
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Enter a valid Tap2Print shop QR link or code."
    );

    await user.type(screen.getByLabelText("Shop QR link or code"), "http://localhost:5173/s/demo-token");
    await user.click(screen.getByRole("button", { name: "Open upload page" }));

    expect(screen.getByText("Shop QR Route")).toBeInTheDocument();
  });
});

import { QueryClient, QueryClientProvider, useQuery } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PublicTrackingResponse } from "@tap2print/shared";
import { api } from "@/lib/api";
import { PaymentSection } from "./PaymentSection";

vi.mock("@/lib/api", () => ({
  api: {
    publicApi: {
      selectPaymentMethod: vi.fn(),
      requestUpiIntent: vi.fn(),
      submitUpiPayment: vi.fn()
    }
  }
}));

const base: PublicTrackingResponse = {
  status: "QUEUED",
  timeline: [],
  expiresAt: new Date(Date.now() + 3_600_000).toISOString(),
  documentDeletedAt: null,
  options: { copies: 1, color: "BW", paperSize: "A4", duplex: false },
  pageCount: 2,
  amountDueMinor: 400,
  paymentMethod: null,
  paymentStatus: "UNPAID",
  paymentReference: null,
  paidAt: null,
  upiEnabled: true,
  cashEnabled: true,
  upiId: "shop@okaxis",
  upiPayeeName: "Test Shop",
  shopName: "Test Shop"
};

function Harness({ initial }: { initial: PublicTrackingResponse }) {
  const query = useQuery({
    queryKey: ["track", "token-123"],
    queryFn: () => initial,
    initialData: initial,
    staleTime: Infinity
  });
  return <PaymentSection trackingToken="token-123" data={query.data ?? initial} />;
}

function renderSection(overrides: Partial<PublicTrackingResponse> = {}) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <Harness initial={{ ...base, ...overrides }} />
    </QueryClientProvider>
  );
}

describe("PaymentSection", () => {
  beforeEach(() => {
    vi.mocked(api.publicApi.selectPaymentMethod).mockReset();
    vi.mocked(api.publicApi.requestUpiIntent).mockReset();
    vi.mocked(api.publicApi.submitUpiPayment).mockReset();
  });

  it("shows the exact amount and records the cash choice", async () => {
    const user = userEvent.setup();
    vi.mocked(api.publicApi.selectPaymentMethod).mockResolvedValue({
      ...base,
      paymentMethod: "CASH"
    });

    renderSection();
    expect(screen.getByTestId("amount-due")).toHaveTextContent("4.00");
    expect(screen.getByText("Pay by cash")).toBeInTheDocument();
    expect(screen.getByText("Pay by UPI")).toBeInTheDocument();

    await user.click(screen.getByText("Pay by cash"));

    expect(api.publicApi.selectPaymentMethod).toHaveBeenCalledWith("token-123", "CASH");
    await waitFor(() =>
      expect(screen.getByText(/in cash at the counter/i)).toBeInTheDocument()
    );
  });

  it("shows a UPI QR and lets the customer submit an optional UTR", async () => {
    const user = userEvent.setup();
    vi.mocked(api.publicApi.selectPaymentMethod).mockResolvedValue({
      ...base,
      paymentMethod: "UPI"
    });
    vi.mocked(api.publicApi.requestUpiIntent).mockResolvedValue({
      upiUri:
        "upi://pay?pa=shop%40okaxis&pn=Test+Shop&am=4.00&cu=INR&tn=Order+12345678",
      amountMinor: 400,
      currency: "INR",
      upiId: "shop@okaxis",
      payeeName: "Test Shop"
    });
    vi.mocked(api.publicApi.submitUpiPayment).mockResolvedValue({
      ...base,
      paymentMethod: "UPI",
      paymentStatus: "PENDING_VERIFICATION",
      paymentReference: "UTR123456"
    });

    renderSection();
    await user.click(screen.getByText("Pay by UPI"));

    expect(api.publicApi.selectPaymentMethod).toHaveBeenCalledWith("token-123", "UPI");
    await waitFor(() => expect(api.publicApi.requestUpiIntent).toHaveBeenCalledWith("token-123"));
    expect(await screen.findByTestId("upi-qr")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Copy UPI ID" })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "I have paid" }));
    await screen.findByRole("dialog", { name: "I have paid" });
    await user.type(screen.getByLabelText(/UTR \/ last 4 digits/i), "UTR123456");
    await user.click(screen.getByRole("button", { name: "Submit payment info" }));

    expect(api.publicApi.submitUpiPayment).toHaveBeenCalledWith("token-123", "UTR123456");
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(await screen.findByText(/Waiting for the shop to verify/i)).toBeInTheDocument();
    expect(screen.getByText("Pending check")).toBeInTheDocument();
    expect(screen.getByText(/UTR123456/)).toBeInTheDocument();
  });

  it("shows the paid confirmation after the shopkeeper marks it paid", () => {
    renderSection({
      paymentStatus: "PAID",
      paymentMethod: "UPI",
      paymentReference: "UTR999",
      paidAt: new Date().toISOString()
    });
    expect(screen.getByText("Payment received")).toBeInTheDocument();
    expect(screen.getByText(/Paid .* by UPI/i)).toBeInTheDocument();
    expect(screen.getByText("UTR999")).toBeInTheDocument();
    expect(screen.getByText(/Paid · UPI/)).toBeInTheDocument();
  });

  it("hides payment methods when the shop disabled both", () => {
    renderSection({ cashEnabled: false, upiEnabled: false, upiId: null });
    expect(screen.getByText(/Online payment is not configured/i)).toBeInTheDocument();
    expect(screen.queryByText("Pay by cash")).not.toBeInTheDocument();
    expect(screen.queryByText("Pay by UPI")).not.toBeInTheDocument();
  });
});

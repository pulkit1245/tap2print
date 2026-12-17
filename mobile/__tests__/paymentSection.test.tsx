/// <reference types="jest" />
import type { PublicTrackingResponse } from "@tap2print/shared";
import { QueryClient, QueryClientProvider, useQuery } from "@tanstack/react-query";
import { fireEvent, render, waitFor } from "@testing-library/react-native";
import { PaymentSection } from "@/components/PaymentSection";
import { api } from "@/api/client";

jest.mock("@/api/client", () => ({
  api: {
    publicApi: {
      selectPaymentMethod: jest.fn(),
      requestUpiIntent: jest.fn(),
      submitUpiPayment: jest.fn()
    }
  }
}));

const mockedApi = api as unknown as {
  publicApi: {
    selectPaymentMethod: jest.Mock;
    requestUpiIntent: jest.Mock;
    submitUpiPayment: jest.Mock;
  };
};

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
  return (
    <PaymentSection trackingToken="token-123" data={query.data ?? initial} />
  );
}

jest.setTimeout(30_000);

const clients: QueryClient[] = [];

function renderSection(overrides: Partial<PublicTrackingResponse> = {}) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity } }
  });
  clients.push(client);
  return render(
    <QueryClientProvider client={client}>
      <Harness initial={{ ...base, ...overrides }} />
    </QueryClientProvider>
  );
}

describe("PaymentSection (mobile)", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  afterEach(() => {
    for (const client of clients.splice(0)) {
      client.clear();
    }
  });

  it("shows the amount due and records the cash choice", async () => {
    mockedApi.publicApi.selectPaymentMethod.mockResolvedValue({
      ...base,
      paymentMethod: "CASH"
    });

    const screen = await renderSection();
    expect(screen.getByText("₹4.00")).toBeTruthy();
    expect(screen.getByText("Pay by cash")).toBeTruthy();
    expect(screen.getByText("Pay by UPI")).toBeTruthy();

    await fireEvent.press(screen.getByText("Pay by cash"));

    expect(mockedApi.publicApi.selectPaymentMethod).toHaveBeenCalledWith(
      "token-123",
      "CASH"
    );
    await waitFor(() =>
      expect(screen.getByText(/in cash at the counter/i)).toBeTruthy()
    );
  });

  it("requests a UPI intent and submits the optional UTR", async () => {
    mockedApi.publicApi.selectPaymentMethod.mockResolvedValue({
      ...base,
      paymentMethod: "UPI"
    });
    mockedApi.publicApi.requestUpiIntent.mockResolvedValue({
      upiUri:
        "upi://pay?pa=shop%40okaxis&pn=Test+Shop&am=4.00&cu=INR&tn=Order+12345678",
      amountMinor: 400,
      currency: "INR",
      upiId: "shop@okaxis",
      payeeName: "Test Shop"
    });
    mockedApi.publicApi.submitUpiPayment.mockResolvedValue({
      ...base,
      paymentMethod: "UPI",
      paymentStatus: "PENDING_VERIFICATION",
      paymentReference: "UTR123456"
    });

    const screen = await renderSection();
    await fireEvent.press(screen.getByText("Pay by UPI"));

    expect(mockedApi.publicApi.selectPaymentMethod).toHaveBeenCalledWith(
      "token-123",
      "UPI"
    );
    await waitFor(() =>
      expect(mockedApi.publicApi.requestUpiIntent).toHaveBeenCalledWith("token-123")
    );
    expect(await screen.findByText("Open UPI app")).toBeTruthy();
    expect(screen.getByText("Copy UPI ID")).toBeTruthy();

    await fireEvent.press(screen.getByText("I have paid"));
    expect(await screen.findByText("Submit payment info")).toBeTruthy();
    await fireEvent.changeText(
      screen.getByPlaceholderText(/123456789012/),
      "UTR123456"
    );
    await fireEvent.press(screen.getByText("Submit payment info"));

    expect(mockedApi.publicApi.submitUpiPayment).toHaveBeenCalledWith(
      "token-123",
      "UTR123456"
    );
    await waitFor(() =>
      expect(screen.getByText(/Waiting for the shop to verify/i)).toBeTruthy()
    );
    expect(screen.getByText("Pending check")).toBeTruthy();
    expect(screen.getByText(/UTR123456/)).toBeTruthy();
  });

  it("shows the paid summary with method and reference", async () => {
    const screen = await renderSection({
      paymentStatus: "PAID",
      paymentMethod: "UPI",
      paymentReference: "UTR999",
      paidAt: new Date("2026-12-19T10:00:00Z").toISOString()
    });
    expect(screen.getByText("Payment received")).toBeTruthy();
    expect(screen.getByText(/Paid ₹4\.00 by UPI/)).toBeTruthy();
    expect(screen.getByText("UTR999")).toBeTruthy();
  });

  it("hides payment methods when the shop disabled both", async () => {
    const screen = await renderSection({
      cashEnabled: false,
      upiEnabled: false,
      upiId: null
    });
    expect(screen.getByText(/Online payment is not configured/i)).toBeTruthy();
    expect(screen.queryByText("Pay by cash")).toBeNull();
    expect(screen.queryByText("Pay by UPI")).toBeNull();
  });
});

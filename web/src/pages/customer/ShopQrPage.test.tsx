import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { PDFDocument } from "pdf-lib";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ShopQrPage } from "./ShopQrPage";
import { api } from "@/lib/api";
import { uploadToPresignedUrl } from "@/lib/pdf";

vi.mock("@/lib/api", () => ({
  api: {
    publicApi: {
      qrInfo: vi.fn(),
      createUpload: vi.fn(),
      completeUpload: vi.fn(),
      track: vi.fn(),
      deleteDocument: vi.fn()
    }
  }
}));

vi.mock("@/lib/pdf", () => ({
  uploadToPresignedUrl: vi.fn(async () => undefined)
}));

const info = {
  shopName: "Test Shop",
  paperSizes: ["A4"],
  pricePerPageBwMinor: 200,
  pricePerPageColorMinor: 1000,
  maxFileSizeMb: 10,
  maxPagesPerJob: 20,
  maxUploads: 10,
  remainingUploads: 10,
  expiresAt: new Date(Date.now() + 600_000).toISOString(),
  upiEnabled: true,
  cashEnabled: true,
  upiId: "shop@okaxis",
  upiPayeeName: "Test Shop"
};

async function pdfFile(name: string, pages: number): Promise<File> {
  const document = await PDFDocument.create();
  for (let index = 0; index < pages; index += 1) {
    document.addPage();
  }
  const bytes = await document.save();
  return new File([new Uint8Array(bytes).buffer], name, { type: "application/pdf" });
}

function renderPage() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } }
  });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={["/s/token-123"]}>
        <Routes>
          <Route path="/s/:token" element={<ShopQrPage />} />
          <Route path="/track/:trackingToken" element={<p>Tracking route</p>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>
  );
}

describe("ShopQrPage multi-file upload", () => {
  beforeEach(() => {
    vi.mocked(api.publicApi.qrInfo).mockResolvedValue(info);
    vi.mocked(uploadToPresignedUrl).mockClear();
  });

  it("adds multiple files, shows total pages and price, reorders, and removes", async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByRole("heading", { name: /Test Shop/ });

    const input = screen.getByLabelText("Choose files");
    await user.upload(input, [await pdfFile("first.pdf", 1), await pdfFile("second.pdf", 2)]);

    await waitFor(() =>
      expect(screen.getByTestId("total-pages")).toHaveTextContent("3")
    );
    expect(screen.getByTestId("price-total")).toHaveTextContent("6.00");

    const list = screen.getByRole("list", { name: "Selected files" });
    expect(within(list).getAllByRole("listitem")[0]).toHaveTextContent("first.pdf");

    await user.click(within(list).getAllByRole("button", { name: "Up" })[1] as HTMLElement);
    expect(within(list).getAllByRole("listitem")[0]).toHaveTextContent("second.pdf");

    const firstRow = screen.getByText("first.pdf").closest("li");
    expect(firstRow).not.toBeNull();
    await user.click(within(firstRow as HTMLElement).getByRole("button", { name: "Remove" }));

    await waitFor(() =>
      expect(screen.getByTestId("total-pages")).toHaveTextContent("2")
    );
    expect(screen.queryByText("first.pdf")).not.toBeInTheDocument();
  });

  it("uploads separate jobs with distinct idempotency keys and shows a batch confirmation", async () => {
    const user = userEvent.setup();
    let uploadCount = 0;
    vi.mocked(api.publicApi.createUpload).mockImplementation(async () => {
      uploadCount += 1;
      return {
        jobId: `job-${uploadCount}`,
        uploadUrl: `https://upload.example/${uploadCount}`,
        uploadToken: `upload-token-${uploadCount}`,
        expiresInSeconds: 300
      };
    });
    vi.mocked(api.publicApi.completeUpload).mockImplementation(async (jobId: string) => ({
      trackingToken: `track-${jobId}`,
      pickupCode: jobId.endsWith("1") ? "111111" : "222222",
      expiresAt: new Date(Date.now() + 3_600_000).toISOString()
    }));

    renderPage();
    await screen.findByRole("heading", { name: /Test Shop/ });
    await user.upload(screen.getByLabelText("Choose files"), [
      await pdfFile("one.pdf", 1),
      await pdfFile("two.pdf", 1)
    ]);
    await waitFor(() =>
      expect(screen.getByTestId("total-pages")).toHaveTextContent("2")
    );

    await user.click(screen.getByRole("radio", { name: /Print as separate jobs/ }));
    await user.click(screen.getByRole("button", { name: "Upload 2 jobs" }));

    await screen.findByRole("heading", { name: "Batch uploaded" });
    expect(screen.getAllByTestId("batch-pickup-code")).toHaveLength(2);
    expect(screen.getByText("111111")).toBeInTheDocument();
    expect(screen.getByText("222222")).toBeInTheDocument();

    expect(api.publicApi.createUpload).toHaveBeenCalledTimes(2);
    const keys = vi
      .mocked(api.publicApi.createUpload)
      .mock.calls.map((call) => call[2]);
    expect(new Set(keys).size).toBe(2);
    expect(uploadToPresignedUrl).toHaveBeenCalledTimes(2);
  });

  it("uploads PDF and office documents as ordered server-merged parts", async () => {
    const user = userEvent.setup();
    vi.mocked(api.publicApi.createUpload).mockResolvedValue({
      jobId: "job-combined",
      uploadUrl: "https://upload.example/placeholder",
      uploadToken: "upload-token",
      expiresInSeconds: 300,
      uploads: [
        { index: 0, uploadUrl: "https://upload.example/part-0", expiresInSeconds: 300 },
        { index: 1, uploadUrl: "https://upload.example/part-1", expiresInSeconds: 300 }
      ]
    });
    vi.mocked(api.publicApi.completeUpload).mockResolvedValue({
      trackingToken: "track-combined",
      pickupCode: "333333",
      expiresAt: new Date(Date.now() + 3_600_000).toISOString()
    });

    renderPage();
    await screen.findByRole("heading", { name: /Test Shop/ });
    const pdf = await pdfFile("doc.pdf", 1);
    const docx = new File([new Uint8Array([0x50, 0x4b, 0x03, 0x04])], "letter.docx", {
      type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
    });
    await user.upload(screen.getByLabelText("Choose files"), [pdf, docx]);

    await waitFor(() =>
      expect(screen.getByTestId("total-pages")).toHaveTextContent("1+")
    );
    expect(
      screen.getAllByText(/Page count confirmed after upload/).length
    ).toBeGreaterThanOrEqual(1);
    expect(screen.getByText(/merged into one PDF/i)).toBeInTheDocument();
    expect(
      screen.getByRole("radio", { name: /Print as separate jobs/ })
    ).toBeInTheDocument();
    expect(
      screen.getByRole("radio", { name: /Combine into one print job/ })
    ).toBeEnabled();

    await user.click(screen.getByRole("button", { name: "Upload and continue" }));

    await waitFor(() => expect(api.publicApi.createUpload).toHaveBeenCalledTimes(1));
    const createdBody = vi.mocked(api.publicApi.createUpload).mock.calls[0]?.[1] as {
      parts?: Array<{ filename: string; contentType: string }>;
    };
    expect(createdBody.parts).toHaveLength(2);
    expect(createdBody.parts?.[0]?.filename).toBe("doc.pdf");
    expect(createdBody.parts?.[1]?.filename).toBe("letter.docx");
    expect(createdBody.parts?.[1]?.contentType).toBe(
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
    );

    await waitFor(() => expect(api.publicApi.completeUpload).toHaveBeenCalledTimes(1));
    expect(uploadToPresignedUrl).toHaveBeenCalledTimes(2);
    expect(vi.mocked(uploadToPresignedUrl).mock.calls[0]?.[0]).toBe(
      "https://upload.example/part-0"
    );
    expect(vi.mocked(uploadToPresignedUrl).mock.calls[1]?.[0]).toBe(
      "https://upload.example/part-1"
    );
  });
});

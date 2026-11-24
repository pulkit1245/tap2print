import { expect, test } from "@playwright/test";
import { fileURLToPath } from "node:url";

const API_URL = process.env.E2E_API_URL ?? "http://localhost:8080";
const PDF_FIXTURE = fileURLToPath(new URL("./fixtures/one-page.pdf", import.meta.url));

test("customer upload appears in the shop queue and the claim is reflected in tracking", async ({
  browser,
  request
}) => {
  const suffix = Date.now();
  const email = `e2e-shop-${suffix}@example.com`;
  const password = "password123";
  const shopName = `E2E Print Shop ${suffix}`;
  const label = `E2E document ${suffix}`;

  const registered = await request.post(`${API_URL}/api/v1/auth/register`, {
    data: { email, password, displayName: "E2E Shopkeeper", role: "SHOPKEEPER" }
  });
  expect(registered.status()).toBe(201);
  const auth = (await registered.json()) as { accessToken: string };
  const authHeaders = { Authorization: `Bearer ${auth.accessToken}` };

  const createdShop = await request.post(`${API_URL}/api/v1/shops`, {
    headers: authHeaders,
    data: { name: shopName, address: "E2E street", timezone: "Asia/Kolkata" }
  });
  expect(createdShop.status()).toBe(201);
  const shop = (await createdShop.json()) as { id: string };

  const settings = await request.patch(`${API_URL}/api/v1/shops/${shop.id}/settings`, {
    headers: authHeaders,
    data: {
      supportedPaperSizes: ["A4"],
      pricePerPageBwMinor: 200,
      pricePerPageColorMinor: 1000,
      duplexDiscountPercent: 10,
      maxFileSizeMb: 10,
      maxPagesPerJob: 20,
      upiId: `e2e${suffix}@upi`
    }
  });
  expect(settings.ok()).toBeTruthy();

  const qr = await request.post(`${API_URL}/api/v1/shops/${shop.id}/qr-sessions`, {
    headers: authHeaders
  });
  expect(qr.status()).toBe(201);
  const session = (await qr.json()) as { url: string };
  const qrToken = session.url.split("/s/")[1];
  expect(qrToken).toBeTruthy();

  const shopContext = await browser.newContext();
  const shopPage = await shopContext.newPage();
  const customerContext = await browser.newContext();
  const customerPage = await customerContext.newPage();

  try {
    // Browser B: shopkeeper login and live queue.
    await shopPage.goto("/login");
    await shopPage.locator("#login-email").fill(email);
    await shopPage.locator("#login-password").fill(password);
    await shopPage.getByRole("button", { name: "Sign in" }).click();
    await expect(shopPage).toHaveURL(/\/app$/);
    await shopPage.locator("a.card", { hasText: shopName }).click();
    await expect(shopPage).toHaveURL(new RegExp(`/app/shops/${shop.id}/queue`));
    await expect(shopPage.getByRole("heading", { name: "Live queue" })).toBeVisible();

    // Browser A: anonymous QR upload with a real PDF.
    await customerPage.goto(`/s/${qrToken}`);
    await expect(
      customerPage.getByRole("heading", { name: new RegExp(shopName) })
    ).toBeVisible();
    await customerPage.locator("#pdf-input").setInputFiles(PDF_FIXTURE);
    await expect(customerPage.locator("#copies")).toBeVisible({ timeout: 30_000 });
    await expect(customerPage.getByTestId("total-pages")).toHaveTextContent("1");
    await expect(customerPage.getByTestId("price-total")).toContainText("2.00");
    await customerPage.locator("#customer-label").fill(label);
    await customerPage.getByRole("button", { name: "Upload and continue" }).click();
    await expect(customerPage).toHaveURL(/\/track\/[^/]+$/, { timeout: 45_000 });
    await expect(customerPage.getByText("Upload complete")).toBeVisible();
    await expect(customerPage.getByTestId("pickup-code")).toHaveText(/^\d{6}$/);

    // The upload shows up in browser B's queue without a manual reload.
    const jobCard = shopPage.locator(".job-card", { hasText: label });
    await expect(jobCard).toBeVisible({ timeout: 45_000 });

    // Browser B claims the job.
    await jobCard.getByRole("button", { name: "Claim" }).click();
    const dialog = shopPage.getByRole("dialog");
    await expect(dialog).toBeVisible({ timeout: 45_000 });
    await expect(dialog.getByRole("heading", { name: "Print preview" })).toBeVisible();

    // The claim is reflected in browser A's tracking page (5s polling).
    await expect(
      customerPage.getByText("Printing", { exact: true }).first()
    ).toBeVisible({ timeout: 45_000 });

    // Return the job to the queue so the fixture leaves no printing job stuck.
    await dialog.getByRole("button", { name: "Report failure" }).click();
    await expect(dialog.getByRole("heading", { name: "What went wrong?" })).toBeVisible();
    await dialog.getByRole("button", { name: "Report failure" }).click();
    await expect(dialog).toBeHidden({ timeout: 20_000 });
  } finally {
    await customerContext.close();
    await shopContext.close();
  }
});

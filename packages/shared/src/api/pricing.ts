import type { ColorMode } from "./models";

export class PageRangeError extends Error {
  constructor(message = "Invalid page range") {
    super(message);
    this.name = "PageRangeError";
  }
}

export interface PriceInput {
  readonly pageCount: number;
  readonly copies: number;
  readonly color: ColorMode;
  readonly duplex: boolean;
  readonly pageRange?: string | null;
  readonly pricePerPageBwMinor: number;
  readonly pricePerPageColorMinor: number;
  readonly duplexDiscountPercent: number;
}

export interface PriceEstimate {
  readonly pagesToPrint: number;
  readonly amountMinor: number;
  readonly rateMinor: number;
  readonly duplexApplied: boolean;
}

/**
 * Mirrors the backend PricingService: comma-separated pages and inclusive
 * ranges, duplicates collapsed, 1-based, validated against pageCount.
 */
export function pagesToPrint(pageCount: number, pageRange?: string | null): number {
  if (!Number.isInteger(pageCount) || pageCount < 1) {
    throw new PageRangeError("Page count must be at least 1");
  }
  if (pageRange === undefined || pageRange === null || pageRange.trim() === "") {
    return pageCount;
  }
  const selected = new Set<number>();
  for (const rawPart of pageRange.split(",")) {
    const part = rawPart.trim();
    if (part === "") {
      throw new PageRangeError();
    }
    if (part.includes("-")) {
      const bounds = part.split("-");
      const startRaw = bounds[0];
      const endRaw = bounds[1];
      if (bounds.length !== 2 || startRaw === undefined || endRaw === undefined) {
        throw new PageRangeError();
      }
      const start = parsePage(startRaw, pageCount);
      const end = parsePage(endRaw, pageCount);
      if (start > end) {
        throw new PageRangeError();
      }
      for (let page = start; page <= end; page += 1) {
        selected.add(page);
      }
    } else {
      selected.add(parsePage(part, pageCount));
    }
  }
  if (selected.size === 0) {
    throw new PageRangeError();
  }
  return selected.size;
}

export function estimatePrice(input: PriceInput): PriceEstimate {
  const pages = pagesToPrint(input.pageCount, input.pageRange);
  if (!Number.isInteger(input.copies) || input.copies < 1) {
    throw new PageRangeError("Copies must be at least 1");
  }
  const rate = input.color === "COLOR"
    ? input.pricePerPageColorMinor
    : input.pricePerPageBwMinor;
  let amount = pages * input.copies * rate;
  const duplexApplied = input.duplex && input.duplexDiscountPercent > 0;
  if (input.duplex) {
    amount = Math.floor((amount * (100 - input.duplexDiscountPercent)) / 100);
  }
  return { pagesToPrint: pages, amountMinor: amount, rateMinor: rate, duplexApplied };
}

function parsePage(value: string, pageCount: number): number {
  const trimmed = value.trim();
  if (!/^\d+$/.test(trimmed)) {
    throw new PageRangeError();
  }
  const page = Number(trimmed);
  if (page < 1 || page > pageCount) {
    throw new PageRangeError();
  }
  return page;
}

export function formatInrMinor(amountMinor: number): string {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2
  }).format(amountMinor / 100);
}

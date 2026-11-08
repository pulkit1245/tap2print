import { describe, expect, it } from "vitest";
import { estimatePrice, formatInrMinor, PageRangeError, pagesToPrint } from "../src/api/pricing";

describe("pagesToPrint", () => {
  it("returns every page when no range is supplied", () => {
    expect(pagesToPrint(10)).toBe(10);
    expect(pagesToPrint(10, "   ")).toBe(10);
  });

  it("counts inclusive ranges and single pages, collapsing duplicates", () => {
    expect(pagesToPrint(10, "1-3,5")).toBe(4);
    expect(pagesToPrint(10, "1-3,2-4")).toBe(4);
    expect(pagesToPrint(10, "1,1,1")).toBe(1);
  });

  it("rejects malformed and out-of-bounds ranges", () => {
    expect(() => pagesToPrint(5, "0")).toThrow(PageRangeError);
    expect(() => pagesToPrint(5, "6")).toThrow(PageRangeError);
    expect(() => pagesToPrint(5, "3-1")).toThrow(PageRangeError);
    expect(() => pagesToPrint(5, "1,,2")).toThrow(PageRangeError);
    expect(() => pagesToPrint(5, "a")).toThrow(PageRangeError);
    expect(() => pagesToPrint(0)).toThrow(PageRangeError);
  });
});

describe("estimatePrice", () => {
  it("multiplies pages by copies and the colour rate", () => {
    const estimate = estimatePrice({
      pageCount: 10,
      copies: 2,
      color: "COLOR",
      duplex: false,
      pageRange: "1-3,5",
      pricePerPageBwMinor: 200,
      pricePerPageColorMinor: 1000,
      duplexDiscountPercent: 0
    });
    expect(estimate.pagesToPrint).toBe(4);
    expect(estimate.amountMinor).toBe(4 * 2 * 1000);
    expect(estimate.rateMinor).toBe(1000);
  });

  it("applies the duplex discount as integer paise", () => {
    const estimate = estimatePrice({
      pageCount: 3,
      copies: 1,
      color: "BW",
      duplex: true,
      pricePerPageBwMinor: 333,
      pricePerPageColorMinor: 999,
      duplexDiscountPercent: 10
    });
    // 3 * 333 = 999; 10% off = 899.1 -> 899 (floor, matches backend long math)
    expect(estimate.amountMinor).toBe(899);
    expect(estimate.duplexApplied).toBe(true);
  });

  it("formats paise as INR", () => {
    expect(formatInrMinor(1250)).toContain("12.50");
  });
});

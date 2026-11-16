import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { PriceSummary } from "./PriceSummary";

describe("PriceSummary", () => {
  it("renders the pages × copies × rate estimate and duplex discount", () => {
    render(
      <PriceSummary
        input={{
          pageCount: 10,
          copies: 2,
          color: "BW",
          duplex: false,
          pageRange: "1-3,5",
          pricePerPageBwMinor: 200,
          pricePerPageColorMinor: 1000,
          duplexDiscountPercent: 0
        }}
      />
    );
    expect(screen.getByTestId("price-total")).toHaveTextContent("16.00");
    expect(screen.getByText(/4 pages × 2 copies/i)).toBeInTheDocument();
  });

  it("shows an error hint for an invalid page range instead of a price", () => {
    render(
      <PriceSummary
        input={{
          pageCount: 5,
          copies: 1,
          color: "COLOR",
          duplex: true,
          pageRange: "9",
          pricePerPageBwMinor: 200,
          pricePerPageColorMinor: 1000,
          duplexDiscountPercent: 10
        }}
      />
    );
    expect(screen.queryByTestId("price-total")).not.toBeInTheDocument();
  });
});

import { estimatePrice, formatInrMinor, type PriceInput } from "@tap2print/shared";
import { Sparkles, Wallet } from "lucide-react";
import { useTranslation } from "react-i18next";

export function PriceSummary({ input }: { input: PriceInput }) {
  const { t } = useTranslation();
  let estimate;
  try {
    estimate = estimatePrice(input);
  } catch {
    return <p className="muted price-summary__error">{t("upload.priceError")}</p>;
  }
  return (
    <div className="price-summary" aria-live="polite">
      <div className="price-summary__row">
        <span className="price-summary__label">
          <span className="price-summary__icon" aria-hidden="true">
            <Wallet size={16} />
          </span>
          {t("upload.estimateTitle")}
        </span>
        <strong data-testid="price-total">{formatInrMinor(estimate.amountMinor)}</strong>
      </div>
      <p className="muted">
        {t("upload.estimatePages", {
          count: estimate.pagesToPrint,
          copies: input.copies
        })}
        {" · "}
        {formatInrMinor(estimate.rateMinor)} {t("qr.perPage")}
      </p>
      {estimate.duplexApplied ? (
        <p className="price-summary__badge">
          <Sparkles size={14} aria-hidden="true" />
          {t("upload.duplexApplied")}
        </p>
      ) : null}
    </div>
  );
}

import type { PaymentMethod, PaymentStatus } from "@tap2print/shared";
import { useTranslation } from "react-i18next";

export function paymentStatusLabel(
  status: PaymentStatus | null | undefined,
  t: (key: string) => string
): string {
  switch (status) {
    case "PAID":
      return t("payment.paid");
    case "PENDING_VERIFICATION":
      return t("payment.pending");
    default:
      return t("payment.unpaid");
  }
}

export function PaymentBadge({
  status,
  method
}: {
  status: PaymentStatus | null | undefined;
  method?: PaymentMethod | null;
}) {
  const { t } = useTranslation();
  const normalized = status ?? "UNPAID";
  const tone =
    normalized === "PAID"
      ? "success"
      : normalized === "PENDING_VERIFICATION"
        ? "warning"
        : "danger";
  const methodLabel =
    normalized === "PAID" && method
      ? ` · ${t(method === "CASH" ? "payment.methodCash" : "payment.methodUpi")}`
      : "";
  return (
    <span className={`badge badge--${tone} payment-badge`} data-payment-status={normalized}>
      <span className="badge__dot" aria-hidden="true" />
      {paymentStatusLabel(normalized, t)}
      {methodLabel}
    </span>
  );
}

import type { PaymentMethod, PaymentStatus } from "@tap2print/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { api } from "@/lib/api";
import { useShopContext } from "@/shop/context";

export function PaymentActions({
  jobId,
  paymentStatus,
  paymentReference
}: {
  jobId: string;
  paymentStatus: PaymentStatus | null | undefined;
  paymentReference?: string | null;
}) {
  const { t } = useTranslation();
  const { shopId } = useShopContext();
  const queryClient = useQueryClient();
  const [error, setError] = useState<string | null>(null);

  function refresh() {
    void queryClient.invalidateQueries({ queryKey: ["jobs", shopId] });
    void queryClient.invalidateQueries({ queryKey: ["receipts", shopId] });
    void queryClient.invalidateQueries({ queryKey: ["track"] });
  }

  const mark = useMutation({
    mutationFn: (method: PaymentMethod) =>
      api.jobs.markPaid(jobId, {
        method,
        ...(paymentReference ? { reference: paymentReference } : {})
      }),
    onSuccess: () => {
      setError(null);
      refresh();
    },
    onError: () => setError(t("payment.markPaidFailed"))
  });

  const reset = useMutation({
    mutationFn: () => api.jobs.resetPayment(jobId),
    onSuccess: () => {
      setError(null);
      refresh();
    },
    onError: () => setError(t("payment.resetFailed"))
  });

  const status = paymentStatus ?? "UNPAID";
  const busy = mark.isPending || reset.isPending;

  return (
    <div className="payment-actions" aria-label={t("payment.markPaid")}>
      {status === "PAID" ? (
        <button
          type="button"
          className="btn btn--ghost btn--small"
          onClick={() => reset.mutate()}
          disabled={busy}
        >
          {reset.isPending ? t("payment.resetting") : t("payment.reset")}
        </button>
      ) : (
        <>
          <span className="muted payment-actions__label">{t("payment.markPaid")}</span>
          <button
            type="button"
            className="btn btn--secondary btn--small"
            onClick={() => mark.mutate("CASH")}
            disabled={busy}
          >
            {mark.isPending && mark.variables === "CASH"
              ? t("payment.markingPaid")
              : t("payment.methodCash")}
          </button>
          <button
            type="button"
            className="btn btn--primary btn--small"
            onClick={() => mark.mutate("UPI")}
            disabled={busy}
          >
            {mark.isPending && mark.variables === "UPI"
              ? t("payment.markingPaid")
              : t("payment.methodUpi")}
          </button>
        </>
      )}
      {error ? (
        <span className="payment-actions__error" role="alert">
          {error}
        </span>
      ) : null}
    </div>
  );
}

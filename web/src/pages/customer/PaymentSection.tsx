import { formatInrMinor, type PaymentMethod, type PaymentStatus } from "@tap2print/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { QRCodeSVG } from "qrcode.react";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { CopyButton } from "@/components/CopyButton";
import { Modal } from "@/components/Modal";
import { PaymentBadge } from "@/components/PaymentBadge";
import { InlineNotice } from "@/components/StateViews";
import { api } from "@/lib/api";

function isMobileBrowser(): boolean {
  if (typeof navigator === "undefined") {
    return false;
  }
  const ua = navigator.userAgent ?? "";
  if (/Android|iPhone|iPad|iPod|Mobile|webOS|BlackBerry/i.test(ua)) {
    return true;
  }
  if (typeof window !== "undefined" && typeof window.matchMedia === "function") {
    return window.matchMedia("(pointer: coarse)").matches;
  }
  return false;
}

const PAYABLE_STATUSES = ["QUEUED", "SCHEDULED", "PRINTING", "PRINTED", "PRINT_FAILED"];

export function PaymentSection({
  trackingToken,
  data
}: {
  trackingToken: string;
  data: {
    status: string;
    amountDueMinor: number;
    paymentMethod: PaymentMethod | null;
    paymentStatus: PaymentStatus;
    paymentReference: string | null;
    paidAt: string | null;
    upiEnabled: boolean;
    cashEnabled: boolean;
    upiId: string | null;
    upiPayeeName: string | null;
    shopName: string;
  };
}) {
  const { t, i18n } = useTranslation();
  const queryClient = useQueryClient();
  const [intent, setIntent] = useState<{
    upiUri: string;
    upiId: string;
    payeeName: string;
  } | null>(null);
  const [confirmPaid, setConfirmPaid] = useState(false);
  const [reference, setReference] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const key = useMemo(() => ["track", trackingToken] as const, [trackingToken]);

  const selectMethod = useMutation({
    mutationFn: (method: PaymentMethod) =>
      api.publicApi.selectPaymentMethod(trackingToken, method),
    onSuccess: (updated) => {
      setError(null);
      setSubmitError(null);
      if (updated.paymentMethod !== "UPI") {
        setIntent(null);
      }
      queryClient.setQueryData(key, updated);
    },
    onError: () => setError(t("track.paymentFailed"))
  });

  const startUpi = useMutation({
    mutationFn: async () => {
      const selected = await api.publicApi.selectPaymentMethod(trackingToken, "UPI");
      const nextIntent = await api.publicApi.requestUpiIntent(trackingToken);
      return { selected, intent: nextIntent };
    },
    onSuccess: ({ selected, intent: nextIntent }) => {
      setError(null);
      setSubmitError(null);
      setIntent({
        upiUri: nextIntent.upiUri,
        upiId: nextIntent.upiId,
        payeeName: nextIntent.payeeName
      });
      queryClient.setQueryData(key, { ...selected, paymentMethod: "UPI" });
    },
    onError: () => setError(t("track.paymentFailed"))
  });

  const submitPayment = useMutation({
    mutationFn: (value: string) =>
      api.publicApi.submitUpiPayment(trackingToken, value.trim() || undefined),
    onSuccess: (updated) => {
      setError(null);
      setSubmitError(null);
      setConfirmPaid(false);
      setReference("");
      setIntent(null);
      queryClient.setQueryData(key, updated);
    },
    onError: () => setSubmitError(t("track.paymentFailed"))
  });

  const status = data.paymentStatus ?? "UNPAID";
  const amount = data.amountDueMinor;
  const payable = PAYABLE_STATUSES.includes(data.status);
  const mobileUpi = isMobileBrowser();

  if (!payable && status !== "PAID" && status !== "PENDING_VERIFICATION") {
    return null;
  }

  const header = (
    <div className="row-between">
      <h2>{t("track.paymentTitle")}</h2>
      <PaymentBadge status={status} method={data.paymentMethod} />
    </div>
  );

  if (status === "PAID") {
    const methodLabel =
      data.paymentMethod === "CASH"
        ? t("payment.methodCash")
        : data.paymentMethod === "UPI"
          ? t("payment.methodUpi")
          : "—";
    return (
      <section className="card payment-card" aria-label={t("track.paymentTitle")}>
        {header}
        <p className="payment-card__amount">{formatInrMinor(amount)}</p>
        <div className="payment-paid">
          <h3>{t("track.paymentPaidTitle")}</h3>
          <p className="muted">
            {t("track.paymentPaidBody", {
              amount: formatInrMinor(amount),
              method: methodLabel
            })}
          </p>
          <dl className="definition-list definition-list--compact">
            <div>
              <dt>{t("payment.method")}</dt>
              <dd>{methodLabel}</dd>
            </div>
            {data.paymentReference ? (
              <div>
                <dt>{t("track.paymentReference")}</dt>
                <dd>{data.paymentReference}</dd>
              </div>
            ) : null}
            {data.paidAt ? (
              <div>
                <dt>{t("track.paymentPaidAt")}</dt>
                <dd>
                  {new Intl.DateTimeFormat(i18n.language === "hi" ? "hi-IN" : "en-IN", {
                    dateStyle: "medium",
                    timeStyle: "short"
                  }).format(new Date(data.paidAt))}
                </dd>
              </div>
            ) : null}
          </dl>
        </div>
      </section>
    );
  }

  if (status === "PENDING_VERIFICATION") {
    return (
      <section className="card payment-card" aria-label={t("track.paymentTitle")}>
        {header}
        <p className="payment-card__amount">{formatInrMinor(amount)}</p>
        <InlineNotice tone="success">
          <strong>{t("track.paymentPendingTitle")}</strong>{" "}
          {t("track.paymentPendingBody")}
        </InlineNotice>
        {data.paymentReference ? (
          <p className="muted">
            {t("track.paymentReference")}: <strong>{data.paymentReference}</strong>
          </p>
        ) : null}
        {data.cashEnabled ? (
          <div className="payment-actions">
            <button
              type="button"
              className="btn btn--secondary btn--small"
              onClick={() => selectMethod.mutate("CASH")}
              disabled={selectMethod.isPending || startUpi.isPending}
            >
              {t("track.payByCash")}
            </button>
          </div>
        ) : null}
        {error ? <InlineNotice tone="error">{error}</InlineNotice> : null}
      </section>
    );
  }

  const upiPanel =
    data.paymentMethod === "UPI" ? (
      intent ? (
        <div className="payment-upi">
          <p>
            {t("track.upiInstruction", {
              amount: formatInrMinor(amount),
              payee: intent.payeeName
            })}
          </p>
          {mobileUpi ? (
            <a className="btn btn--primary" href={intent.upiUri} data-testid="upi-open-app">
              {t("track.upiOpenApp")}
            </a>
          ) : (
            <div className="payment-upi__desktop">
              <p className="muted">{t("track.upiScanQr")}</p>
              <div className="upi__code" data-testid="upi-qr">
                <QRCodeSVG value={intent.upiUri} size={168} level="M" />
              </div>
            </div>
          )}
          <div className="payment-upi__meta">
            <div>
              <span className="muted">{t("track.upiIdLabel")}</span>
              <strong>{intent.upiId}</strong>
            </div>
            <div>
              <span className="muted">{t("track.upiPayee")}</span>
              <strong>{intent.payeeName}</strong>
            </div>
            <CopyButton value={intent.upiId} label={t("track.upiCopyId")} />
          </div>
          <button
            type="button"
            className="btn btn--primary"
            onClick={() => {
              setSubmitError(null);
              setConfirmPaid(true);
            }}
          >
            {t("track.iHavePaid")}
          </button>
        </div>
      ) : (
        <div className="payment-upi">
          <p className="muted">
            {t("track.upiInstruction", {
              amount: formatInrMinor(amount),
              payee: data.upiPayeeName ?? data.shopName
            })}
          </p>
          <button
            type="button"
            className="btn btn--primary"
            onClick={() => startUpi.mutate()}
            disabled={startUpi.isPending}
          >
            {startUpi.isPending ? t("common.loading") : t("track.payByUpi")}
          </button>
        </div>
      )
    ) : null;

  return (
    <section className="card payment-card" aria-label={t("track.paymentTitle")}>
      {header}
      <p className="muted">{t("track.amountDue")}</p>
      <p className="payment-card__amount" data-testid="amount-due">
        {formatInrMinor(amount)}
      </p>

      {data.paymentMethod === "CASH" ? (
        <div className="payment-cash">
          <InlineNotice tone="info">
            {t("track.cashInstruction", { amount: formatInrMinor(amount) })}
          </InlineNotice>
          {data.upiEnabled ? (
            <button
              type="button"
              className="btn btn--secondary btn--small"
              onClick={() => startUpi.mutate()}
              disabled={startUpi.isPending}
            >
              {t("track.payByUpi")}
            </button>
          ) : null}
        </div>
      ) : data.paymentMethod === "UPI" ? (
        upiPanel
      ) : !data.cashEnabled && !data.upiEnabled ? (
        <p className="muted">{t("track.noPaymentMethods")}</p>
      ) : (
        <>
          <p>{t("track.choosePaymentMethod")}</p>
          <div className="payment-choices">
            {data.cashEnabled ? (
              <button
                type="button"
                className="btn btn--secondary"
                onClick={() => selectMethod.mutate("CASH")}
                disabled={selectMethod.isPending || startUpi.isPending}
              >
                {t("track.payByCash")}
              </button>
            ) : null}
            {data.upiEnabled ? (
              <button
                type="button"
                className="btn btn--primary"
                onClick={() => startUpi.mutate()}
                disabled={selectMethod.isPending || startUpi.isPending}
              >
                {t("track.payByUpi")}
              </button>
            ) : null}
          </div>
        </>
      )}

      {error ? <InlineNotice tone="error">{error}</InlineNotice> : null}

      {confirmPaid ? (
        <Modal
          title={t("track.confirmPaidTitle")}
          onClose={() => setConfirmPaid(false)}
          footer={
            <>
              <button
                type="button"
                className="btn btn--secondary"
                onClick={() => setConfirmPaid(false)}
              >
                {t("common.cancel")}
              </button>
              <button
                type="button"
                className="btn btn--primary"
                onClick={() => submitPayment.mutate(reference)}
                disabled={submitPayment.isPending}
              >
                {submitPayment.isPending
                  ? t("track.submittingPayment")
                  : t("track.submitPayment")}
              </button>
            </>
          }
        >
          <p>{t("track.confirmPaidBody")}</p>
          <div className="field">
            <label htmlFor="payment-reference">{t("track.referenceLabel")}</label>
            <input
              id="payment-reference"
              maxLength={64}
              value={reference}
              onChange={(event) => setReference(event.target.value)}
              placeholder={t("track.referencePlaceholder")}
              autoComplete="off"
            />
          </div>
          {submitError ? <InlineNotice tone="error">{submitError}</InlineNotice> : null}
        </Modal>
      ) : null}
    </section>
  );
}

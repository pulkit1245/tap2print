import { formatInrMinor } from "@tap2print/shared";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { IndianRupee } from "lucide-react";
import { useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import { useTranslation } from "react-i18next";
import { PageHeading } from "@/components/PageHeading";
import { PaymentBadge } from "@/components/PaymentBadge";
import { EmptyState, ErrorState, LoadingState } from "@/components/StateViews";
import { api } from "@/lib/api";
import { formatDateTime } from "@/lib/format";
import { useShopContext } from "@/shop/context";
import { PaymentActions } from "@/shop/PaymentActions";

export function ReceiptsPage() {
  const { t, i18n } = useTranslation();
  const { shopId } = useShopContext();
  const [page, setPage] = useState(0);

  const receipts = useQuery({
    queryKey: ["receipts", shopId, page],
    queryFn: () => api.receipts.listForShop(shopId, { page, size: 20 }),
    placeholderData: keepPreviousData,
    refetchInterval: 60_000
  });

  return (
    <section className="stack">
      <PageHeading icon={IndianRupee} title={t("receipts.title")} subtitle={t("receipts.subtitle")} />
      {receipts.isPending ? <LoadingState /> : null}
      {receipts.isError ? (
        <ErrorState error={receipts.error} onRetry={() => void receipts.refetch()} />
      ) : null}
      {receipts.isSuccess && receipts.data.content.length === 0 ? (
        <EmptyState title={t("receipts.empty")} />
      ) : null}
      <div className="receipt-list">
        {receipts.data?.content.map((receipt) => (
          <article key={receipt.id} className="card receipt-card">
            <div className="row-between">
              <div>
                <p className="eyebrow">
                  {receipt.type === "REPRINT" ? t("receipts.reprintType") : t("receipts.originalType")}
                </p>
                <h2>{receipt.receiptNumber}</h2>
                <p className="muted">{formatDateTime(receipt.issuedAt, i18n.language)}</p>
              </div>
              <div className="receipt-card__side">
                <PaymentBadge
                  status={receipt.paymentStatus}
                  method={receipt.paymentMethod}
                />
                <strong className="receipt-card__amount">
                  {formatInrMinor(receipt.amountMinor)}
                </strong>
              </div>
            </div>
            <dl className="definition-list definition-list--compact">
              <div>
                <dt>{t("upload.pages")}</dt>
                <dd>{receipt.pages}</dd>
              </div>
              <div>
                <dt>{t("upload.copies")}</dt>
                <dd>{receipt.copies}</dd>
              </div>
              <div>
                <dt>{t("upload.color")}</dt>
                <dd>{receipt.color === "COLOR" ? t("upload.colorMode") : t("upload.bw")}</dd>
              </div>
              <div>
                <dt>{t("upload.duplex")}</dt>
                <dd>{receipt.duplex ? t("common.yes") : t("common.no")}</dd>
              </div>
              <div>
                <dt>{t("receipts.documentDeletedAt")}</dt>
                <dd>
                  {receipt.documentDeletedAt
                    ? formatDateTime(receipt.documentDeletedAt, i18n.language)
                    : t("receipts.notDeleted")}
                </dd>
              </div>
            </dl>
            {receipt.paymentStatus === "PAID" ? (
              <div className="receipt-card__paid">
                <p className="muted">
                  {t("track.paymentPaidBody", {
                    amount: formatInrMinor(receipt.amountDueMinor ?? receipt.amountMinor),
                    method:
                      receipt.paymentMethod === "CASH"
                        ? t("payment.methodCash")
                        : receipt.paymentMethod === "UPI"
                          ? t("payment.methodUpi")
                          : "—"
                  })}
                </p>
                {receipt.paymentReference ? (
                  <p className="muted">
                    {t("payment.reference")}: <strong>{receipt.paymentReference}</strong>
                  </p>
                ) : null}
                {receipt.paidAt ? (
                  <p className="muted">
                    {t("track.paymentPaidAt")}:{" "}
                    {formatDateTime(receipt.paidAt, i18n.language)}
                  </p>
                ) : null}
              </div>
            ) : receipt.upiUri ? (
              <div className="upi">
                <div
                  className="upi__code"
                  role="img"
                  aria-label={`${t("receipts.payWithUpi")} ${receipt.receiptNumber}`}
                >
                  <QRCodeSVG value={receipt.upiUri} size={132} level="M" />
                </div>
                <div>
                  <h3>{t("receipts.upiTitle")}</h3>
                  <p className="muted">{t("receipts.payWithUpi")}</p>
                </div>
              </div>
            ) : (
              <p className="muted">{t("receipts.noUpi")}</p>
            )}
            {receipt.jobId ? (
              <PaymentActions
                jobId={receipt.jobId}
                paymentStatus={receipt.paymentStatus}
                paymentReference={receipt.paymentReference}
              />
            ) : null}
          </article>
        ))}
      </div>
      {receipts.data && receipts.data.totalPages > 1 ? (
        <div className="pagination">
          <button
            type="button"
            className="btn btn--secondary btn--small"
            onClick={() => setPage((value) => Math.max(0, value - 1))}
            disabled={page <= 0}
          >
            {t("common.previous")}
          </button>
          <span className="muted">
            {t("common.page")} {page + 1} {t("common.of")} {receipts.data.totalPages}
          </span>
          <button
            type="button"
            className="btn btn--secondary btn--small"
            onClick={() => setPage((value) => Math.min(receipts.data.totalPages - 1, value + 1))}
            disabled={page >= receipts.data.totalPages - 1}
          >
            {t("common.next")}
          </button>
        </div>
      ) : null}
    </section>
  );
}

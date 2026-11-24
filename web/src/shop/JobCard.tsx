import type { PrintingJobResponse } from "@tap2print/shared";
import { formatInrMinor } from "@tap2print/shared";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { PaymentBadge } from "@/components/PaymentBadge";
import { StatusBadge } from "@/components/StatusBadge";
import { formatDateTime } from "@/lib/format";
import { PaymentActions } from "@/shop/PaymentActions";

const PAYABLE_STATUSES = ["QUEUED", "SCHEDULED", "PRINTING", "PRINTED", "PRINT_FAILED"];

export function JobCard({
  job,
  locale,
  actions,
  extra
}: {
  job: PrintingJobResponse;
  locale: string;
  actions?: ReactNode;
  extra?: ReactNode;
}) {
  const { t } = useTranslation();
  return (
    <article className="card job-card">
      <div className="row-between">
        <div className="job-card__title">
          <StatusBadge status={job.status} />
          <strong>{job.customerLabel ?? t("queue.walkIn")}</strong>
        </div>
        <span className="muted">
          {formatDateTime(job.createdAt, locale)}
        </span>
      </div>
      <dl className="definition-list definition-list--compact">
        <div>
          <dt>{t("upload.pages")}</dt>
          <dd>{job.document.pageCount}</dd>
        </div>
        <div>
          <dt>{t("upload.copies")}</dt>
          <dd>{job.options.copies}</dd>
        </div>
        <div>
          <dt>{t("upload.color")}</dt>
          <dd>{job.options.color === "COLOR" ? t("upload.colorMode") : t("upload.bw")}</dd>
        </div>
        <div>
          <dt>{t("upload.paperSize")}</dt>
          <dd>{job.options.paperSize}</dd>
        </div>
        <div>
          <dt>{t("upload.duplex")}</dt>
          <dd>{job.options.duplex ? t("common.yes") : t("common.no")}</dd>
        </div>
        {job.options.pageRange ? (
          <div>
            <dt>{t("upload.pageRange")}</dt>
            <dd>{job.options.pageRange}</dd>
          </div>
        ) : null}
        {job.scheduledFor ? (
          <div>
            <dt>{t("queue.scheduledFor")}</dt>
            <dd>{formatDateTime(job.scheduledFor, locale)}</dd>
          </div>
        ) : null}
        <div>
          <dt>{t("queue.file")}</dt>
          <dd>{job.document.filenameSanitized}</dd>
        </div>
      </dl>
      {job.paymentStatus || job.amountDueMinor > 0 ? (
        <div className="job-card__payment">
          <div className="row-between">
            <PaymentBadge status={job.paymentStatus} method={job.paymentMethod} />
            <strong className="job-card__amount">{formatInrMinor(job.amountDueMinor)}</strong>
          </div>
          {PAYABLE_STATUSES.includes(job.status) ||
          job.paymentStatus === "PAID" ||
          job.paymentStatus === "PENDING_VERIFICATION" ? (
            <PaymentActions
              jobId={job.id}
              paymentStatus={job.paymentStatus}
              paymentReference={job.paymentReference}
            />
          ) : null}
        </div>
      ) : null}
      {extra}
      {actions ? <div className="job-card__actions">{actions}</div> : null}
    </article>
  );
}

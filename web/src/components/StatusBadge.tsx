import type { JobStatus } from "@tap2print/shared";
import { useTranslation } from "react-i18next";

const TONE: Record<JobStatus, string> = {
  CREATED: "neutral",
  UPLOADING: "info",
  UPLOAD_FAILED: "danger",
  SCHEDULED: "info",
  QUEUED: "warning",
  PRINTING: "active",
  PRINT_FAILED: "danger",
  PRINTED: "success",
  CANCELLED: "neutral",
  EXPIRED: "neutral"
};

export function StatusBadge({ status }: { status: JobStatus }) {
  const { t } = useTranslation();
  return (
    <span className={`badge badge--${TONE[status]}`}>
      <span className="badge__dot" aria-hidden="true" />
      {t(`status.${status}`)}
    </span>
  );
}

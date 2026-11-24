import {
  isApiError,
  type ClaimResponse,
  type FailureReason,
  type PrintingJobResponse,
  type ReceiptResponse
} from "@tap2print/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { InlineNotice } from "@/components/StateViews";
import { Modal } from "@/components/Modal";
import { StatusBadge } from "@/components/StatusBadge";
import { api } from "@/lib/api";
import { formatDateTime } from "@/lib/format";
import { newIdempotencyKey } from "@/lib/idempotency";
import { openPdfPreview } from "@/lib/pdf";

const REASONS: FailureReason[] = [
  "PAPER_JAM",
  "OUT_OF_PAPER",
  "PRINTER_OFFLINE",
  "WRONG_OUTPUT",
  "OTHER"
];

type Mode = "ready" | "confirm" | "fail" | "receipt";

export interface ClaimedJob {
  readonly job: PrintingJobResponse;
  readonly claim: ClaimResponse;
  readonly bytes: ArrayBuffer | null;
  readonly downloadFailed: boolean;
}

export function ClaimDialog({
  claimed,
  shopId,
  onClose
}: {
  claimed: ClaimedJob;
  shopId: string;
  onClose: () => void;
}) {
  const { t, i18n } = useTranslation();
  const queryClient = useQueryClient();
  const [mode, setMode] = useState<Mode>("ready");
  const [printerLabel, setPrinterLabel] = useState("");
  const [reason, setReason] = useState<FailureReason>("PAPER_JAM");
  const [note, setNote] = useState("");
  const [requeue, setRequeue] = useState(true);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<ReceiptResponse | null>(null);
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const revokeRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    return () => {
      revokeRef.current?.();
    };
  }, []);

  const complete = useMutation({
    mutationFn: () =>
      api.attempts.complete(
        claimed.claim.attemptId,
        printerLabel.trim() ? { printerLabel: printerLabel.trim() } : {},
        newIdempotencyKey()
      ),
    onSuccess: (created) => {
      setReceipt(created);
      setMode("receipt");
      void queryClient.invalidateQueries({ queryKey: ["jobs", shopId] });
      void queryClient.invalidateQueries({ queryKey: ["receipts", shopId] });
    }
  });

  const fail = useMutation({
    mutationFn: () =>
      api.attempts.fail(claimed.claim.attemptId, {
        reason,
        requeue,
        ...(note.trim() ? { note: note.trim() } : {})
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["jobs", shopId] });
      onClose();
    }
  });

  function closePreview() {
    revokeRef.current?.();
    revokeRef.current = null;
    setPreviewUrl(null);
  }

  function openPreview() {
    if (!claimed.bytes) {
      return;
    }
    closePreview();
    const preview = openPdfPreview(claimed.bytes);
    revokeRef.current = preview.revoke;
    setPreviewUrl(preview.url);
  }

  function close() {
    closePreview();
    onClose();
  }

  const title =
    mode === "confirm"
      ? t("queue.confirmTitle")
      : mode === "fail"
        ? t("queue.failTitle")
        : mode === "receipt"
          ? t("queue.printed")
          : t("queue.previewTitle");

  return (
    <Modal title={title} onClose={close} size="wide">
      {mode === "ready" ? (
        <div className="stack">
          <div className="row-between">
            <div>
              <StatusBadge status="PRINTING" />
              <p className="muted">
                {t("upload.pages")}: {claimed.job.document.pageCount} ·{" "}
                {t("upload.copies")}: {claimed.job.options.copies}
              </p>
              <p className="muted">
                {claimed.job.document.filenameSanitized} ·{" "}
                {formatDateTime(claimed.job.createdAt, i18n.language)}
              </p>
            </div>
          </div>
          {claimed.downloadFailed ? (
            <InlineNotice tone="warning">{t("queue.previewFailed")}</InlineNotice>
          ) : null}
          <p className="muted">{t("queue.previewHint")}</p>
          {previewUrl ? (
            <div className="preview">
              <iframe ref={iframeRef} src={previewUrl} title={t("queue.previewTitle")} />
              <div className="preview__actions">
                <button
                  type="button"
                  className="btn btn--primary btn--small"
                  onClick={() => iframeRef.current?.contentWindow?.print()}
                >
                  {t("queue.print")}
                </button>
                <button type="button" className="btn btn--secondary btn--small" onClick={closePreview}>
                  {t("queue.closePreview")}
                </button>
              </div>
            </div>
          ) : null}
          <div className="job-card__actions">
            <button
              type="button"
              className="btn btn--secondary"
              onClick={openPreview}
              disabled={!claimed.bytes}
            >
              {t("queue.openPrint")}
            </button>
            <button type="button" className="btn btn--primary" onClick={() => setMode("confirm")}>
              {t("queue.confirmPrint")}
            </button>
            <button type="button" className="btn btn--danger" onClick={() => setMode("fail")}>
              {t("queue.fail")}
            </button>
          </div>
        </div>
      ) : null}

      {mode === "confirm" ? (
        <div className="stack">
          <p>{t("queue.confirmBody")}</p>
          <div className="field">
            <label htmlFor="printer-label">
              {t("queue.printerLabel")} <span className="muted">({t("common.optional")})</span>
            </label>
            <input
              id="printer-label"
              maxLength={120}
              value={printerLabel}
              onChange={(event) => setPrinterLabel(event.target.value)}
              aria-describedby="printer-label-hint"
            />
            <small id="printer-label-hint" className="muted">
              {t("queue.printerLabelHint")}
            </small>
          </div>
          {complete.isError ? (
            <InlineNotice tone="error">{t("queue.completeFailed")}</InlineNotice>
          ) : null}
          <div className="job-card__actions">
            <button type="button" className="btn btn--secondary" onClick={() => setMode("ready")}>
              {t("common.back")}
            </button>
            <button
              type="button"
              className="btn btn--primary"
              onClick={() => complete.mutate()}
              disabled={complete.isPending}
            >
              {complete.isPending ? t("queue.confirming") : t("common.confirm")}
            </button>
          </div>
        </div>
      ) : null}

      {mode === "fail" ? (
        <div className="stack">
          {fail.isError ? (
            <InlineNotice tone="error">
              {isApiError(fail.error) && fail.error.status === 409
                ? t("errors.conflict")
                : t("queue.failFailed")}
            </InlineNotice>
          ) : null}
          <div className="field">
            <label htmlFor="fail-reason">{t("queue.reason")}</label>
            <select
              id="fail-reason"
              value={reason}
              onChange={(event) => setReason(event.target.value as FailureReason)}
            >
              {REASONS.map((value) => (
                <option key={value} value={value}>
                  {t(`reasons.${value}`)}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor="fail-note">
              {t("queue.note")} <span className="muted">({t("common.optional")})</span>
            </label>
            <input
              id="fail-note"
              maxLength={500}
              value={note}
              onChange={(event) => setNote(event.target.value)}
            />
          </div>
          <label className="checkbox">
            <input type="checkbox" checked={requeue} onChange={(event) => setRequeue(event.target.checked)} />
            <span>
              {t("queue.requeue")} <span className="muted">— {t("queue.requeueHint")}</span>
            </span>
          </label>
          <div className="job-card__actions">
            <button type="button" className="btn btn--secondary" onClick={() => setMode("ready")}>
              {t("common.back")}
            </button>
            <button
              type="button"
              className="btn btn--danger"
              onClick={() => fail.mutate()}
              disabled={fail.isPending}
            >
              {fail.isPending ? t("queue.submitting") : t("queue.fail")}
            </button>
          </div>
        </div>
      ) : null}

      {mode === "receipt" && receipt ? (
        <div className="stack">
          <InlineNotice tone="success">{t("queue.printed")}</InlineNotice>
          <p>
            <strong>{receipt.receiptNumber}</strong>
          </p>
          <div className="job-card__actions">
            <button type="button" className="btn btn--primary" onClick={close}>
              {t("common.close")}
            </button>
          </div>
        </div>
      ) : null}
    </Modal>
  );
}

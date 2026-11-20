import { isApiError } from "@tap2print/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  Clock3,
  History,
  PackageCheck,
  Radar,
  Trash2
} from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useLocation, useParams } from "react-router-dom";
import { CopyButton } from "@/components/CopyButton";
import { LiveCountdown } from "@/components/LiveCountdown";
import { Modal } from "@/components/Modal";
import { StatusBadge } from "@/components/StatusBadge";
import { InlineNotice, LoadingState } from "@/components/StateViews";
import { api } from "@/lib/api";
import { readBatchForToken } from "@/lib/batch";
import { formatDateTime } from "@/lib/format";
import { readPickupCode } from "@/lib/pickup";
import { PaymentSection } from "./PaymentSection";

export function TrackingPage() {
  const { trackingToken = "" } = useParams();
  const { t, i18n } = useTranslation();
  const location = useLocation();
  const queryClient = useQueryClient();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const pickupCode = readPickupCode(trackingToken);
  const batch = readBatchForToken(trackingToken);
  const justUploaded =
    location.state !== null &&
    typeof location.state === "object" &&
    "justUploaded" in location.state;

  const track = useQuery({
    queryKey: ["track", trackingToken],
    queryFn: () => api.publicApi.track(trackingToken),
    enabled: trackingToken.length > 0,
    retry: false,
    refetchInterval: (query) => {
      if (query.state.status === "error") {
        return Math.min(30_000, 5000 * 2 ** query.state.errorUpdateCount);
      }
      return 5000;
    }
  });

  const remove = useMutation({
    mutationFn: () => api.publicApi.deleteDocument(trackingToken),
    onSuccess: () => {
      setConfirmDelete(false);
      void queryClient.invalidateQueries({ queryKey: ["track", trackingToken] });
    }
  });

  if (track.isPending) {
    return (
      <main className="page page--centered">
        <LoadingState />
      </main>
    );
  }
  if (track.isError && !track.data) {
    const notFound = isApiError(track.error) && track.error.status === 404;
    return (
      <main className="page page--narrow">
        <div className="state state--error" role="alert">
          <span className="state__icon" aria-hidden="true">
            <AlertTriangle size={22} strokeWidth={1.9} />
          </span>
          <h1>{notFound ? t("track.notFoundTitle") : t("common.error")}</h1>
          <p>{notFound ? t("track.notFoundBody") : t("errors.generic")}</p>
        </div>
      </main>
    );
  }
  if (!track.data) {
    return (
      <main className="page page--centered">
        <LoadingState />
      </main>
    );
  }

  const data = track.data;
  const deleted = Boolean(data.documentDeletedAt);
  const printing = data.status === "PRINTING";
  const deleteError =
    remove.isError && isApiError(remove.error) && remove.error.status === 409
      ? t("track.deleteBlocked")
      : remove.isError
        ? t("errors.generic")
        : null;

  return (
    <main className="page page--narrow tracking-page">
      {justUploaded ? (
        <InlineNotice tone="success">
          <strong>{t("upload.successTitle")}</strong> {t("upload.successBody")}
        </InlineNotice>
      ) : null}
      {track.isError ? <InlineNotice tone="warning">{t("queue.offline")}</InlineNotice> : null}

      <header className="page-heading tracking-heading">
        <div className="page-heading__main">
          <span className="page-heading__icon" aria-hidden="true">
            <Radar size={22} strokeWidth={1.9} />
          </span>
          <div>
            <p className="eyebrow">{data.shopName}</p>
            <h1>{t("track.title")}</h1>
            <p className="muted">{t("track.refreshHint")}</p>
          </div>
        </div>
        <div className="page-heading__action">
          <StatusBadge status={data.status} />
        </div>
      </header>

      {batch && batch.jobs.length > 1 ? (
        <section className="card" aria-label={t("track.batchTitle")}>
          <div className="card__heading">
            <span className="card__icon" aria-hidden="true">
              <History size={19} />
            </span>
            <div>
              <h2>{t("track.batchTitle")}</h2>
              <p className="muted">{t("track.batchSubtitle")}</p>
            </div>
          </div>
          <ul className="batch-list">
            {batch.jobs.map((job) => {
              const current = job.trackingToken === trackingToken;
              const code = job.pickupCode || readPickupCode(job.trackingToken);
              return (
                <li
                  key={job.trackingToken}
                  className={`batch-list__item${current ? " batch-list__item--current" : ""}`}
                >
                  <div>
                    <strong>{job.name}</strong>
                    {current ? (
                      <span className="muted"> · {t("track.batchCurrent")}</span>
                    ) : (
                      <div>
                        <Link to={`/track/${job.trackingToken}`}>{t("track.batchOpen")}</Link>
                      </div>
                    )}
                  </div>
                  <div className="batch-list__code">
                    <span className="muted">{t("track.batchCode")}</span>
                    {code ? <strong className="pickup-code">{code}</strong> : null}
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}

      {pickupCode ? (
        <section className="card pickup-card" aria-label={t("track.pickupTitle")}>
          <div className="row-between">
            <div className="card__heading">
              <span className="pickup-card__icon" aria-hidden="true">
                <PackageCheck size={20} />
              </span>
              <div>
                <h2>{t("track.pickupTitle")}</h2>
                <p className="muted">{t("track.pickupHint")}</p>
              </div>
            </div>
            <CopyButton value={pickupCode} label={t("track.copyCode")} />
          </div>
          <p className="pickup-code pickup-code--hero" data-testid="pickup-code">
            {pickupCode}
          </p>
          <p className="muted">{t("track.pickupSession")}</p>
        </section>
      ) : null}

      <PaymentSection trackingToken={trackingToken} data={data} />

      <section className="card">
        <div className="row-between">
          <span className="muted">{t("track.status")}</span>
          <StatusBadge status={data.status} />
        </div>
        <dl className="definition-list">
          <div>
            <dt>{t("upload.pages")}</dt>
            <dd>{data.pageCount}</dd>
          </div>
          <div>
            <dt>{t("upload.copies")}</dt>
            <dd>{data.options.copies}</dd>
          </div>
          <div>
            <dt>{t("upload.paperSize")}</dt>
            <dd>{data.options.paperSize}</dd>
          </div>
          <div>
            <dt>{t("upload.color")}</dt>
            <dd>{data.options.color === "COLOR" ? t("upload.colorMode") : t("upload.bw")}</dd>
          </div>
        </dl>
      </section>

      <section className="card">
        <div className="card__heading">
          <span className="card__icon" aria-hidden="true">
            <History size={19} />
          </span>
          <h2>{t("track.timeline")}</h2>
        </div>
        <ol className="timeline">
          {data.timeline.map((entry, index) => (
            <li key={`${entry.status}-${entry.at}-${index}`} className="timeline__item">
              <StatusBadge status={entry.status} />
              <span className="muted">{formatDateTime(entry.at, i18n.language)}</span>
            </li>
          ))}
        </ol>
      </section>

      <section className="card">
        {deleted ? (
          <>
            <div className="card__heading">
              <span className="card__icon" aria-hidden="true">
                <Trash2 size={19} />
              </span>
              <h2>{t("track.deletedTitle")}</h2>
            </div>
            <p className="muted" data-testid="deleted-proof">
              {t("track.deletedAt", { time: formatDateTime(data.documentDeletedAt, i18n.language) })}
            </p>
          </>
        ) : (
          <>
            <div className="row-between">
              <div className="card__heading">
                <span className="card__icon" aria-hidden="true">
                  <Clock3 size={19} />
                </span>
                <h2>{t("track.expiresTitle")}</h2>
              </div>
              <LiveCountdown target={data.expiresAt} className="countdown" />
            </div>
            {data.status === "EXPIRED" ? <p className="muted">{t("status.EXPIRED")}</p> : null}
          </>
        )}
      </section>

      {deleteError ? <InlineNotice tone="error">{deleteError}</InlineNotice> : null}

      <div className="stack">
        <button
          type="button"
          className="btn btn--danger"
          onClick={() => setConfirmDelete(true)}
          disabled={deleted || printing || remove.isPending}
          title={printing ? t("track.deleteBlocked") : undefined}
        >
          <Trash2 size={16} aria-hidden="true" />
          {remove.isPending ? t("track.deleting") : t("track.deleteNow")}
        </button>
        {printing ? <p className="muted">{t("track.deleteBlocked")}</p> : null}
      </div>

      {confirmDelete ? (
        <Modal
          title={t("track.deleteConfirmTitle")}
          onClose={() => setConfirmDelete(false)}
          footer={
            <>
              <button type="button" className="btn btn--secondary" onClick={() => setConfirmDelete(false)}>
                {t("common.cancel")}
              </button>
              <button
                type="button"
                className="btn btn--danger"
                onClick={() => remove.mutate()}
                disabled={remove.isPending}
              >
                {remove.isPending ? t("track.deleting") : t("track.deleteNow")}
              </button>
            </>
          }
        >
          <p>{t("track.deleteConfirmBody")}</p>
        </Modal>
      ) : null}
    </main>
  );
}

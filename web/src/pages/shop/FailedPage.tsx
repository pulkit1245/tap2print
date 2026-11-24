import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { TriangleAlert } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { PageHeading } from "@/components/PageHeading";
import { EmptyState, ErrorState, InlineNotice, LoadingState } from "@/components/StateViews";
import { Modal } from "@/components/Modal";
import { api } from "@/lib/api";
import { JobCard } from "@/shop/JobCard";
import { useShopContext } from "@/shop/context";

export function FailedPage() {
  const { t, i18n } = useTranslation();
  const { shopId } = useShopContext();
  const queryClient = useQueryClient();
  const [cancelId, setCancelId] = useState<string | null>(null);

  const jobs = useQuery({
    queryKey: ["jobs", shopId, "failed"],
    queryFn: () => api.jobs.list(shopId, { status: ["PRINT_FAILED"], size: 100 }),
    refetchInterval: 30_000
  });

  const requeue = useMutation({
    mutationFn: (id: string) => api.jobs.requeue(id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["jobs", shopId] });
    }
  });

  const cancel = useMutation({
    mutationFn: (id: string) => api.jobs.cancel(id),
    onSuccess: () => {
      setCancelId(null);
      void queryClient.invalidateQueries({ queryKey: ["jobs", shopId] });
    }
  });

  return (
    <section className="stack">
      <PageHeading icon={TriangleAlert} title={t("nav.failed")} subtitle={t("queue.subtitle")} />
      {requeue.isError ? <InlineNotice tone="error">{t("queue.failFailed")}</InlineNotice> : null}
      {cancel.isError ? <InlineNotice tone="error">{t("queue.cancelFailed")}</InlineNotice> : null}
      {jobs.isPending ? <LoadingState /> : null}
      {jobs.isError ? <ErrorState error={jobs.error} onRetry={() => void jobs.refetch()} /> : null}
      {jobs.isSuccess && jobs.data.content.length === 0 ? (
        <EmptyState title={t("queue.empty")} body={t("queue.emptyFailed")} />
      ) : null}
      <div className="job-list">
        {jobs.data?.content.map((job) => (
          <JobCard
            key={job.id}
            job={job}
            locale={i18n.language}
            actions={
              <>
                <button
                  type="button"
                  className="btn btn--primary"
                  onClick={() => requeue.mutate(job.id)}
                  disabled={requeue.isPending}
                >
                  {t("queue.requeue")}
                </button>
                <button type="button" className="btn btn--danger" onClick={() => setCancelId(job.id)}>
                  {t("queue.cancelJob")}
                </button>
              </>
            }
          />
        ))}
      </div>
      {cancelId ? (
        <Modal
          title={t("queue.cancelConfirmTitle")}
          onClose={() => setCancelId(null)}
          footer={
            <>
              <button type="button" className="btn btn--secondary" onClick={() => setCancelId(null)}>
                {t("common.cancel")}
              </button>
              <button
                type="button"
                className="btn btn--danger"
                onClick={() => cancel.mutate(cancelId)}
                disabled={cancel.isPending}
              >
                {cancel.isPending ? t("common.loading") : t("queue.cancelJob")}
              </button>
            </>
          }
        >
          <p>{t("queue.cancelConfirmBody")}</p>
        </Modal>
      ) : null}
    </section>
  );
}

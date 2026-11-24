import type { PrintingJobResponse } from "@tap2print/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { History } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { PageHeading } from "@/components/PageHeading";
import { EmptyState, ErrorState, InlineNotice, LoadingState } from "@/components/StateViews";
import { api } from "@/lib/api";
import { newIdempotencyKey } from "@/lib/idempotency";
import { JobCard } from "@/shop/JobCard";
import { ClaimDialog, type ClaimedJob } from "@/shop/ClaimDialog";
import { useShopContext } from "@/shop/context";

export function PrintedPage() {
  const { t, i18n } = useTranslation();
  const { shopId, device, deviceReady } = useShopContext();
  const queryClient = useQueryClient();
  const [active, setActive] = useState<ClaimedJob | null>(null);

  const jobs = useQuery({
    queryKey: ["jobs", shopId, "printed"],
    queryFn: () => api.jobs.list(shopId, { status: ["PRINTED"], size: 100 }),
    refetchInterval: 30_000
  });

  const reprint = useMutation({
    mutationFn: async (job: PrintingJobResponse) => {
      if (!device) {
        throw new Error("No device registered");
      }
      const attempt = await api.attempts.reprint(job.id, device.id, newIdempotencyKey());
      let bytes: ArrayBuffer | null = null;
      let downloadFailed = false;
      try {
        const authorization = await api.jobs.downloadAuthorization(job.id, device.id);
        const response = await fetch(authorization.url);
        if (!response.ok) {
          throw new Error("Download failed");
        }
        bytes = await response.arrayBuffer();
      } catch {
        downloadFailed = true;
      }
      return {
        job,
        claim: {
          jobId: job.id,
          attemptId: attempt.id,
          leaseExpiresAt: new Date(Date.now() + 5 * 60_000).toISOString()
        },
        bytes,
        downloadFailed
      } satisfies ClaimedJob;
    },
    onSuccess: (result) => {
      setActive(result);
      void queryClient.invalidateQueries({ queryKey: ["jobs", shopId] });
    }
  });

  return (
    <section className="stack">
      <PageHeading icon={History} title={t("nav.printed")} subtitle={t("queue.subtitle")} />
      {!deviceReady ? <InlineNotice tone="info">{t("queue.deviceRequired")}</InlineNotice> : null}
      {reprint.isError ? <InlineNotice tone="error">{t("queue.reprintFailed")}</InlineNotice> : null}
      {reprint.isSuccess ? <InlineNotice tone="success">{t("queue.reprintDone")}</InlineNotice> : null}
      {jobs.isPending ? <LoadingState /> : null}
      {jobs.isError ? <ErrorState error={jobs.error} onRetry={() => void jobs.refetch()} /> : null}
      {jobs.isSuccess && jobs.data.content.length === 0 ? (
        <EmptyState title={t("queue.empty")} body={t("queue.emptyPrinted")} />
      ) : null}
      <div className="job-list">
        {jobs.data?.content.map((job) => (
          <JobCard
            key={job.id}
            job={job}
            locale={i18n.language}
            actions={
              <button
                type="button"
                className="btn btn--secondary"
                onClick={() => reprint.mutate(job)}
                disabled={!deviceReady || reprint.isPending}
              >
                {reprint.isPending ? t("queue.reprinting") : t("queue.reprint")}
              </button>
            }
          />
        ))}
      </div>
      {active ? (
        <ClaimDialog claimed={active} shopId={shopId} onClose={() => setActive(null)} />
      ) : null}
    </section>
  );
}

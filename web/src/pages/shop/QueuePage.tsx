import { isApiError, type PrintingJobResponse } from "@tap2print/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ClipboardList } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { PageHeading } from "@/components/PageHeading";
import { EmptyState, ErrorState, InlineNotice, LoadingState } from "@/components/StateViews";
import { api } from "@/lib/api";
import { JobCard } from "@/shop/JobCard";
import { ClaimDialog, type ClaimedJob } from "@/shop/ClaimDialog";
import { useShopContext } from "@/shop/context";

export function QueuePage() {
  const { t, i18n } = useTranslation();
  const { shopId, device, deviceReady } = useShopContext();
  const queryClient = useQueryClient();
  const [claimed, setClaimed] = useState<ClaimedJob | null>(null);
  const [claimError, setClaimError] = useState<string | null>(null);

  const jobs = useQuery({
    queryKey: ["jobs", shopId, "queue"],
    queryFn: () => api.jobs.list(shopId, { status: ["QUEUED", "PRINTING"], size: 100 }),
    refetchInterval: 30_000
  });

  const claim = useMutation({
    mutationFn: async (job: PrintingJobResponse) => {
      if (!device) {
        throw new Error("No device registered");
      }
      const claimResponse = await api.jobs.claim(job.id, device.id);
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
      return { job, claim: claimResponse, bytes, downloadFailed } satisfies ClaimedJob;
    },
    onSuccess: (result) => {
      setClaimError(null);
      setClaimed(result);
      void queryClient.invalidateQueries({ queryKey: ["jobs", shopId] });
    },
    onError: (error) => {
      if (isApiError(error) && error.status === 409) {
        setClaimError(
          error.message.includes("JOB_ALREADY_CLAIMED")
            ? t("queue.alreadyClaimed")
            : t("queue.claimFailed")
        );
        void queryClient.invalidateQueries({ queryKey: ["jobs", shopId] });
      } else {
        setClaimError(t("queue.claimFailed"));
      }
    }
  });

  return (
    <section className="stack">
      <PageHeading
        icon={ClipboardList}
        title={t("queue.title")}
        subtitle={t("queue.subtitle")}
      />
      {!deviceReady ? <InlineNotice tone="info">{t("queue.deviceRequired")}</InlineNotice> : null}
      {claimError ? <InlineNotice tone="error">{claimError}</InlineNotice> : null}

      {jobs.isPending ? <LoadingState /> : null}
      {jobs.isError ? (
        <ErrorState error={jobs.error} onRetry={() => void jobs.refetch()} />
      ) : null}
      {jobs.isSuccess && jobs.data.content.length === 0 ? (
        <EmptyState title={t("queue.empty")} body={t("queue.emptyQueue")} />
      ) : null}

      <div className="job-list">
        {jobs.data?.content.map((job) => (
          <JobCard
            key={job.id}
            job={job}
            locale={i18n.language}
            actions={
              job.status === "QUEUED" ? (
                <button
                  type="button"
                  className="btn btn--primary"
                  onClick={() => claim.mutate(job)}
                  disabled={!deviceReady || claim.isPending}
                >
                  {claim.isPending ? t("queue.claiming") : t("queue.claim")}
                </button>
              ) : undefined
            }
          />
        ))}
      </div>

      {claimed ? (
        <ClaimDialog claimed={claimed} shopId={shopId} onClose={() => setClaimed(null)} />
      ) : null}
    </section>
  );
}

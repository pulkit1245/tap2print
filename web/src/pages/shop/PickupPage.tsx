import { isApiError } from "@tap2print/shared";
import { useMutation, useQuery } from "@tanstack/react-query";
import { PackageCheck } from "lucide-react";
import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { PageHeading } from "@/components/PageHeading";
import { EmptyState, ErrorState, InlineNotice, LoadingState } from "@/components/StateViews";
import { api } from "@/lib/api";
import { formatDateTime } from "@/lib/format";
import { useShopContext } from "@/shop/context";

export function PickupPage() {
  const { t, i18n } = useTranslation();
  const { shopId } = useShopContext();
  const [jobId, setJobId] = useState("");
  const [code, setCode] = useState("");

  const jobs = useQuery({
    queryKey: ["jobs", shopId, "pickup"],
    queryFn: () => api.jobs.list(shopId, { status: ["PRINTED"], size: 100 }),
    refetchInterval: 30_000
  });

  const selectedJobId = jobId || jobs.data?.content[0]?.id || "";

  const verify = useMutation({
    mutationFn: () => api.jobs.verifyPickup(selectedJobId, code),
    onSuccess: () => {
      setCode("");
    }
  });

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedJobId || !/^\d{6}$/.test(code)) {
      return;
    }
    verify.mutate();
  }

  const locked = isApiError(verify.error) && verify.error.status === 409;
  const invalid = isApiError(verify.error) && verify.error.status === 400;

  return (
    <section className="stack">
      <PageHeading icon={PackageCheck} title={t("pickup.title")} subtitle={t("pickup.subtitle")} />
      {jobs.isPending ? <LoadingState /> : null}
      {jobs.isError ? <ErrorState error={jobs.error} onRetry={() => void jobs.refetch()} /> : null}
      {jobs.isSuccess && jobs.data.content.length === 0 ? (
        <EmptyState title={t("pickup.noJobs")} />
      ) : null}

      {jobs.data && jobs.data.content.length > 0 ? (
        <form className="form" onSubmit={onSubmit}>
          <div className="field">
            <label htmlFor="pickup-job">{t("pickup.chooseJob")}</label>
            <select id="pickup-job" value={selectedJobId} onChange={(event) => setJobId(event.target.value)}>
              {jobs.data.content.map((job) => (
                <option key={job.id} value={job.id}>
                  {job.customerLabel ?? job.id} ·{" "}
                  {formatDateTime(job.createdAt, i18n.language)}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor="pickup-code">{t("pickup.code")}</label>
            <input
              id="pickup-code"
              inputMode="numeric"
              pattern="\d{6}"
              maxLength={6}
              required
              autoComplete="one-time-code"
              value={code}
              onChange={(event) => setCode(event.target.value.replace(/\D/g, "").slice(0, 6))}
              aria-describedby="pickup-code-hint"
            />
            <small id="pickup-code-hint" className="muted">
              {t("pickup.codeHint")}
            </small>
          </div>
          {verify.isSuccess ? (
            <InlineNotice tone="success">{t("pickup.verified")}</InlineNotice>
          ) : null}
          {locked ? <InlineNotice tone="error">{t("pickup.locked")}</InlineNotice> : null}
          {invalid ? <InlineNotice tone="error">{t("pickup.invalid")}</InlineNotice> : null}
          {verify.isError && !locked && !invalid ? (
            <InlineNotice tone="error">{t("errors.generic")}</InlineNotice>
          ) : null}
          <button
            className="btn btn--primary"
            type="submit"
            disabled={verify.isPending || code.length !== 6 || !selectedJobId}
          >
            {verify.isPending ? t("pickup.verifying") : t("pickup.verify")}
          </button>
        </form>
      ) : null}
    </section>
  );
}

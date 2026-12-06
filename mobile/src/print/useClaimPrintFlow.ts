import { useEffect, useMemo, useState } from "react";
import { api } from "@/api/client";
import { vault } from "@/vault";
import { ClaimPrintFlow, type ClaimFlowDependencies, type ClaimFlowState } from "./claimFlow";
import { systemPrinter } from "./printer";

const defaultDependencies: ClaimFlowDependencies = {
  api: {
    claim: (jobId, deviceId) => api.jobs.claim(jobId, deviceId),
    reprint: (jobId, deviceId, key) => api.attempts.reprint(jobId, deviceId, key),
    downloadAuthorization: (jobId, deviceId) =>
      api.jobs.downloadAuthorization(jobId, deviceId),
    complete: (attemptId, body, key) => api.attempts.complete(attemptId, body, key),
    fail: (attemptId, body) => api.attempts.fail(attemptId, body),
    extendLease: (attemptId, deviceId) =>
      api.attempts.extendLease(attemptId, deviceId)
  },
  vault,
  printer: systemPrinter
};

export function useClaimPrintFlow(
  dependencies: ClaimFlowDependencies = defaultDependencies
) {
  const flow = useMemo(() => new ClaimPrintFlow(dependencies), [dependencies]);
  const [state, setState] = useState<ClaimFlowState>(() => flow.getState());

  useEffect(() => {
    return flow.subscribe(setState);
  }, [flow]);

  return {
    state,
    reset: () => flow.reset(),
    start: (
      job: Parameters<ClaimPrintFlow["start"]>[0],
      deviceId: string,
      mode?: "claim" | "reprint"
    ) => flow.start(job, deviceId, mode),
    print: () => flow.print(),
    confirm: (printerLabel?: string, deleteLocalAfterPrint?: boolean) =>
      flow.confirm(printerLabel, deleteLocalAfterPrint),
    retryConfirm: (printerLabel?: string, deleteLocalAfterPrint?: boolean) =>
      flow.retryConfirm(printerLabel, deleteLocalAfterPrint),
    reportFailure: (
      reason: Parameters<ClaimPrintFlow["reportFailure"]>[0],
      note: string | undefined,
      requeue: boolean
    ) => flow.reportFailure(reason, note, requeue)
  };
}

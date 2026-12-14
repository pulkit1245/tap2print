import type { PrintingJobResponse } from "@tap2print/shared";
import { useQuery } from "@tanstack/react-query";
import { useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { View } from "react-native";
import { api } from "@/api/client";
import { ClaimPrintDialog } from "@/components/ClaimPrintDialog";
import { JobCard } from "@/components/JobCard";
import {
  Button,
  EmptyState,
  ErrorView,
  Loading,
  Notice,
  Screen,
  Subtitle,
  Title
} from "@/components/ui";
import { useShopContext } from "@/shop/ShopContext";

export default function QueueScreen() {
  const { shopId = "" } = useLocalSearchParams<{ shopId: string }>();
  const { device, deviceReady } = useShopContext();
  const [active, setActive] = useState<PrintingJobResponse | null>(null);

  const jobs = useQuery({
    queryKey: ["jobs", shopId, "queue"],
    queryFn: () => api.jobs.list(shopId, { status: ["QUEUED", "PRINTING"], size: 100 }),
    refetchInterval: 30_000
  });

  return (
    <Screen>
      <View>
        <Title>Queue</Title>
        <Subtitle>
          The server is the source of truth. Events and push messages only
          trigger a reconcile.
        </Subtitle>
      </View>
      {!deviceReady ? (
        <Notice tone="info">Registering this Android device…</Notice>
      ) : null}

      {jobs.isPending ? <Loading /> : null}
      {jobs.isError ? (
        <ErrorView message="Could not load the queue." onRetry={() => void jobs.refetch()} />
      ) : null}
      {jobs.isSuccess && jobs.data.content.length === 0 ? (
        <EmptyState title="Queue is empty" body="New uploads appear here automatically." />
      ) : null}

      {jobs.data?.content.map((job) => (
        <JobCard
          key={job.id}
          job={job}
          actions={
            job.status === "QUEUED" ? (
              <Button
                title="Claim & print"
                onPress={() => setActive(job)}
                disabled={!deviceReady || !device}
              />
            ) : job.status === "PRINTING" ? (
              <Notice tone="warning">
                Being printed on {job.id.slice(-6)}. If your app was killed, wait
                for the lease to expire before retrying.
              </Notice>
            ) : null
          }
        />
      ))}

      <ClaimPrintDialog
        job={active}
        mode="claim"
        onClose={() => setActive(null)}
      />
    </Screen>
  );
}

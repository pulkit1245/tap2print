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

export default function PrintedScreen() {
  const { shopId = "" } = useLocalSearchParams<{ shopId: string }>();
  const { deviceReady } = useShopContext();
  const [active, setActive] = useState<PrintingJobResponse | null>(null);

  const jobs = useQuery({
    queryKey: ["jobs", shopId, "printed"],
    queryFn: () => api.jobs.list(shopId, { status: ["PRINTED"], size: 100 }),
    refetchInterval: 30_000
  });

  return (
    <Screen>
      <View>
        <Title>Printed</Title>
        <Subtitle>
          Reprint re-downloads the encrypted document and creates a REPRINT
          receipt. The job stays PRINTED.
        </Subtitle>
      </View>
      {!deviceReady ? <Notice tone="info">Registering this Android device…</Notice> : null}
      {jobs.isPending ? <Loading /> : null}
      {jobs.isError ? (
        <ErrorView message="Could not load printed jobs." onRetry={() => void jobs.refetch()} />
      ) : null}
      {jobs.isSuccess && jobs.data.content.length === 0 ? (
        <EmptyState title="No printed jobs" body="Completed jobs stay here for reprints." />
      ) : null}
      {jobs.data?.content.map((job) => (
        <JobCard
          key={job.id}
          job={job}
          actions={
            <Button
              title="Reprint"
              variant="secondary"
              onPress={() => setActive(job)}
              disabled={!deviceReady}
            />
          }
        />
      ))}
      <ClaimPrintDialog job={active} mode="reprint" onClose={() => setActive(null)} />
    </Screen>
  );
}

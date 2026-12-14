import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { View } from "react-native";
import { api } from "@/api/client";
import { JobCard } from "@/components/JobCard";
import {
  Button,
  EmptyState,
  ErrorView,
  Loading,
  ModalSheet,
  Muted,
  Notice,
  Row,
  Screen,
  Subtitle,
  Title
} from "@/components/ui";
import { useShopContext } from "@/shop/ShopContext";

export default function FailedScreen() {
  const { shopId = "" } = useLocalSearchParams<{ shopId: string }>();
  const { liveStatus } = useShopContext();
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
    <Screen>
      <View>
        <Title>Failed prints</Title>
        <Subtitle>
          A failed attempt never creates a receipt. Requeue or cancel the job.
          Live: {liveStatus}.
        </Subtitle>
      </View>
      {requeue.isError ? <Notice tone="error">Could not requeue the job.</Notice> : null}
      {cancel.isError ? <Notice tone="error">Could not cancel the job.</Notice> : null}
      {jobs.isPending ? <Loading /> : null}
      {jobs.isError ? (
        <ErrorView message="Could not load failed jobs." onRetry={() => void jobs.refetch()} />
      ) : null}
      {jobs.isSuccess && jobs.data.content.length === 0 ? (
        <EmptyState title="No failed prints" body="Failed attempts appear here." />
      ) : null}
      {jobs.data?.content.map((job) => (
        <JobCard
          key={job.id}
          job={job}
          actions={
            <>
              <Button
                title="Requeue"
                onPress={() => requeue.mutate(job.id)}
                loading={requeue.isPending}
              />
              <Button title="Cancel" variant="danger" onPress={() => setCancelId(job.id)} />
            </>
          }
        />
      ))}

      <ModalSheet
        visible={cancelId !== null}
        title="Cancel this job?"
        onClose={() => setCancelId(null)}
        footer={
          <Row>
            <Button
              title="Keep"
              variant="secondary"
              onPress={() => setCancelId(null)}
              style={{ flex: 1 }}
            />
            <Button
              title="Cancel job"
              variant="danger"
              onPress={() => {
                if (cancelId) cancel.mutate(cancelId);
              }}
              loading={cancel.isPending}
              style={{ flex: 1 }}
            />
          </Row>
        }
      >
        <Muted>The document will still expire and be deleted after 24 hours.</Muted>
      </ModalSheet>
    </Screen>
  );
}

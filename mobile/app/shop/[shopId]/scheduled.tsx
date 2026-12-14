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

export default function ScheduledScreen() {
  const { shopId = "" } = useLocalSearchParams<{ shopId: string }>();
  const { liveStatus } = useShopContext();
  const queryClient = useQueryClient();
  const [cancelId, setCancelId] = useState<string | null>(null);

  const jobs = useQuery({
    queryKey: ["jobs", shopId, "scheduled"],
    queryFn: () => api.jobs.list(shopId, { status: ["SCHEDULED"], size: 100 }),
    refetchInterval: 30_000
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
        <Title>Scheduled</Title>
        <Subtitle>
          Jobs move to the queue automatically when their time arrives. Live:{" "}
          {liveStatus}.
        </Subtitle>
      </View>
      {cancel.isError ? <Notice tone="error">Could not cancel the job.</Notice> : null}
      {jobs.isPending ? <Loading /> : null}
      {jobs.isError ? (
        <ErrorView message="Could not load scheduled jobs." onRetry={() => void jobs.refetch()} />
      ) : null}
      {jobs.isSuccess && jobs.data.content.length === 0 ? (
        <EmptyState title="Nothing scheduled" body="Scheduled uploads appear here." />
      ) : null}
      {jobs.data?.content.map((job) => (
        <JobCard
          key={job.id}
          job={job}
          actions={
            <Button title="Cancel job" variant="danger" onPress={() => setCancelId(job.id)} />
          }
        />
      ))}

      <ModalSheet
        visible={cancelId !== null}
        title="Cancel scheduled job?"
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
        <Muted>The customer will see the job as cancelled and will not be charged.</Muted>
      </ModalSheet>
    </Screen>
  );
}

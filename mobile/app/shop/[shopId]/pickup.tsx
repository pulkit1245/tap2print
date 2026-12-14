import { isApiError } from "@tap2print/shared";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { api } from "@/api/client";
import {
  Button,
  EmptyState,
  ErrorView,
  LabeledInput,
  Loading,
  Muted,
  Notice,
  Row,
  Screen,
  Subtitle,
  Title
} from "@/components/ui";
import { formatDateTime } from "@/lib/format";
import { colors, radius, spacing, type } from "@/theme";

export default function PickupScreen() {
  const { shopId = "" } = useLocalSearchParams<{ shopId: string }>();
  const [selected, setSelected] = useState<string | null>(null);
  const [code, setCode] = useState("");

  const jobs = useQuery({
    queryKey: ["jobs", shopId, "pickup"],
    queryFn: () => api.jobs.list(shopId, { status: ["PRINTED"], size: 100 }),
    refetchInterval: 30_000
  });

  const active = selected ?? jobs.data?.content[0]?.id ?? "";
  const verify = useMutation({
    mutationFn: () => api.jobs.verifyPickup(active, code),
    onSuccess: () => setCode("")
  });

  const locked = isApiError(verify.error) && verify.error.status === 409;
  const invalid = isApiError(verify.error) && verify.error.status === 400;

  return (
    <Screen>
      <View>
        <Title>Verify pickup</Title>
        <Subtitle>
          Ask the customer for the 6-digit pickup code. Five wrong attempts lock
          verification for 15 minutes.
        </Subtitle>
      </View>
      {jobs.isPending ? <Loading /> : null}
      {jobs.isError ? (
        <ErrorView message="Could not load printed jobs." onRetry={() => void jobs.refetch()} />
      ) : null}
      {jobs.isSuccess && jobs.data.content.length === 0 ? (
        <EmptyState title="No printed jobs waiting" />
      ) : null}

      {jobs.data?.content.map((job) => (
        <Pressable
          key={job.id}
          onPress={() => setSelected(job.id)}
          style={[
            styles.job,
            active === job.id && styles.jobActive
          ]}
        >
          <Text style={styles.jobTitle}>
            {job.customerLabel ?? `Job ${job.id.slice(-6)}`}
          </Text>
          <Muted>{formatDateTime(job.createdAt)}</Muted>
          {job.pickupVerifiedAt ? (
            <Text style={styles.verified}>Verified</Text>
          ) : null}
        </Pressable>
      ))}

      {jobs.data && jobs.data.content.length > 0 ? (
        <View style={styles.form}>
          <LabeledInput
            label="Pickup code"
            value={code}
            onChangeText={(value) => setCode(value.replace(/\D/g, "").slice(0, 6))}
            keyboardType="number-pad"
            maxLength={6}
            hint="6 digits, from the customer's tracking screen."
          />
          {verify.isSuccess ? <Notice tone="success">Pickup verified.</Notice> : null}
          {locked ? <Notice tone="error">Pickup is locked for 15 minutes.</Notice> : null}
          {invalid ? <Notice tone="error">Wrong code. Try again.</Notice> : null}
          {verify.isError && !locked && !invalid ? (
            <Notice tone="error">Verification failed.</Notice>
          ) : null}
          <Row>
            <Button
              title="Verify pickup"
              onPress={() => verify.mutate()}
              loading={verify.isPending}
              disabled={!active || code.length !== 6}
              style={{ flex: 1 }}
            />
          </Row>
        </View>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  job: {
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    padding: spacing.md,
    gap: 2
  },
  jobActive: { borderColor: colors.primary, backgroundColor: colors.primarySoft },
  jobTitle: { color: colors.text, fontWeight: "800", fontSize: type.body },
  verified: { color: colors.success, fontWeight: "800", fontSize: type.small },
  form: { gap: spacing.md }
});

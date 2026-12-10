import {
  formatCountdown,
  isApiError,
  type PublicTrackingResponse
} from "@tap2print/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { api } from "@/api/client";
import { PaymentSection } from "@/components/PaymentSection";
import {
  Button,
  Card,
  KeyValue,
  Loading,
  ModalSheet,
  Muted,
  Notice,
  Row,
  Screen,
  StatusBadge,
  Subtitle,
  Title
} from "@/components/ui";
import { useCountdown } from "@/hooks/useCountdown";
import { formatDateTime } from "@/lib/format";
import { readPickupCode } from "@/lib/pickup";
import { spacing, type } from "@/theme";
import { useTheme } from "@/themeContext";

export default function TrackingScreen() {
  const { trackingToken = "" } = useLocalSearchParams<{ trackingToken: string }>();
  const router = useRouter();
  const { colors } = useTheme();
  const queryClient = useQueryClient();
  const [pickupCode, setPickupCode] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const tracking = useQuery({
    queryKey: ["track", trackingToken],
    queryFn: () => api.publicApi.track(trackingToken),
    enabled: trackingToken.length > 0,
    retry: false,
    refetchInterval: 5000
  });

  useEffect(() => {
    let active = true;
    void readPickupCode(trackingToken).then((code) => {
      if (active) setPickupCode(code);
    });
    return () => {
      active = false;
    };
  }, [trackingToken]);

  const remove = useMutation({
    mutationFn: () => api.publicApi.deleteDocument(trackingToken),
    onSuccess: () => {
      setConfirmDelete(false);
      void queryClient.invalidateQueries({ queryKey: ["track", trackingToken] });
    }
  });

  const countdown = useCountdown(tracking.data?.expiresAt ?? null);

  if (tracking.isPending) {
    return (
      <Screen>
        <Loading label="Loading your job…" />
      </Screen>
    );
  }
  if (!tracking.data) {
    const notFound =
      isApiError(tracking.error) && (tracking.error.status === 404 || tracking.error.status === 410);
    return (
      <Screen>
        <Title>{notFound ? "Tracking link not found" : "Could not load the job"}</Title>
        <Subtitle>
          {notFound
            ? "The link may have expired, or the job was deleted."
            : "Check your connection and retry."}
        </Subtitle>
        <Button title="Retry" onPress={() => void tracking.refetch()} />
        <Button title="Back" variant="ghost" onPress={() => router.back()} />
      </Screen>
    );
  }

  const data = tracking.data;
  const deleted = Boolean(data.documentDeletedAt);
  const printing = data.status === "PRINTING";
  const deleteError = remove.isError
    ? isApiError(remove.error) && remove.error.status === 409
      ? "The shop is printing this job. Try again after it finishes."
      : "Could not delete the document."
    : null;

  return (
    <Screen>
      <View style={styles.heading}>
        <Text style={[styles.eyebrow, { color: colors.primary }]}>{data.shopName}</Text>
        <Title>Your print job</Title>
        <Row>
          <StatusBadge status={data.status} />
          <Muted>Refreshes every 5 seconds</Muted>
        </Row>
      </View>

      {tracking.isError ? (
        <Notice tone="warning">Offline. Showing the last known status.</Notice>
      ) : null}
      {remove.isSuccess ? (
        <Notice tone="success">The shop document was deleted now.</Notice>
      ) : null}
      {deleteError ? <Notice tone="error">{deleteError}</Notice> : null}

      <PaymentSection trackingToken={trackingToken} data={data} />

      <Card>
        <KeyValue label="Pages" value={data.pageCount} />
        <KeyValue label="Copies" value={data.options.copies} />
        <KeyValue label="Colour" value={data.options.color === "COLOR" ? "Colour" : "B&W"} />
        <KeyValue label="Paper" value={data.options.paperSize} />
        <KeyValue label="Duplex" value={data.options.duplex ? "Yes" : "No"} />
        {data.options.pageRange ? (
          <KeyValue label="Page range" value={data.options.pageRange} />
        ) : null}
      </Card>

      <Card soft>
        <Text style={[styles.section, { color: colors.text }]}>
          {deleted ? "Document deleted" : "Document expires in"}
        </Text>
        {deleted ? (
          <Muted>
            Deleted {formatDateTime(data.documentDeletedAt)}. The receipt remains
            available to the shop.
          </Muted>
        ) : (
          <Text style={[styles.countdown, { color: colors.primary }]}>
            {formatCountdown(countdown)}
          </Text>
        )}
        <Muted>Uploaded documents are auto-deleted 24 hours after upload.</Muted>
      </Card>

      {pickupCode ? (
        <Card>
          <Text style={[styles.section, { color: colors.text }]}>Pickup code</Text>
          <Text style={[styles.pickup, { color: colors.primary }]}>{pickupCode}</Text>
          <Muted>Show this to the shop when you collect the printout.</Muted>
        </Card>
      ) : (
        <Notice tone="info">
          Pickup code is shown once at upload. If you lost it, ask the shop to
          verify another way.
        </Notice>
      )}

      <Card>
        <Text style={[styles.section, { color: colors.text }]}>Timeline</Text>
        {data.timeline.length === 0 ? (
          <Muted>No updates yet.</Muted>
        ) : (
          data.timeline.map((entry, index) => (
            <Row key={`${entry.status}-${entry.at}-${index}`} style={styles.timelineRow}>
              <StatusBadge status={entry.status} />
              <Muted>{formatDateTime(entry.at)}</Muted>
            </Row>
          ))
        )}
      </Card>

      <Button
        title={remove.isPending ? "Deleting…" : "Delete document now"}
        variant="danger"
        onPress={() => setConfirmDelete(true)}
        disabled={deleted || printing || remove.isPending}
      />
      {printing ? <Muted>Delete is blocked while the shop is printing.</Muted> : null}
      <Button title="Back" variant="ghost" onPress={() => router.back()} />

      <ModalSheet
        visible={confirmDelete}
        title="Delete document now?"
        onClose={() => setConfirmDelete(false)}
        footer={
          <Row>
            <Button
              title="Keep"
              variant="secondary"
              onPress={() => setConfirmDelete(false)}
              style={{ flex: 1 }}
            />
            <Button
              title={remove.isPending ? "Deleting…" : "Delete"}
              variant="danger"
              onPress={() => remove.mutate()}
              loading={remove.isPending}
              style={{ flex: 1 }}
            />
          </Row>
        }
      >
        <Muted>
          This deletes the shop's document immediately. It cannot be undone, and
          the shop will not be able to print it.
        </Muted>
      </ModalSheet>
    </Screen>
  );
}

const styles = StyleSheet.create({
  heading: { gap: spacing.sm, paddingTop: spacing.md },
  eyebrow: {
    fontSize: type.tiny,
    fontWeight: "700",
    letterSpacing: 0.8,
    textTransform: "uppercase"
  },
  section: { fontSize: type.h3, fontWeight: "700" },
  countdown: { fontSize: 30, fontWeight: "800" },
  pickup: {
    fontSize: 36,
    fontWeight: "800",
    letterSpacing: 8,
    textAlign: "center",
    paddingVertical: spacing.sm
  },
  timelineRow: { justifyContent: "flex-start", paddingVertical: 4 }
});

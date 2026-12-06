import type { PaymentMethod, PaymentStatus } from "@tap2print/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { api } from "@/api/client";
import { Button, Muted, Row } from "@/components/ui";
import { spacing, type } from "@/theme";
import { useTheme } from "@/themeContext";

export function PaymentActions({
  jobId,
  paymentStatus,
  paymentReference
}: {
  jobId: string;
  paymentStatus?: PaymentStatus | null;
  paymentReference?: string | null;
}) {
  const { colors } = useTheme();
  const queryClient = useQueryClient();
  const [error, setError] = useState<string | null>(null);

  function refresh() {
    void queryClient.invalidateQueries({ queryKey: ["jobs"] });
    void queryClient.invalidateQueries({ queryKey: ["receipts"] });
    void queryClient.invalidateQueries({ queryKey: ["track"] });
  }

  const mark = useMutation({
    mutationFn: (method: PaymentMethod) =>
      api.jobs.markPaid(jobId, {
        method,
        ...(paymentReference ? { reference: paymentReference } : {})
      }),
    onSuccess: () => {
      setError(null);
      refresh();
    },
    onError: () => setError("Could not mark the payment paid.")
  });

  const reset = useMutation({
    mutationFn: () => api.jobs.resetPayment(jobId),
    onSuccess: () => {
      setError(null);
      refresh();
    },
    onError: () => setError("Could not reset the payment.")
  });

  const status = paymentStatus ?? "UNPAID";
  const busy = mark.isPending || reset.isPending;

  return (
    <View style={styles.wrap}>
      {status === "PAID" ? (
        <Button
          title={reset.isPending ? "Resetting…" : "Reset payment"}
          variant="ghost"
          small
          onPress={() => reset.mutate()}
          disabled={busy}
        />
      ) : (
        <Row style={styles.row}>
          <Muted>Mark paid</Muted>
          <Button
            title={mark.isPending && mark.variables === "CASH" ? "Marking…" : "Cash"}
            variant="secondary"
            small
            onPress={() => mark.mutate("CASH")}
            disabled={busy}
          />
          <Button
            title={mark.isPending && mark.variables === "UPI" ? "Marking…" : "UPI"}
            small
            onPress={() => mark.mutate("UPI")}
            disabled={busy}
          />
        </Row>
      )}
      {error ? <Text style={[styles.error, { color: colors.danger }]}>{error}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: spacing.xs, marginTop: spacing.xs },
  row: { justifyContent: "flex-start", flexWrap: "wrap", gap: spacing.sm },
  error: { fontSize: type.tiny, fontWeight: "600" }
});

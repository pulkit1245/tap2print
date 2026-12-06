import { formatInrMinor, type PaymentMethod, type PublicTrackingResponse } from "@tap2print/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import * as Linking from "expo-linking";
import { useState } from "react";
import { Clipboard, StyleSheet, Text, View } from "react-native";
import { api } from "@/api/client";
import {
  Button,
  Card,
  KeyValue,
  LabeledInput,
  ModalSheet,
  Muted,
  Notice,
  Row
} from "@/components/ui";
import { formatDateTime } from "@/lib/format";
import { radius, spacing, type } from "@/theme";
import { useTheme } from "@/themeContext";
import { PaymentBadge, paymentMethodLabel } from "./PaymentBadge";

const PAYABLE_STATUSES = new Set([
  "QUEUED",
  "SCHEDULED",
  "PRINTING",
  "PRINTED",
  "PRINT_FAILED"
]);

interface UpiIntentState {
  upiUri: string;
  upiId: string;
  payeeName: string;
}

export function PaymentSection({
  trackingToken,
  data
}: {
  trackingToken: string;
  data: PublicTrackingResponse;
}) {
  const { colors } = useTheme();
  const queryClient = useQueryClient();
  const [intent, setIntent] = useState<UpiIntentState | null>(null);
  const [confirmPaid, setConfirmPaid] = useState(false);
  const [reference, setReference] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const key = ["track", trackingToken] as const;

  const selectMethod = useMutation({
    mutationFn: (method: PaymentMethod) =>
      api.publicApi.selectPaymentMethod(trackingToken, method),
    onSuccess: (updated) => {
      setError(null);
      setSubmitError(null);
      if (updated.paymentMethod !== "UPI") {
        setIntent(null);
      }
      queryClient.setQueryData(key, updated);
    },
    onError: () => setError("Could not update the payment. Try again.")
  });

  const startUpi = useMutation({
    mutationFn: async () => {
      const selected = await api.publicApi.selectPaymentMethod(trackingToken, "UPI");
      const nextIntent = await api.publicApi.requestUpiIntent(trackingToken);
      return { selected, intent: nextIntent };
    },
    onSuccess: ({ selected, intent: nextIntent }) => {
      setError(null);
      setSubmitError(null);
      setCopied(false);
      setIntent({
        upiUri: nextIntent.upiUri,
        upiId: nextIntent.upiId,
        payeeName: nextIntent.payeeName
      });
      queryClient.setQueryData(key, { ...selected, paymentMethod: "UPI" });
    },
    onError: () => setError("Could not start the UPI payment. Try again.")
  });

  const submitPayment = useMutation({
    mutationFn: (value: string) =>
      api.publicApi.submitUpiPayment(trackingToken, value.trim() || undefined),
    onSuccess: (updated) => {
      setError(null);
      setSubmitError(null);
      setConfirmPaid(false);
      setReference("");
      setIntent(null);
      queryClient.setQueryData(key, updated);
    },
    onError: () => setSubmitError("Could not submit the payment. Try again.")
  });

  const status = data.paymentStatus ?? "UNPAID";
  const amount = formatInrMinor(data.amountDueMinor);
  const payable = PAYABLE_STATUSES.has(data.status);

  if (!payable && status !== "PAID" && status !== "PENDING_VERIFICATION") {
    return null;
  }

  async function openUpiApp(upiUri: string) {
    try {
      await Linking.openURL(upiUri);
    } catch {
      setError("No UPI app is available on this device.");
    }
  }

  async function copyUpiId(value: string) {
    try {
      Clipboard.setString(value);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  const header = (
    <Row>
      <Text style={[styles.title, { color: colors.text }]}>Payment</Text>
      <PaymentBadge status={status} method={data.paymentMethod} />
    </Row>
  );

  if (status === "PAID") {
    const methodLabel = paymentMethodLabel(data.paymentMethod) || "—";
    return (
      <Card>
        {header}
        <Text style={[styles.amount, { color: colors.primary }]}>{amount}</Text>
        <Text style={[styles.subtitle, { color: colors.text }]}>Payment received</Text>
        <Muted>
          Paid {amount} by {methodLabel}.
        </Muted>
        <KeyValue label="Method" value={methodLabel} />
        {data.paymentReference ? (
          <KeyValue label="Reference" value={data.paymentReference} />
        ) : null}
        {data.paidAt ? (
          <KeyValue label="Paid at" value={formatDateTime(data.paidAt)} />
        ) : null}
      </Card>
    );
  }

  if (status === "PENDING_VERIFICATION") {
    return (
      <Card>
        {header}
        <Text style={[styles.amount, { color: colors.primary }]}>{amount}</Text>
        <Notice tone="success">
          Waiting for the shop to verify. Your payment is marked as submitted. The
          shop will confirm it shortly.
        </Notice>
        {data.paymentReference ? (
          <Muted>Reference: {data.paymentReference}</Muted>
        ) : null}
        {data.cashEnabled ? (
          <Button
            title={selectMethod.isPending ? "Updating…" : "Pay by cash instead"}
            variant="secondary"
            small
            onPress={() => selectMethod.mutate("CASH")}
            disabled={selectMethod.isPending || startUpi.isPending}
          />
        ) : null}
        {error ? <Notice tone="error">{error}</Notice> : null}
      </Card>
    );
  }

  const method = data.paymentMethod;

  return (
    <Card>
      {header}
      <Muted>Amount due</Muted>
      <Text style={[styles.amount, { color: colors.primary }]}>{amount}</Text>

      {method === "CASH" ? (
        <View style={styles.section}>
          <Notice tone="info">
            Pay {amount} in cash at the counter. The shop will mark this job paid.
          </Notice>
          {data.upiEnabled ? (
            <Button
              title={startUpi.isPending ? "Starting…" : "Pay by UPI instead"}
              variant="secondary"
              small
              onPress={() => startUpi.mutate()}
              disabled={selectMethod.isPending || startUpi.isPending}
            />
          ) : null}
        </View>
      ) : method === "UPI" ? (
        intent ? (
          <View style={styles.section}>
            <Muted>
              Pay {amount} to {intent.payeeName} using any UPI app.
            </Muted>
            <Button title="Open UPI app" onPress={() => void openUpiApp(intent.upiUri)} />
            <View
              style={[
                styles.upiMeta,
                { borderColor: colors.border, backgroundColor: colors.surfaceAlt }
              ]}
            >
              <KeyValue label="UPI ID" value={intent.upiId} />
              <KeyValue label="Payee" value={intent.payeeName} />
              <Button
                title={copied ? "UPI ID copied" : "Copy UPI ID"}
                variant="secondary"
                small
                onPress={() => void copyUpiId(intent.upiId)}
              />
            </View>
            <Button
              title="I have paid"
              onPress={() => {
                setSubmitError(null);
                setConfirmPaid(true);
              }}
            />
          </View>
        ) : (
          <View style={styles.section}>
            <Muted>
              Pay {amount} to {data.upiPayeeName ?? data.shopName} using any UPI app.
            </Muted>
            <Button
              title={startUpi.isPending ? "Starting…" : "Show UPI payment"}
              onPress={() => startUpi.mutate()}
              loading={startUpi.isPending}
              disabled={selectMethod.isPending || startUpi.isPending}
            />
          </View>
        )
      ) : !data.cashEnabled && !data.upiEnabled ? (
        <Notice tone="info">
          Online payment is not configured for this shop. Pay at the counter.
        </Notice>
      ) : (
        <View style={styles.section}>
          <Text style={[styles.subtitle, { color: colors.text }]}>
            How would you like to pay?
          </Text>
          <Row style={styles.choices}>
            {data.cashEnabled ? (
              <Button
                title={selectMethod.isPending ? "Updating…" : "Pay by cash"}
                variant="secondary"
                small
                onPress={() => selectMethod.mutate("CASH")}
                disabled={selectMethod.isPending || startUpi.isPending}
              />
            ) : null}
            {data.upiEnabled ? (
              <Button
                title={startUpi.isPending ? "Starting…" : "Pay by UPI"}
                small
                onPress={() => startUpi.mutate()}
                disabled={selectMethod.isPending || startUpi.isPending}
              />
            ) : null}
          </Row>
        </View>
      )}

      {error ? <Notice tone="error">{error}</Notice> : null}

      <ModalSheet
        visible={confirmPaid}
        title="I have paid"
        onClose={() => setConfirmPaid(false)}
        footer={
          <Row>
            <Button
              title="Cancel"
              variant="secondary"
              onPress={() => setConfirmPaid(false)}
              style={{ flex: 1 }}
            />
            <Button
              title={submitPayment.isPending ? "Submitting…" : "Submit payment info"}
              onPress={() => submitPayment.mutate(reference)}
              loading={submitPayment.isPending}
              style={{ flex: 1 }}
            />
          </Row>
        }
      >
        <Muted>
          Send the shop your payment reference so they can verify it. You can leave
          this blank.
        </Muted>
        <LabeledInput
          label="UTR / last 4 digits (optional)"
          value={reference}
          onChangeText={setReference}
          maxLength={64}
          autoCapitalize="characters"
          placeholder="e.g. 123456789012 or last 4 digits"
        />
        {submitError ? <Notice tone="error">{submitError}</Notice> : null}
      </ModalSheet>
    </Card>
  );
}

const styles = StyleSheet.create({
  title: { fontSize: type.h3, fontWeight: "800", flex: 1 },
  subtitle: { fontSize: type.body, fontWeight: "700" },
  amount: { fontSize: 32, fontWeight: "800", letterSpacing: -0.5 },
  section: { gap: spacing.sm },
  choices: { justifyContent: "flex-start", flexWrap: "wrap", gap: spacing.sm },
  upiMeta: {
    gap: spacing.xs,
    padding: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1
  }
});

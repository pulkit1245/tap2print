import { useQuery } from "@tanstack/react-query";
import { useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import QRCode from "react-native-qrcode-svg";
import { api } from "@/api/client";
import { PaymentActions } from "@/components/PaymentActions";
import { PaymentBadge, paymentMethodLabel } from "@/components/PaymentBadge";
import {
  Button,
  Card,
  EmptyState,
  ErrorView,
  KeyValue,
  Loading,
  Muted,
  Notice,
  Row,
  Screen,
  Subtitle,
  Title
} from "@/components/ui";
import { formatDateTime, formatInrMinor } from "@/lib/format";
import { colors, spacing, type } from "@/theme";

export default function ReceiptsScreen() {
  const { shopId = "" } = useLocalSearchParams<{ shopId: string }>();
  const [page, setPage] = useState(0);

  const receipts = useQuery({
    queryKey: ["receipts", shopId, page],
    queryFn: () => api.receipts.listForShop(shopId, { page, size: 20 }),
    refetchInterval: 60_000
  });

  return (
    <Screen>
      <View>
        <Title>Receipts</Title>
        <Subtitle>
          Receipts are permanent. Their document-deleted proof is read from the
          job, never rewritten.
        </Subtitle>
      </View>
      {receipts.isPending ? <Loading /> : null}
      {receipts.isError ? (
        <ErrorView message="Could not load receipts." onRetry={() => void receipts.refetch()} />
      ) : null}
      {receipts.isSuccess && receipts.data.content.length === 0 ? (
        <EmptyState title="No receipts yet" body="Completed prints create receipts." />
      ) : null}

      {receipts.data?.content.map((receipt) => (
        <Card key={receipt.id}>
          <Row>
            <View style={{ flex: 1 }}>
              <Text style={styles.eyebrow}>
                {receipt.type === "REPRINT" ? "Reprint" : "Original"}
              </Text>
              <Text style={styles.number}>{receipt.receiptNumber}</Text>
              <Muted>{formatDateTime(receipt.issuedAt)}</Muted>
            </View>
            <View style={{ alignItems: "flex-end", gap: spacing.xs }}>
              <PaymentBadge
                status={receipt.paymentStatus}
                method={receipt.paymentMethod}
              />
              <Text style={styles.amount}>{formatInrMinor(receipt.amountMinor)}</Text>
            </View>
          </Row>
          <KeyValue label="Pages" value={receipt.pages} />
          <KeyValue label="Copies" value={receipt.copies} />
          <KeyValue label="Colour" value={receipt.color === "COLOR" ? "Colour" : "B&W"} />
          <KeyValue label="Duplex" value={receipt.duplex ? "Yes" : "No"} />
          <KeyValue
            label="Document deleted"
            value={
              receipt.documentDeletedAt
                ? formatDateTime(receipt.documentDeletedAt)
                : "Not yet"
            }
          />
          {receipt.paymentStatus === "PAID" ? (
            <View style={{ gap: spacing.xs, marginTop: spacing.sm }}>
              <Muted>
                Paid {formatInrMinor(receipt.amountDueMinor ?? receipt.amountMinor)} by{" "}
                {paymentMethodLabel(receipt.paymentMethod) || "—"}
              </Muted>
              {receipt.paymentReference ? (
                <KeyValue label="Reference" value={receipt.paymentReference} />
              ) : null}
              {receipt.paidAt ? (
                <KeyValue label="Paid at" value={formatDateTime(receipt.paidAt)} />
              ) : null}
            </View>
          ) : receipt.upiUri ? (
            <View style={styles.upi}>
              <QRCode value={receipt.upiUri} size={124} backgroundColor="#fff" />
              <View style={{ flex: 1 }}>
                <Text style={styles.upiTitle}>Scan to pay with UPI</Text>
                <Muted>Amount and receipt number are encoded in the QR.</Muted>
              </View>
            </View>
          ) : (
            <Notice tone="info">No UPI ID configured for this shop.</Notice>
          )}
          {receipt.jobId ? (
            <PaymentActions
              jobId={receipt.jobId}
              paymentStatus={receipt.paymentStatus}
              paymentReference={receipt.paymentReference}
            />
          ) : null}
        </Card>
      ))}

      {receipts.data && receipts.data.totalPages > 1 ? (
        <Row>
          <Button
            title="Previous"
            variant="secondary"
            small
            onPress={() => setPage((value) => Math.max(0, value - 1))}
            disabled={page <= 0}
          />
          <Muted>
            Page {page + 1} of {receipts.data.totalPages}
          </Muted>
          <Button
            title="Next"
            variant="secondary"
            small
            onPress={() =>
              setPage((value) => Math.min(receipts.data.totalPages - 1, value + 1))
            }
            disabled={page >= receipts.data.totalPages - 1}
          />
        </Row>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  eyebrow: { color: colors.primary, fontSize: type.tiny, fontWeight: "800" },
  number: { color: colors.text, fontSize: type.h3, fontWeight: "900" },
  amount: { color: colors.primaryDark, fontSize: type.h2, fontWeight: "900" },
  upi: {
    flexDirection: "row",
    gap: spacing.md,
    alignItems: "center",
    paddingTop: spacing.sm
  },
  upiTitle: { color: colors.text, fontWeight: "800", fontSize: type.body }
});

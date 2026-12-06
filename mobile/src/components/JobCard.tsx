import type { PrintingJobResponse } from "@tap2print/shared";
import type { ReactNode } from "react";
import { StyleSheet, Text, View } from "react-native";
import { formatDateTime, formatInrMinor } from "@/lib/format";
import { spacing, type } from "@/theme";
import { useTheme } from "@/themeContext";
import { PaymentActions } from "./PaymentActions";
import { PaymentBadge } from "./PaymentBadge";
import { Card, KeyValue, Muted, Row, StatusBadge } from "./ui";

const PAYABLE_STATUSES = ["QUEUED", "SCHEDULED", "PRINTING", "PRINTED", "PRINT_FAILED"];

export function JobCard({
  job,
  actions,
  extra
}: {
  job: PrintingJobResponse;
  actions?: ReactNode;
  extra?: ReactNode;
}) {
  const { colors } = useTheme();
  return (
    <Card>
      <Row>
        <View style={styles.titleRow}>
          <StatusBadge status={job.status} />
          <Text style={[styles.title, { color: colors.text }]} numberOfLines={1}>
            {job.customerLabel ?? "Walk-in customer"}
          </Text>
        </View>
        <Muted>{formatDateTime(job.createdAt)}</Muted>
      </Row>
      <KeyValue label="Pages" value={job.document.pageCount} />
      <KeyValue label="Copies" value={job.options.copies} />
      <KeyValue
        label="Colour"
        value={job.options.color === "COLOR" ? "Colour" : "B&W"}
      />
      <KeyValue label="Paper" value={job.options.paperSize} />
      <KeyValue label="Duplex" value={job.options.duplex ? "Yes" : "No"} />
      {job.options.pageRange ? (
        <KeyValue label="Page range" value={job.options.pageRange} />
      ) : null}
      {job.scheduledFor ? (
        <KeyValue label="Scheduled" value={formatDateTime(job.scheduledFor)} />
      ) : null}
      <KeyValue label="Document" value={job.document.filenameSanitized} />
      {job.paymentStatus || job.amountDueMinor > 0 ? (
        <View style={[styles.payment, { borderTopColor: colors.border }]}>
          <Row>
            <View style={{ flex: 1 }}>
              <PaymentBadge status={job.paymentStatus} method={job.paymentMethod} />
            </View>
            <Text style={[styles.amount, { color: colors.primary }]}>
              {formatInrMinor(job.amountDueMinor)}
            </Text>
          </Row>
          {PAYABLE_STATUSES.includes(job.status) ||
          job.paymentStatus === "PAID" ||
          job.paymentStatus === "PENDING_VERIFICATION" ? (
            <PaymentActions
              jobId={job.id}
              paymentStatus={job.paymentStatus}
              paymentReference={job.paymentReference}
            />
          ) : null}
        </View>
      ) : null}
      {extra}
      {actions ? <View style={styles.actions}>{actions}</View> : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  titleRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm, flex: 1 },
  title: { fontWeight: "700", fontSize: type.body, flexShrink: 1 },
  actions: { flexDirection: "row", gap: spacing.sm, flexWrap: "wrap", marginTop: spacing.sm },
  payment: { gap: spacing.xs, marginTop: spacing.sm, paddingTop: spacing.sm, borderTopWidth: 1 },
  amount: { fontWeight: "800", fontSize: type.h3 }
});

import type { FailureReason, PrintingJobResponse } from "@tap2print/shared";
import { useQueryClient } from "@tanstack/react-query";
import * as ScreenCapture from "expo-screen-capture";
import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Switch, Text, View } from "react-native";
import { useShopContext } from "@/shop/ShopContext";
import { useClaimPrintFlow } from "@/print/useClaimPrintFlow";
import { radius, spacing, type } from "@/theme";
import { useTheme } from "@/themeContext";
import { Button, LabeledInput, ModalSheet, Muted, Notice, Row } from "./ui";

const REASONS: Array<{ value: FailureReason; label: string }> = [
  { value: "PAPER_JAM", label: "Paper jam" },
  { value: "OUT_OF_PAPER", label: "Out of paper" },
  { value: "PRINTER_OFFLINE", label: "Printer offline" },
  { value: "WRONG_OUTPUT", label: "Wrong output" },
  { value: "OTHER", label: "Other" }
];

export function ClaimPrintDialog({
  job,
  mode,
  onClose
}: {
  job: PrintingJobResponse | null;
  mode: "claim" | "reprint";
  onClose: () => void;
}) {
  const { shop, device, deviceReady } = useShopContext();
  const { colors } = useTheme();
  const queryClient = useQueryClient();
  const flow = useClaimPrintFlow();
  const { state } = flow;
  const startedFor = useRef<string | null>(null);
  const [printerLabel, setPrinterLabel] = useState("");
  const [showFail, setShowFail] = useState(false);
  const [reason, setReason] = useState<FailureReason>("PAPER_JAM");
  const [note, setNote] = useState("");
  const [requeue, setRequeue] = useState(true);
  const visible = job !== null;

  // The print flow can show document content in the system preview.
  useEffect(() => {
    if (!visible) return;
    void ScreenCapture.preventScreenCaptureAsync().catch(() => undefined);
    return () => {
      void ScreenCapture.allowScreenCaptureAsync().catch(() => undefined);
    };
  }, [visible]);

  useEffect(() => {
    if (!job || !device || !visible) return;
    const token = `${job.id}:${mode}`;
    if (startedFor.current === token) return;
    startedFor.current = token;
    setShowFail(false);
    setPrinterLabel("");
    void flow.start(job, device.id, mode);
  }, [job, device, mode, visible, flow]);

  useEffect(() => {
    if (!job) startedFor.current = null;
  }, [job]);

  useEffect(() => {
    if (state.phase === "done" || state.phase === "failed") {
      void queryClient.invalidateQueries({ queryKey: ["jobs", shop.id] });
      void queryClient.invalidateQueries({ queryKey: ["receipts", shop.id] });
    }
  }, [state.phase, queryClient, shop.id]);

  function close() {
    flow.reset();
    startedFor.current = null;
    setShowFail(false);
    setNote("");
    onClose();
  }

  const title =
    mode === "reprint" ? "Reprint job" : state.phase === "done" ? "Printed" : "Print job";

  return (
    <ModalSheet
      visible={visible}
      title={title}
      onClose={close}
      footer={
        state.phase === "done" ? (
          <Button title="Done" onPress={close} />
        ) : state.phase === "failed" ? (
          <Button title="Close" variant="secondary" onPress={close} />
        ) : null
      }
    >
      {!deviceReady ? (
        <Notice tone="warning">
          This device is not registered yet. Wait a moment and reopen the job.
        </Notice>
      ) : null}

      {state.phase === "claiming" ||
      state.phase === "downloading" ||
      state.phase === "storing" ? (
        <View style={styles.center}>
          <ActivityIndicator color={colors.primary} />
          <Text style={[styles.statusText, { color: colors.text }]}>
            {state.phase === "claiming"
              ? "Claiming the job…"
              : state.phase === "downloading"
                ? "Downloading through the shop connection…"
                : "Encrypting the local copy…"}
          </Text>
          <Muted>The document is stored only in the encrypted Vault.</Muted>
        </View>
      ) : null}

      {(state.phase === "ready" || state.phase === "printing") && job ? (
        <View style={styles.stack}>
          <Row>
            <Text style={[styles.jobTitle, { color: colors.text }]}>
              {job.customerLabel ?? "Walk-in customer"}
            </Text>
            <Muted>{job.options.copies} copies</Muted>
          </Row>
          <Muted>
            {job.document.pageCount} pages · {job.options.paperSize} ·{" "}
            {job.options.color === "COLOR" ? "Colour" : "B&W"}
          </Muted>
          <Notice tone="info">
            Print opens the Android system dialog from memory. The PDF is not
            shared or saved as a plaintext file.
          </Notice>
          <Button
            title={state.phase === "printing" ? "Opening printer…" : "Print now"}
            onPress={() => void flow.print()}
            loading={state.phase === "printing"}
          />
          <Button
            title="Report a problem"
            variant="danger"
            onPress={() => setShowFail(true)}
          />
        </View>
      ) : null}

      {state.phase === "printed" && job ? (
        <View style={styles.stack}>
          <Notice tone="success">
            Print dialog opened. Confirm only after the pages came out correctly.
          </Notice>
          <LabeledInput
            label="Printer label (optional)"
            value={printerLabel}
            onChangeText={setPrinterLabel}
            maxLength={120}
            hint="For example: Counter printer"
          />
          <Button
            title="Confirm printed"
            onPress={() =>
              void flow.confirm(printerLabel.trim(), shop.settings.deleteLocalAfterPrint)
            }
          />
          <Button
            title="It failed — report"
            variant="danger"
            onPress={() => setShowFail(true)}
          />
          {shop.settings.deleteLocalAfterPrint ? (
            <Muted>The encrypted local copy will be purged after confirmation.</Muted>
          ) : (
            <Muted>
              This shop keeps the encrypted local copy until its 24-hour expiry.
            </Muted>
          )}
        </View>
      ) : null}

      {state.phase === "confirming" ? (
        <View style={styles.center}>
          <ActivityIndicator color={colors.primary} />
          <Text style={[styles.statusText, { color: colors.text }]}>Confirming and creating the receipt…</Text>
        </View>
      ) : null}

      {state.phase === "done" && state.receipt ? (
        <View style={styles.stack}>
          <Notice tone="success">Receipt {state.receipt.receiptNumber} created.</Notice>
          <Muted>
            {state.receipt.pages} pages · {state.receipt.copies} copies ·{" "}
            {state.receipt.type === "REPRINT" ? "Reprint" : "Original"}
          </Muted>
          {shop.settings.deleteLocalAfterPrint ? (
            <Muted>Encrypted local copy purged.</Muted>
          ) : null}
        </View>
      ) : null}

      {state.phase === "failed" && state.error ? (
        <View style={styles.stack}>
          <Notice tone="error">{state.error.message}</Notice>
          {state.error.code === "LEASE_LOST" ? (
            <Muted>
              Another device or the lease reconciler took over. Refresh the queue
              before trying again.
            </Muted>
          ) : null}
          {state.error.code === "CONFIRM_CONFLICT" ? (
            <Muted>
              The attempt is no longer active. Refresh to see the current job
              state; do not confirm again.
            </Muted>
          ) : null}
          {state.error.code === "CLAIM_CONFLICT" ? (
            <Muted>Another device is printing this job.</Muted>
          ) : null}
          {state.error.code === "CONFIRM_FAILED" ? (
            <Button
              title="Retry confirmation"
              onPress={() =>
                void flow.retryConfirm(
                  printerLabel.trim(),
                  shop.settings.deleteLocalAfterPrint
                )
              }
            />
          ) : null}
        </View>
      ) : null}

      {showFail ? (
        <View style={[styles.failBox, { backgroundColor: colors.dangerSoft }]}>
          <Text style={[styles.failTitle, { color: colors.danger }]}>Report a print failure</Text>
          <Row style={styles.wrap}>
            {REASONS.map((item) => (
              <Pressable
                key={item.value}
                onPress={() => setReason(item.value)}
                style={[
                  styles.chip,
                  { backgroundColor: colors.surface, borderColor: colors.border },
                  reason === item.value && {
                    backgroundColor: colors.danger,
                    borderColor: colors.danger
                  }
                ]}
              >
                <Text
                  style={[
                    styles.chipText,
                    { color: colors.text },
                    reason === item.value && { color: colors.primaryContrast }
                  ]}
                >
                  {item.label}
                </Text>
              </Pressable>
            ))}
          </Row>
          <LabeledInput
            label="Note (optional)"
            value={note}
            onChangeText={setNote}
            maxLength={500}
          />
          <Row>
            <View style={{ flex: 1 }}>
              <Text style={[styles.label, { color: colors.text }]}>Return to queue</Text>
              <Muted>Let another attempt print this job.</Muted>
            </View>
            <Switch value={requeue} onValueChange={setRequeue} />
          </Row>
          <Row>
            <Button
              title="Cancel"
              variant="secondary"
              onPress={() => setShowFail(false)}
              style={{ flex: 1 }}
            />
            <Button
              title="Report failure"
              variant="danger"
              onPress={() => {
                setShowFail(false);
                void flow.reportFailure(reason, note, requeue);
              }}
              style={{ flex: 1 }}
            />
          </Row>
        </View>
      ) : null}
    </ModalSheet>
  );
}

const styles = StyleSheet.create({
  stack: { gap: spacing.md },
  center: { alignItems: "center", gap: spacing.sm, paddingVertical: spacing.lg },
  statusText: { fontWeight: "700", fontSize: type.body },
  jobTitle: { fontWeight: "800", fontSize: type.h3, flex: 1 },
  wrap: { flexWrap: "wrap", justifyContent: "flex-start" },
  label: { fontSize: type.small, fontWeight: "700" },
  failBox: {
    gap: spacing.md,
    borderRadius: radius.md,
    padding: spacing.md
  },
  failTitle: { fontWeight: "800", fontSize: type.body },
  chip: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.pill,
    borderWidth: 1
  },
  chipText: { fontWeight: "700", fontSize: type.small }
});

import type { JobStatus } from "@tap2print/shared";
import type { ReactNode } from "react";
import {
  ActivityIndicator,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type TextInputProps,
  type ViewStyle
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { colors as defaultColors, radius, spacing, type, type ThemeColors } from "@/theme";
import { useTheme } from "@/themeContext";

export function Screen({
  children,
  scroll = true,
  contentStyle
}: {
  children: ReactNode;
  scroll?: boolean;
  contentStyle?: ViewStyle;
}) {
  const { colors } = useTheme();
  const content = (
    <View style={[styles.screenContent, contentStyle]}>{children}</View>
  );
  return (
    <SafeAreaView
      style={[styles.safe, { backgroundColor: colors.background }]}
      edges={["top", "left", "right"]}
    >
      {scroll ? (
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {content}
        </ScrollView>
      ) : (
        content
      )}
    </SafeAreaView>
  );
}

export function Card({
  children,
  soft = false,
  style
}: {
  children: ReactNode;
  soft?: boolean;
  style?: ViewStyle;
}) {
  const { colors, mode } = useTheme();
  return (
    <View
      style={[
        styles.card,
        {
          backgroundColor: soft ? colors.surfaceAlt : colors.surface,
          borderColor: colors.border,
          shadowColor: colors.shadow
        },
        mode === "light" && !soft ? styles.cardElevation : null,
        style
      ]}
    >
      {children}
    </View>
  );
}

export function Title({ children }: { children: ReactNode }) {
  const { colors } = useTheme();
  return <Text style={[styles.h1, { color: colors.text }]}>{children}</Text>;
}

export function Subtitle({ children }: { children: ReactNode }) {
  const { colors } = useTheme();
  return <Text style={[styles.subtitle, { color: colors.muted }]}>{children}</Text>;
}

export function Body({ children }: { children: ReactNode }) {
  const { colors } = useTheme();
  return <Text style={[styles.body, { color: colors.text }]}>{children}</Text>;
}

export function Muted({ children }: { children: ReactNode }) {
  const { colors } = useTheme();
  return <Text style={[styles.muted, { color: colors.muted }]}>{children}</Text>;
}

export function SectionTitle({ children }: { children: ReactNode }) {
  const { colors } = useTheme();
  return <Text style={[styles.h2, { color: colors.text }]}>{children}</Text>;
}

export function Row({
  children,
  style
}: {
  children: ReactNode;
  style?: ViewStyle;
}) {
  return <View style={[styles.row, style]}>{children}</View>;
}

export function Divider() {
  const { colors } = useTheme();
  return <View style={[styles.divider, { backgroundColor: colors.border }]} />;
}

type ButtonVariant = "primary" | "secondary" | "danger" | "ghost";

export function Button({
  title,
  onPress,
  variant = "primary",
  disabled = false,
  loading = false,
  small = false,
  style
}: {
  title: string;
  onPress: () => void;
  variant?: ButtonVariant;
  disabled?: boolean;
  loading?: boolean;
  small?: boolean;
  style?: ViewStyle;
}) {
  const { colors } = useTheme();
  const inactive = disabled || loading;

  const variantBg =
    variant === "primary"
      ? colors.primary
      : variant === "secondary"
        ? colors.surface
        : variant === "danger"
          ? colors.danger
          : "transparent";

  const textColor =
    variant === "secondary"
      ? colors.text
      : variant === "ghost"
        ? colors.primary
        : colors.primaryContrast;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: inactive }}
      onPress={inactive ? undefined : onPress}
      style={({ pressed }) => [
        styles.button,
        small && styles.buttonSmall,
        { backgroundColor: variantBg },
        variant === "secondary" && {
          borderWidth: 1,
          borderColor: colors.borderStrong
        },
        pressed && !inactive && styles.buttonPressed,
        inactive && styles.buttonDisabled,
        style
      ]}
    >
      {loading ? (
        <ActivityIndicator
          color={
            variant === "secondary" || variant === "ghost"
              ? colors.primary
              : colors.primaryContrast
          }
        />
      ) : (
        <Text
          style={[
            styles.buttonText,
            { color: textColor },
            small && styles.buttonTextSmall
          ]}
        >
          {title}
        </Text>
      )}
    </Pressable>
  );
}

export function LabeledInput({
  label,
  hint,
  error,
  style,
  ...inputProps
}: TextInputProps & {
  label: string;
  hint?: string | undefined;
  error?: string | null | undefined;
}) {
  const { colors } = useTheme();
  return (
    <View style={styles.field}>
      <Text style={[styles.label, { color: colors.text }]}>{label}</Text>
      <TextInput
        placeholderTextColor={colors.faint}
        style={[
          styles.input,
          {
            backgroundColor: colors.input,
            borderColor: error ? colors.danger : colors.borderStrong,
            color: colors.text
          },
          style
        ]}
        {...inputProps}
      />
      {error ? (
        <Text style={[styles.errorText, { color: colors.danger }]}>{error}</Text>
      ) : null}
      {!error && hint ? (
        <Text style={[styles.hint, { color: colors.muted }]}>{hint}</Text>
      ) : null}
    </View>
  );
}

export function Notice({
  tone = "info",
  children
}: {
  tone?: "info" | "success" | "warning" | "error";
  children: ReactNode;
}) {
  const { colors } = useTheme();
  const palette =
    tone === "success"
      ? { bg: colors.successSoft, border: colors.success, text: colors.success }
      : tone === "warning"
        ? { bg: colors.warningSoft, border: colors.warning, text: colors.warning }
        : tone === "error"
          ? { bg: colors.dangerSoft, border: colors.danger, text: colors.danger }
          : { bg: colors.infoSoft, border: colors.info, text: colors.info };

  return (
    <View
      style={[
        styles.notice,
        {
          backgroundColor: palette.bg,
          borderColor: palette.border
        }
      ]}
    >
      <Text style={[styles.noticeText, { color: colors.text }]}>{children}</Text>
    </View>
  );
}

export function KeyValue({ label, value }: { label: string; value: ReactNode }) {
  const { colors } = useTheme();
  return (
    <View style={styles.keyValue}>
      <Text style={[styles.keyValueLabel, { color: colors.muted }]}>{label}</Text>
      <Text style={[styles.keyValueValue, { color: colors.text }]}>{value}</Text>
    </View>
  );
}

export function Loading({ label = "Loading…" }: { label?: string }) {
  const { colors } = useTheme();
  return (
    <View style={styles.center}>
      <ActivityIndicator color={colors.primary} />
      <Text style={[styles.muted, { color: colors.muted }]}>{label}</Text>
    </View>
  );
}

export function EmptyState({ title, body }: { title: string; body?: string }) {
  const { colors } = useTheme();
  return (
    <Card soft>
      <Text style={[styles.h3, { color: colors.text }]}>{title}</Text>
      {body ? <Text style={[styles.muted, { color: colors.muted }]}>{body}</Text> : null}
    </Card>
  );
}

export function ErrorView({
  message = "Something went wrong.",
  onRetry
}: {
  message?: string;
  onRetry?: () => void;
}) {
  const { colors } = useTheme();
  return (
    <Card style={{ borderColor: colors.danger }}>
      <Text style={[styles.h3, { color: colors.text }]}>Could not load this screen</Text>
      <Text style={[styles.muted, { color: colors.muted }]}>{message}</Text>
      {onRetry ? (
        <Button title="Retry" onPress={onRetry} variant="secondary" small />
      ) : null}
    </Card>
  );
}

const STATUS_LABEL: Record<JobStatus, string> = {
  CREATED: "Created",
  UPLOADING: "Uploading",
  UPLOAD_FAILED: "Upload failed",
  SCHEDULED: "Scheduled",
  QUEUED: "Queued",
  PRINTING: "Printing",
  PRINT_FAILED: "Print failed",
  PRINTED: "Printed",
  CANCELLED: "Cancelled",
  EXPIRED: "Expired"
};

function statusColors(status: JobStatus, c: ThemeColors): { bg: string; fg: string } {
  switch (status) {
    case "PRINTED":
      return { bg: c.successSoft, fg: c.success };
    case "PRINTING":
      return { bg: c.primarySoft, fg: c.primary };
    case "QUEUED":
      return { bg: c.warningSoft, fg: c.warning };
    case "UPLOAD_FAILED":
    case "PRINT_FAILED":
      return { bg: c.dangerSoft, fg: c.danger };
    case "UPLOADING":
    case "SCHEDULED":
      return { bg: c.infoSoft, fg: c.info };
    default:
      return { bg: c.surfaceAlt, fg: c.muted };
  }
}

export function StatusBadge({ status }: { status: JobStatus }) {
  const { colors } = useTheme();
  const { bg, fg } = statusColors(status, colors);
  return (
    <View style={[styles.badge, { backgroundColor: bg }]}>
      <Text style={[styles.badgeText, { color: fg }]}>{STATUS_LABEL[status]}</Text>
    </View>
  );
}

export function ModalSheet({
  visible,
  title,
  onClose,
  children,
  footer
}: {
  visible: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
}) {
  const { colors } = useTheme();
  return (
    <Modal
      visible={visible}
      animationType="slide"
      transparent
      onRequestClose={onClose}
    >
      <View style={[styles.modalBackdrop, { backgroundColor: colors.backdrop }]}>
        <SafeAreaView
          style={[
            styles.modalSheet,
            { backgroundColor: colors.surface, borderColor: colors.border }
          ]}
          edges={["bottom"]}
        >
          <View style={styles.modalHandleWrap}>
            <View style={[styles.modalHandle, { backgroundColor: colors.borderStrong }]} />
          </View>
          <Row style={{ ...styles.modalHeader, borderBottomColor: colors.border }}>
            <Text style={[styles.h2, { color: colors.text }]}>{title}</Text>
            <Pressable accessibilityRole="button" onPress={onClose} hitSlop={12}>
              <Text style={[styles.modalClose, { color: colors.primary }]}>Close</Text>
            </Pressable>
          </Row>
          <ScrollView
            contentContainerStyle={styles.modalBody}
            keyboardShouldPersistTaps="handled"
          >
            {children}
          </ScrollView>
          {footer ? (
            <View style={[styles.modalFooter, { borderTopColor: colors.border }]}>
              {footer}
            </View>
          ) : null}
        </SafeAreaView>
      </View>
    </Modal>
  );
}

export const uiStyles = StyleSheet.create({
  helper: {
    color: defaultColors.muted,
    fontSize: type.small
  },
  gapSm: { gap: spacing.sm },
  gapMd: { gap: spacing.md }
});

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scrollContent: { paddingBottom: spacing.xxl },
  screenContent: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    gap: spacing.lg
  },
  card: {
    borderRadius: radius.lg,
    padding: spacing.lg,
    borderWidth: 1,
    gap: spacing.sm
  },
  cardElevation: Platform.select({
    ios: {
      shadowOffset: { width: 0, height: 6 },
      shadowOpacity: 0.05,
      shadowRadius: 14
    },
    android: {
      elevation: 2
    },
    default: {}
  }) ?? {},
  h1: {
    fontSize: type.h1,
    fontWeight: "800",
    letterSpacing: -0.5,
    lineHeight: 33
  },
  h2: {
    fontSize: type.h2,
    fontWeight: "700",
    letterSpacing: -0.3
  },
  h3: {
    fontSize: type.h3,
    fontWeight: "700",
    letterSpacing: -0.2
  },
  body: { fontSize: type.body, lineHeight: 22 },
  subtitle: { fontSize: type.body, lineHeight: 22 },
  muted: { fontSize: type.small, lineHeight: 19 },
  row: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.sm
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    marginVertical: spacing.sm
  },
  button: {
    minHeight: 48,
    borderRadius: radius.md,
    paddingHorizontal: spacing.lg,
    alignItems: "center",
    justifyContent: "center"
  },
  buttonSmall: { minHeight: 38, paddingHorizontal: spacing.md, borderRadius: radius.sm },
  buttonPressed: { opacity: 0.84, transform: [{ scale: 0.99 }] },
  buttonDisabled: { opacity: 0.45 },
  buttonText: { fontWeight: "700", fontSize: type.body },
  buttonTextSmall: { fontSize: type.small },
  field: { gap: spacing.xs },
  label: { fontSize: type.small, fontWeight: "600" },
  input: {
    minHeight: 48,
    borderWidth: 1,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    fontSize: type.body
  },
  hint: { fontSize: type.tiny },
  errorText: { fontSize: type.tiny, fontWeight: "600" },
  notice: {
    borderRadius: radius.md,
    padding: spacing.md,
    borderWidth: 1
  },
  noticeText: { fontSize: type.small, lineHeight: 19 },
  keyValue: {
    flexDirection: "row",
    justifyContent: "space-between",
    gap: spacing.md,
    paddingVertical: 3
  },
  keyValueLabel: { fontSize: type.small },
  keyValueValue: {
    fontSize: type.small,
    fontWeight: "600",
    flexShrink: 1,
    textAlign: "right"
  },
  center: {
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.sm,
    paddingVertical: spacing.xl
  },
  badge: {
    alignSelf: "flex-start",
    borderRadius: radius.pill,
    paddingHorizontal: 10,
    paddingVertical: 4
  },
  badgeText: { fontSize: type.tiny, fontWeight: "700" },
  modalBackdrop: {
    flex: 1,
    justifyContent: "flex-end"
  },
  modalSheet: {
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderTopWidth: 1,
    maxHeight: "92%"
  },
  modalHandleWrap: {
    alignItems: "center",
    paddingTop: 10,
    paddingBottom: 2
  },
  modalHandle: {
    width: 36,
    height: 4,
    borderRadius: 2
  },
  modalHeader: {
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth
  },
  modalClose: { fontWeight: "700", fontSize: type.small },
  modalBody: { padding: spacing.lg, gap: spacing.md },
  modalFooter: {
    padding: spacing.lg,
    borderTopWidth: StyleSheet.hairlineWidth,
    gap: spacing.sm
  }
});

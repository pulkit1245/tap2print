import type { PaymentMethod, PaymentStatus } from "@tap2print/shared";
import { StyleSheet, Text, View } from "react-native";
import { radius, spacing, type } from "@/theme";
import { useTheme } from "@/themeContext";

export function paymentStatusLabel(status: PaymentStatus | null | undefined): string {
  switch (status) {
    case "PAID":
      return "Paid";
    case "PENDING_VERIFICATION":
      return "Pending check";
    default:
      return "Unpaid";
  }
}

export function paymentMethodLabel(method: PaymentMethod | null | undefined): string {
  if (method === "CASH") return "Cash";
  if (method === "UPI") return "UPI";
  return "";
}

export function PaymentBadge({
  status,
  method
}: {
  status?: PaymentStatus | null;
  method?: PaymentMethod | null;
}) {
  const { colors } = useTheme();
  const normalized = status ?? "UNPAID";
  const palette =
    normalized === "PAID"
      ? { bg: colors.successSoft, fg: colors.success }
      : normalized === "PENDING_VERIFICATION"
        ? { bg: colors.warningSoft, fg: colors.warning }
        : { bg: colors.dangerSoft, fg: colors.danger };
  const suffix =
    normalized === "PAID" && method ? ` · ${paymentMethodLabel(method)}` : "";
  return (
    <View style={[styles.badge, { backgroundColor: palette.bg }]}>
      <Text style={[styles.text, { color: palette.fg }]}>
        {paymentStatusLabel(normalized)}
        {suffix}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    alignSelf: "flex-start",
    paddingHorizontal: spacing.sm,
    paddingVertical: 3,
    borderRadius: radius.pill
  },
  text: { fontSize: type.tiny, fontWeight: "800" }
});

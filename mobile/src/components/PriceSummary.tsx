import {
  estimatePrice,
  formatInrMinor,
  type PriceInput
} from "@tap2print/shared";
import { StyleSheet, Text, View } from "react-native";
import { radius, spacing, type } from "@/theme";
import { useTheme } from "@/themeContext";

export function PriceSummary({ input }: { input: PriceInput }) {
  const { colors } = useTheme();
  let estimate;
  try {
    estimate = estimatePrice(input);
  } catch {
    return <Text style={[styles.muted, { color: colors.muted }]}>Enter a valid page range.</Text>;
  }
  return (
    <View
      style={[
        styles.card,
        {
          backgroundColor: colors.primarySoft,
          borderColor: colors.border
        }
      ]}
      accessibilityLiveRegion="polite"
    >
      <View style={styles.row}>
        <Text style={[styles.label, { color: colors.text }]}>Estimated price</Text>
        <Text style={[styles.amount, { color: colors.primary }]}>
          {formatInrMinor(estimate.amountMinor)}
        </Text>
      </View>
      <Text style={[styles.muted, { color: colors.muted }]}>
        {estimate.pagesToPrint} page{estimate.pagesToPrint === 1 ? "" : "s"} ×{" "}
        {input.copies} cop{input.copies === 1 ? "y" : "ies"} ·{" "}
        {formatInrMinor(estimate.rateMinor)} per page
      </Text>
      {estimate.duplexApplied ? (
        <Text style={[styles.muted, { color: colors.muted }]}>Duplex discount applied.</Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: radius.md,
    borderWidth: 1,
    padding: spacing.md,
    gap: 4
  },
  row: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  label: { fontWeight: "700", fontSize: type.body },
  amount: { fontWeight: "800", fontSize: type.h2 },
  muted: { fontSize: type.small }
});

import { useNetInfo } from "@react-native-community/netinfo";
import { StyleSheet, Text, View } from "react-native";
import { spacing, type } from "@/theme";
import { useTheme } from "@/themeContext";

export function OfflineBanner() {
  const netInfo = useNetInfo();
  const { colors } = useTheme();
  if (netInfo.isConnected !== false) {
    return null;
  }
  return (
    <View
      style={[
        styles.banner,
        {
          backgroundColor: colors.warningSoft,
          borderBottomColor: colors.warning
        }
      ]}
      accessibilityRole="alert"
    >
      <Text style={[styles.text, { color: colors.warning }]}>
        Offline. Actions will retry when you reconnect.
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.lg
  },
  text: { fontSize: type.small, fontWeight: "600" }
});

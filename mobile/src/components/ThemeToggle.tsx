import { Pressable, StyleSheet, Text } from "react-native";
import Svg, { Circle, Path } from "react-native-svg";
import { radius, spacing, type } from "@/theme";
import { useTheme } from "@/themeContext";

export function ThemeToggle() {
  const { mode, colors, toggleTheme } = useTheme();
  const isDark = mode === "dark";

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={isDark ? "Switch to light mode" : "Switch to dark mode"}
      onPress={toggleTheme}
      style={({ pressed }) => [
        styles.pill,
        {
          backgroundColor: colors.surface,
          borderColor: colors.border
        },
        pressed && { opacity: 0.78 }
      ]}
    >
      <Svg width={14} height={14} viewBox="0 0 24 24" fill="none">
        {isDark ? (
          <>
            <Path
              d="M12 3v2m0 14v2M4.93 4.93l1.41 1.41m11.32 11.32 1.41 1.41M3 12h2m14 0h2M4.93 19.07l1.41-1.41m11.32-11.32 1.41-1.41"
              stroke={colors.muted}
              strokeWidth={2}
              strokeLinecap="round"
            />
            <Circle cx="12" cy="12" r="4" stroke={colors.muted} strokeWidth={2} />
          </>
        ) : (
          <Path
            d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79Z"
            stroke={colors.muted}
            strokeWidth={2}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        )}
      </Svg>
      <Text style={[styles.label, { color: colors.text }]}>
        {isDark ? "Light" : "Dark"}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  pill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: spacing.md,
    paddingVertical: 7,
    borderRadius: radius.pill,
    borderWidth: 1
  },
  label: {
    fontSize: type.small,
    fontWeight: "600"
  }
});

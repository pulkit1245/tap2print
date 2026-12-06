import { View } from "react-native";
import Svg, { Line, Path, Rect } from "react-native-svg";
import { useTheme } from "@/themeContext";

const SIZE_MAP = {
  sm: 28,
  md: 34,
  lg: 42
} as const;

/**
 * Clean, understated Tap2Print geometric mark.
 */
export function BrandMark({ size = "md" }: { size?: "sm" | "md" | "lg" }) {
  const { colors } = useTheme();
  const px = SIZE_MAP[size];

  return (
    <View style={{ width: px, height: px }} accessibilityElementsHidden>
      <Svg width={px} height={px} viewBox="0 0 36 36">
        <Rect x="0" y="0" width="36" height="36" rx="10" fill={colors.primary} />
        <Path
          d="M11 14V11.5C11 11.22 11.22 11 11.5 11H14M22 11H24.5C24.78 11 25 11.22 25 11.5V14M25 22V24.5C25 24.78 24.78 25 24.5 25H22M14 25H11.5C11.22 25 11 24.78 11 24.5V22"
          fill="none"
          stroke={colors.primaryContrast}
          strokeWidth="2.1"
          strokeLinecap="round"
        />
        <Line
          x1="10.5"
          y1="18"
          x2="25.5"
          y2="18"
          stroke={colors.primaryContrast}
          strokeWidth="2.1"
          strokeLinecap="round"
        />
      </Svg>
    </View>
  );
}

export type ThemeMode = "light" | "dark";

export interface ThemeColors {
  background: string;
  surface: string;
  surfaceAlt: string;
  input: string;
  border: string;
  borderStrong: string;
  text: string;
  muted: string;
  faint: string;
  primary: string;
  primaryDark: string;
  primaryContrast: string;
  primarySoft: string;
  accent: string;
  danger: string;
  dangerSoft: string;
  success: string;
  successSoft: string;
  warning: string;
  warningSoft: string;
  info: string;
  infoSoft: string;
  shadow: string;
  backdrop: string;
}

export const lightColors: ThemeColors = {
  background: "#F5F6F8",
  surface: "#FFFFFF",
  surfaceAlt: "#ECEFF4",
  input: "#FFFFFF",
  border: "#E2E6EE",
  borderStrong: "#CBD2DF",
  text: "#111827",
  muted: "#5A6577",
  faint: "#8792A2",
  primary: "#1D4ED8",
  primaryDark: "#1E40AF",
  primaryContrast: "#FFFFFF",
  primarySoft: "#EFF4FF",
  accent: "#0F766E",
  danger: "#B42318",
  dangerSoft: "#FEF3F2",
  success: "#067647",
  successSoft: "#ECFDF3",
  warning: "#B54708",
  warningSoft: "#FFFAEB",
  info: "#175CD3",
  infoSoft: "#EFF8FF",
  shadow: "#0F172A",
  backdrop: "rgba(15, 23, 42, 0.45)"
};

export const darkColors: ThemeColors = {
  background: "#0B0F17",
  surface: "#131A26",
  surfaceAlt: "#1B2434",
  input: "#0F1520",
  border: "#232D3F",
  borderStrong: "#334155",
  text: "#F1F5F9",
  muted: "#94A3B8",
  faint: "#64748B",
  primary: "#3B82F6",
  primaryDark: "#60A5FA",
  primaryContrast: "#FFFFFF",
  primarySoft: "rgba(59, 130, 246, 0.16)",
  accent: "#14B8A6",
  danger: "#F87171",
  dangerSoft: "rgba(180, 35, 24, 0.22)",
  success: "#34D399",
  successSoft: "rgba(6, 118, 71, 0.22)",
  warning: "#FBBF24",
  warningSoft: "rgba(181, 71, 8, 0.22)",
  info: "#60A5FA",
  infoSoft: "rgba(23, 92, 211, 0.22)",
  shadow: "#000000",
  backdrop: "rgba(0, 0, 0, 0.65)"
};

/** Default light palette for static StyleSheet fallbacks. */
export const colors = lightColors;

export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32
} as const;

export const radius = {
  xs: 6,
  sm: 10,
  md: 12,
  lg: 16,
  pill: 999
} as const;

export const type = {
  h1: 26,
  h2: 20,
  h3: 16,
  body: 15,
  small: 13,
  tiny: 11
} as const;

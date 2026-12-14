import { Stack, Redirect, useLocalSearchParams, useRouter, usePathname } from "expo-router";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useAuth } from "@/auth/AuthProvider";
import { ThemeToggle } from "@/components/ThemeToggle";
import { Loading } from "@/components/ui";
import { ShopProvider, useShopContext } from "@/shop/ShopContext";
import { radius, spacing, type } from "@/theme";
import { useTheme } from "@/themeContext";

const NAV = [
  { key: "queue", label: "Queue" },
  { key: "scheduled", label: "Scheduled" },
  { key: "printed", label: "Printed" },
  { key: "failed", label: "Failed" },
  { key: "receipts", label: "Receipts" },
  { key: "pickup", label: "Pickup" },
  { key: "devices", label: "Devices" },
  { key: "qr", label: "QR" },
  { key: "settings", label: "Settings" }
] as const;

export default function ShopLayout() {
  const { shopId = "" } = useLocalSearchParams<{ shopId: string }>();
  const { status } = useAuth();

  if (status === "loading") {
    return <Loading label="Restoring session…" />;
  }
  if (status !== "authenticated") {
    return <Redirect href="/login" />;
  }

  return (
    <ShopProvider shopId={shopId}>
      <ShopShell shopId={shopId} />
    </ShopProvider>
  );
}

function ShopShell({ shopId }: { shopId: string }) {
  const { shop, liveStatus } = useShopContext();
  const { colors } = useTheme();
  const router = useRouter();
  const pathname = usePathname();

  const liveLabel =
    liveStatus === "open" ? "Live" : liveStatus === "offline" ? "Offline" : "Connecting";
  const dotColor =
    liveStatus === "open"
      ? colors.success
      : liveStatus === "offline"
        ? colors.danger
        : colors.muted;

  return (
    <SafeAreaView
      style={[styles.root, { backgroundColor: colors.background }]}
      edges={["top", "left", "right"]}
    >
      <View style={styles.header}>
        <Pressable
          accessibilityRole="button"
          onPress={() => router.replace("/shops")}
          style={{ flex: 1 }}
        >
          <Text style={[styles.eyebrow, { color: colors.muted }]}>Tap2Print shop</Text>
          <Text style={[styles.shopName, { color: colors.text }]} numberOfLines={1}>
            {shop.name}
          </Text>
        </Pressable>
        <View style={styles.headerRight}>
          <View
            style={[
              styles.live,
              { backgroundColor: colors.surface, borderColor: colors.border }
            ]}
          >
            <View style={[styles.dot, { backgroundColor: dotColor }]} />
            <Text style={[styles.liveText, { color: colors.text }]}>{liveLabel}</Text>
          </View>
          <ThemeToggle />
        </View>
      </View>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.nav}
        style={[styles.navBar, { borderBottomColor: colors.border }]}
      >
        {NAV.map((item) => {
          const href = `/shop/${shopId}/${item.key}`;
          const active = pathname === href || pathname.endsWith(`/${item.key}`);
          return (
            <Pressable
              key={item.key}
              accessibilityRole="button"
              onPress={() =>
                router.push({
                  pathname: `/shop/[shopId]/${item.key}` as never,
                  params: { shopId }
                })
              }
              style={[
                styles.navItem,
                {
                  backgroundColor: active ? colors.primary : colors.surface,
                  borderColor: active ? colors.primary : colors.border
                }
              ]}
            >
              <Text
                style={[
                  styles.navText,
                  { color: active ? colors.primaryContrast : colors.text }
                ]}
              >
                {item.label}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>
      <Stack screenOptions={{ headerShown: false }} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
    paddingBottom: spacing.sm,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.sm
  },
  headerRight: { flexDirection: "row", alignItems: "center", gap: spacing.xs },
  eyebrow: { fontSize: type.tiny, fontWeight: "700", textTransform: "uppercase", letterSpacing: 0.6 },
  shopName: { fontSize: type.h2, fontWeight: "800", letterSpacing: -0.3 },
  live: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: spacing.sm,
    paddingVertical: 6,
    borderRadius: radius.pill,
    borderWidth: 1
  },
  dot: { width: 7, height: 7, borderRadius: 4 },
  liveText: { fontSize: type.tiny, fontWeight: "700" },
  navBar: { maxHeight: 50, borderBottomWidth: StyleSheet.hairlineWidth },
  nav: {
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.xs,
    alignItems: "center",
    gap: spacing.sm
  },
  navItem: {
    paddingHorizontal: spacing.md,
    paddingVertical: 7,
    borderRadius: radius.pill,
    borderWidth: 1
  },
  navText: { fontSize: type.small, fontWeight: "600" }
});

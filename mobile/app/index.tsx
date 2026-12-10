import { useRouter } from "expo-router";
import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useAuth } from "@/auth/AuthProvider";
import { BrandMark } from "@/components/BrandMark";
import { ThemeToggle } from "@/components/ThemeToggle";
import {
  Button,
  Card,
  LabeledInput,
  Muted,
  Notice,
  Row,
  Screen,
  Subtitle,
  Title
} from "@/components/ui";
import { extractShopToken, extractTrackingToken } from "@/lib/qr";
import { APP_NAME } from "@/config";
import { spacing, type } from "@/theme";
import { useTheme } from "@/themeContext";

export default function LandingScreen() {
  const router = useRouter();
  const { status } = useAuth();
  const { colors } = useTheme();
  const [shopCode, setShopCode] = useState("");
  const [trackCode, setTrackCode] = useState("");
  const [error, setError] = useState<string | null>(null);

  function openShop() {
    const token = extractShopToken(shopCode);
    if (!token) {
      setError("Paste the code or link from the shop's QR.");
      return;
    }
    setError(null);
    router.push({ pathname: "/s/[token]", params: { token } });
  }

  function openTracking() {
    const token = extractTrackingToken(trackCode);
    if (!token) {
      setError("Paste your tracking link or code.");
      return;
    }
    setError(null);
    router.push({ pathname: "/track/[trackingToken]", params: { trackingToken: token } });
  }

  return (
    <Screen>
      <Row style={styles.topBar}>
        <View style={styles.brandRow}>
          <BrandMark size="sm" />
          <Text style={[styles.brand, { color: colors.text }]}>{APP_NAME}</Text>
        </View>
        <ThemeToggle />
      </Row>

      <View style={styles.hero}>
        <Title>Print from your phone in a few taps.</Title>
        <Subtitle>
          Scan the shop QR, upload a PDF without an account, and track your job.
          Documents are auto-deleted after 24 hours.
        </Subtitle>
      </View>

      <Button title="Scan shop QR" onPress={() => router.push("/scan")} />

      <Card>
        <Text style={[styles.cardTitle, { color: colors.text }]}>Open a shop</Text>
        <Muted>Paste the shop link or code if the camera is not available.</Muted>
        <LabeledInput
          label="Shop code or link"
          value={shopCode}
          onChangeText={setShopCode}
          autoCapitalize="none"
          autoCorrect={false}
          placeholder="https://tap2print.example.com/s/…"
        />
        <Button title="Continue" onPress={openShop} variant="secondary" />
      </Card>

      <Card>
        <Text style={[styles.cardTitle, { color: colors.text }]}>Track your print job</Text>
        <LabeledInput
          label="Tracking code or link"
          value={trackCode}
          onChangeText={setTrackCode}
          autoCapitalize="none"
          autoCorrect={false}
          placeholder="https://tap2print.example.com/track/…"
        />
        <Button title="Track job" onPress={openTracking} variant="secondary" />
      </Card>

      {error ? <Notice tone="error">{error}</Notice> : null}

      <Card soft>
        <Text style={[styles.cardTitle, { color: colors.text }]}>Print shop?</Text>
        <Muted>
          Sign in to manage the shop queue, print documents, and view receipts.
        </Muted>
        <Row>
          <Button
            title={status === "authenticated" ? "Open shops" : "Shopkeeper login"}
            onPress={() => router.push(status === "authenticated" ? "/shops" : "/login")}
          />
        </Row>
      </Card>

      <Notice tone="info">
        Security note: local copies on shop devices are encrypted and auto-deleted
        after printing or expiry.
      </Notice>
    </Screen>
  );
}

const styles = StyleSheet.create({
  topBar: { paddingTop: spacing.xs },
  brandRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  brand: {
    fontWeight: "800",
    fontSize: type.h3,
    letterSpacing: -0.3
  },
  hero: { gap: spacing.sm, paddingTop: spacing.sm, paddingBottom: spacing.xs },
  cardTitle: { fontSize: type.h3, fontWeight: "700" }
});

import { formatCountdown, type QrSessionCreatedResponse } from "@tap2print/shared";
import { useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import QRCode from "react-native-qrcode-svg";
import { api } from "@/api/client";
import {
  Button,
  Card,
  Loading,
  Muted,
  Notice,
  Row,
  Screen,
  Subtitle,
  Title
} from "@/components/ui";
import { useCountdown } from "@/hooks/useCountdown";
import { useShopContext } from "@/shop/ShopContext";
import { colors, radius, spacing, type } from "@/theme";

const REFRESH_BEFORE_MS = 60_000;

export default function ShopQrScreen() {
  const { shopId = "" } = useLocalSearchParams<{ shopId: string }>();
  const { shop } = useShopContext();
  const [session, setSession] = useState<QrSessionCreatedResponse | null>(null);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const sessionRef = useRef<QrSessionCreatedResponse | null>(null);
  const creatingRef = useRef(false);
  const startedRef = useRef(false);
  const countdown = useCountdown(session?.expiresAt ?? null);

  const createSession = useCallback(async () => {
    if (creatingRef.current) return;
    creatingRef.current = true;
    setCreating(true);
    setError(null);
    try {
      const next = await api.qr.create(shopId);
      const previous = sessionRef.current;
      sessionRef.current = next;
      setSession(next);
      if (previous) {
        void api.qr.revoke(shopId, previous.sessionId).catch(() => undefined);
      }
    } catch {
      setError("Could not create a QR code.");
    } finally {
      creatingRef.current = false;
      setCreating(false);
    }
  }, [shopId]);

  useEffect(() => {
    if (startedRef.current) return;
    startedRef.current = true;
    void createSession();
  }, [createSession]);

  useEffect(() => {
    if (!session) return;
    if (countdown.totalMs > 0 && countdown.totalMs <= REFRESH_BEFORE_MS) {
      void createSession();
    }
  }, [countdown.totalMs, session, createSession]);

  return (
    <Screen>
      <View>
        <Title>Shop QR</Title>
        <Subtitle>
          Customers scan this to upload without an account. It expires
          automatically and can be regenerated.
        </Subtitle>
      </View>
      {error ? <Notice tone="error">{error}</Notice> : null}
      {!session && creating ? <Loading label="Creating QR…" /> : null}

      {session ? (
        <Card style={styles.stage}>
          <Text style={styles.shopName}>{shop.name}</Text>
          <View style={styles.qrFrame}>
            <QRCode value={session.url} size={250} backgroundColor="#fff" />
          </View>
          <Text style={styles.hint}>Scan with the Tap2Print app</Text>
          <Row>
            <Muted>Expires in</Muted>
            <Text style={styles.countdown}>{formatCountdown(countdown)}</Text>
          </Row>
        </Card>
      ) : null}

      <Button
        title={creating ? "Regenerating…" : "Regenerate QR"}
        onPress={() => void createSession()}
        loading={creating}
      />
      <Muted>
        The QR URL is temporary. Existing uploads and tracking links are not
        affected.
      </Muted>
    </Screen>
  );
}

const styles = StyleSheet.create({
  stage: { alignItems: "center", gap: spacing.md, paddingVertical: spacing.xl },
  shopName: { color: colors.text, fontSize: type.h2, fontWeight: "900" },
  qrFrame: {
    padding: spacing.md,
    backgroundColor: "#fff",
    borderRadius: radius.md
  },
  hint: { color: colors.text, fontWeight: "700", fontSize: type.body },
  countdown: { color: colors.primaryDark, fontWeight: "900", fontSize: type.h3 }
});

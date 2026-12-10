import { CameraView, useCameraPermissions } from "expo-camera";
import { useRouter } from "expo-router";
import { useRef, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import {
  Button,
  LabeledInput,
  Notice,
  Screen,
  Subtitle,
  Title
} from "@/components/ui";
import { extractShopToken } from "@/lib/qr";
import { radius, spacing, type } from "@/theme";
import { useTheme } from "@/themeContext";

export default function ScanScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const [permission, requestPermission] = useCameraPermissions();
  const [manual, setManual] = useState("");
  const [error, setError] = useState<string | null>(null);
  const locked = useRef(false);

  function open(value: string) {
    const token = extractShopToken(value);
    if (!token) {
      setError("That QR code is not a Tap2Print shop code.");
      return;
    }
    setError(null);
    router.replace({ pathname: "/s/[token]", params: { token } });
  }

  if (!permission) {
    return (
      <Screen>
        <Title>Scan the shop QR</Title>
        <Subtitle>Checking camera permission…</Subtitle>
      </Screen>
    );
  }

  if (!permission.granted) {
    return (
      <Screen>
        <Title>Camera access needed</Title>
        <Subtitle>
          Tap2Print only uses the camera to read a print shop's QR code. You can
          also paste the shop link below.
        </Subtitle>
        <Button title="Allow camera" onPress={() => void requestPermission()} />
        <LabeledInput
          label="Shop code or link"
          value={manual}
          onChangeText={setManual}
          autoCapitalize="none"
          autoCorrect={false}
        />
        {error ? <Notice tone="error">{error}</Notice> : null}
        <Button title="Open shop" variant="secondary" onPress={() => open(manual)} />
        <Button title="Back" variant="ghost" onPress={() => router.back()} />
      </Screen>
    );
  }

  return (
    <View style={styles.root}>
      <CameraView
        style={StyleSheet.absoluteFill}
        facing="back"
        barcodeScannerSettings={{ barcodeTypes: ["qr"] }}
        onBarcodeScanned={(result) => {
          if (locked.current) return;
          const token = extractShopToken(result.data);
          if (token) {
            locked.current = true;
            router.replace({ pathname: "/s/[token]", params: { token } });
          }
        }}
      />
      <View style={styles.overlay}>
        <View style={[styles.frame, { borderColor: colors.primary }]} />
        <Text style={styles.overlayTitle}>Point at the shop's QR code</Text>
        <Text style={styles.overlayHint}>The code opens the upload screen.</Text>
      </View>
      <View style={styles.bottom}>
        <Button title="Cancel" variant="secondary" onPress={() => router.back()} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#000" },
  overlay: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.sm,
    padding: spacing.xl
  },
  frame: {
    width: 240,
    height: 240,
    borderRadius: radius.lg,
    borderWidth: 3
  },
  overlayTitle: {
    color: "#fff",
    fontSize: type.h3,
    fontWeight: "800",
    marginTop: spacing.lg
  },
  overlayHint: { color: "#DBE6E1", fontSize: type.small },
  bottom: {
    padding: spacing.lg,
    backgroundColor: "rgba(0,0,0,0.5)"
  }
});

import { isApiError } from "@tap2print/shared";
import { Redirect, useRouter } from "expo-router";
import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useAuth } from "@/auth/AuthProvider";
import { BrandMark } from "@/components/BrandMark";
import { ThemeToggle } from "@/components/ThemeToggle";
import {
  Button,
  Card,
  LabeledInput,
  Loading,
  Muted,
  Notice,
  Row,
  Screen,
  Subtitle,
  Title
} from "@/components/ui";
import { APP_NAME } from "@/config";
import { spacing, type } from "@/theme";
import { useTheme } from "@/themeContext";

export default function LoginScreen() {
  const router = useRouter();
  const { status, login, register } = useAuth();
  const { colors } = useTheme();
  const [mode, setMode] = useState<"login" | "register">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (status === "loading") {
    return (
      <Screen>
        <Loading label="Restoring session…" />
      </Screen>
    );
  }
  if (status !== "authenticated") {
    // stay on login screen
  } else {
    return <Redirect href="/shops" />;
  }

  async function submit() {
    setBusy(true);
    setError(null);
    try {
      if (mode === "login") {
        await login({ email: email.trim(), password });
      } else {
        await register({
          email: email.trim(),
          password,
          displayName: displayName.trim(),
          role: "SHOPKEEPER"
        });
      }
      router.replace("/shops");
    } catch (caught) {
      if (isApiError(caught)) {
        setError(caught.message);
      } else {
        setError("Could not sign in. Check your connection and try again.");
      }
    } finally {
      setBusy(false);
    }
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

      <View style={styles.heading}>
        <Title>
          {mode === "login" ? "Shopkeeper login" : "Create a shopkeeper account"}
        </Title>
        <Subtitle>
          Refresh tokens are stored in Android SecureStore. Access tokens stay in
          memory only.
        </Subtitle>
      </View>

      {error ? <Notice tone="error">{error}</Notice> : null}

      <Card>
        {mode === "register" ? (
          <LabeledInput
            label="Display name"
            value={displayName}
            onChangeText={setDisplayName}
            autoComplete="name"
          />
        ) : null}
        <LabeledInput
          label="Email"
          value={email}
          onChangeText={setEmail}
          autoCapitalize="none"
          autoComplete="email"
          keyboardType="email-address"
        />
        <LabeledInput
          label="Password"
          value={password}
          onChangeText={setPassword}
          secureTextEntry
          autoComplete={mode === "login" ? "current-password" : "new-password"}
          hint={mode === "register" ? "At least 8 characters." : undefined}
        />
        <Button
          title={mode === "login" ? "Sign in" : "Create account"}
          onPress={() => void submit()}
          loading={busy}
          disabled={
            email.trim().length === 0 ||
            password.length < 8 ||
            (mode === "register" && displayName.trim().length === 0)
          }
        />
      </Card>

      <Row>
        <Muted>
          {mode === "login" ? "Need an account?" : "Already registered?"}
        </Muted>
        <Button
          title={mode === "login" ? "Register" : "Sign in"}
          variant="ghost"
          small
          onPress={() => {
            setError(null);
            setMode(mode === "login" ? "register" : "login");
          }}
        />
      </Row>
      <Button title="Back" variant="ghost" onPress={() => router.back()} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  topBar: { paddingTop: spacing.xs },
  brandRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  brand: { fontWeight: "800", fontSize: type.h3, letterSpacing: -0.3 },
  heading: { gap: spacing.xs }
});

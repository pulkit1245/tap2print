import type { ErrorInfo, ReactNode } from "react";
import { Component } from "react";
import { StyleSheet, Text, View } from "react-native";
import { reportError } from "@/lib/monitoring";
import { colors, spacing, type } from "@/theme";
import { Button } from "./ui";

interface Props {
  readonly children: ReactNode;
}

interface State {
  readonly error: Error | null;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  override componentDidCatch(error: Error, info: ErrorInfo): void {
    reportError(error, { where: "ErrorBoundary", componentStack: info.componentStack });
  }

  private reset = (): void => {
    this.setState({ error: null });
  };

  override render(): ReactNode {
    if (!this.state.error) {
      return this.props.children;
    }
    return (
      <View style={styles.container}>
        <Text style={styles.title}>Tap2Print hit an unexpected error</Text>
        <Text style={styles.body}>
          The app did not send any document or token data. You can retry; if it
          keeps happening, restart the app.
        </Text>
        <Button title="Retry" onPress={this.reset} />
      </View>
    );
  }
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
    padding: spacing.xl,
    gap: spacing.lg,
    justifyContent: "center"
  },
  title: { fontSize: type.h2, fontWeight: "800", color: colors.text },
  body: { fontSize: type.body, color: colors.muted, lineHeight: 22 }
});

import "react-native-gesture-handler";
import { QueryClientProvider } from "@tanstack/react-query";
import { Stack } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { useEffect } from "react";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { storageReady } from "@/api/client";
import { AuthProvider } from "@/auth/AuthProvider";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { OfflineBanner } from "@/components/OfflineBanner";
import { queryClient } from "@/lib/queryClient";
import { initMonitoring } from "@/lib/monitoring";
import { ThemeProvider, useTheme } from "@/themeContext";
import {
  registerVaultBackgroundSweep,
  runVaultStartupSweep
} from "@/vault/maintenance";
import "@/notifications/push";

void SplashScreen.preventAutoHideAsync();
initMonitoring();

function ThemedShell() {
  const { mode, colors } = useTheme();
  return (
    <>
      <StatusBar style={mode === "dark" ? "light" : "dark"} />
      <OfflineBanner />
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: colors.background }
        }}
      />
    </>
  );
}

export default function RootLayout() {
  useEffect(() => {
    void Promise.all([
      storageReady,
      runVaultStartupSweep(),
      registerVaultBackgroundSweep()
    ]).finally(() => {
      void SplashScreen.hideAsync();
    });
  }, []);

  return (
    <ErrorBoundary>
      <SafeAreaProvider>
        <ThemeProvider>
          <QueryClientProvider client={queryClient}>
            <AuthProvider>
              <ThemedShell />
            </AuthProvider>
          </QueryClientProvider>
        </ThemeProvider>
      </SafeAreaProvider>
    </ErrorBoundary>
  );
}

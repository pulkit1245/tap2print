import { QueryClientProvider } from "@tanstack/react-query";
import { AnimatePresence } from "framer-motion";
import { BrowserRouter, Navigate, Route, Routes, useLocation } from "react-router-dom";
import { AuthProvider } from "@/auth/AuthProvider";
import { RequireAuth } from "@/auth/RequireAuth";
import { AmbientBackground } from "@/components/AmbientBackground";
import { AppHeader } from "@/components/AppHeader";
import { PageTransition } from "@/components/PageTransition";
import { SplashScreen } from "@/components/SplashScreen";
import { queryClient } from "@/lib/queryClient";
import { ThemeProvider } from "@/lib/theme";
import { LandingPage } from "@/pages/LandingPage";
import { LoginPage } from "@/pages/LoginPage";
import { RegisterPage } from "@/pages/RegisterPage";
import { ShopQrPage } from "@/pages/customer/ShopQrPage";
import { TrackingPage } from "@/pages/customer/TrackingPage";
import { ShopPickerPage } from "@/pages/shop/ShopPickerPage";
import { ShopSetupPage } from "@/pages/shop/ShopSetupPage";
import { ShopRoute } from "@/shop/ShopRoute";
import { QueuePage } from "@/pages/shop/QueuePage";
import { ScheduledPage } from "@/pages/shop/ScheduledPage";
import { PrintedPage } from "@/pages/shop/PrintedPage";
import { FailedPage } from "@/pages/shop/FailedPage";
import { ReceiptsPage } from "@/pages/shop/ReceiptsPage";
import { DevicesPage } from "@/pages/shop/DevicesPage";
import { PickupPage } from "@/pages/shop/PickupPage";
import { ShopQrDisplayPage } from "@/pages/shop/ShopQrDisplayPage";
import { SettingsPage } from "@/pages/shop/SettingsPage";

function AnimatedRoutes() {
  const location = useLocation();
  return (
    <AnimatePresence mode="wait" initial={false}>
      <PageTransition key={location.pathname}>
        <Routes location={location}>
          <Route path="/" element={<LandingPage />} />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<RegisterPage />} />
          <Route path="/s/:token" element={<ShopQrPage />} />
          <Route path="/track/:trackingToken" element={<TrackingPage />} />
          <Route
            path="/app"
            element={
              <RequireAuth>
                <ShopPickerPage />
              </RequireAuth>
            }
          />
          <Route
            path="/app/setup"
            element={
              <RequireAuth>
                <ShopSetupPage />
              </RequireAuth>
            }
          />
          <Route
            path="/app/shops/:shopId"
            element={
              <RequireAuth>
                <ShopRoute />
              </RequireAuth>
            }
          >
            <Route index element={<Navigate to="queue" replace />} />
            <Route path="queue" element={<QueuePage />} />
            <Route path="scheduled" element={<ScheduledPage />} />
            <Route path="printed" element={<PrintedPage />} />
            <Route path="failed" element={<FailedPage />} />
            <Route path="receipts" element={<ReceiptsPage />} />
            <Route path="devices" element={<DevicesPage />} />
            <Route path="pickup" element={<PickupPage />} />
            <Route path="qr" element={<ShopQrDisplayPage />} />
            <Route path="settings" element={<SettingsPage />} />
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </PageTransition>
    </AnimatePresence>
  );
}

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider>
        <AuthProvider>
          <BrowserRouter>
            <AmbientBackground />
            <SplashScreen />
            <div className="app-shell">
              <AppHeader />
              <AnimatedRoutes />
            </div>
          </BrowserRouter>
        </AuthProvider>
      </ThemeProvider>
    </QueryClientProvider>
  );
}

import { AnimatePresence, motion } from "framer-motion";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { BrandMark } from "@/components/BrandMark";
import { usePrefersReducedMotion } from "@/lib/motion";

const SPLASH_KEY = "tap2print.splash.v1";
const SPLASH_DURATION_MS = 1_550;

function shouldShowSplash(): boolean {
  if (typeof window === "undefined") {
    return false;
  }
  if (typeof window.matchMedia !== "function") {
    return false;
  }
  try {
    if (window.sessionStorage.getItem(SPLASH_KEY) === "1") {
      return false;
    }
  } catch {
    // Storage can be unavailable in privacy modes; the splash is still safe to show once.
  }
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    return false;
  }
  return true;
}

/**
 * First-visit brand moment. It renders above the app, never blocks data loading,
 * plays once per browser session, and is skipped entirely for reduced-motion users.
 */
export function SplashScreen() {
  const { t } = useTranslation();
  const shouldReduceMotion = usePrefersReducedMotion();
  const [visible, setVisible] = useState<boolean>(shouldShowSplash);
  const reduced = Boolean(shouldReduceMotion);
  const shown = visible && !reduced;

  useEffect(() => {
    if (!shown) {
      return;
    }
    try {
      window.sessionStorage.setItem(SPLASH_KEY, "1");
    } catch {
      // Ignore unavailable storage.
    }
    const timer = window.setTimeout(() => setVisible(false), SPLASH_DURATION_MS);
    return () => window.clearTimeout(timer);
  }, [shown]);

  if (reduced) {
    return null;
  }

  return (
    <AnimatePresence>
      {shown ? (
        <motion.div
          key="splash"
          className="splash"
          role="status"
          aria-label={t("common.loading")}
          initial={{ opacity: 1 }}
          exit={{ opacity: 0, scale: 1.025 }}
          transition={{ duration: 0.48, ease: [0.22, 1, 0.36, 1] }}
        >
          <div className="splash__aurora" aria-hidden="true" />
          <div className="splash__content">
            <motion.div
              className="splash__mark-wrap"
              initial={{ opacity: 0, scale: 0.72, rotate: -8 }}
              animate={{ opacity: 1, scale: 1, rotate: 0 }}
              transition={{ type: "spring", stiffness: 170, damping: 18, delay: 0.06 }}
            >
              <motion.span
                className="splash__ring"
                aria-hidden="true"
                animate={{ rotate: 360 }}
                transition={{ duration: 7, repeat: Infinity, ease: "linear" }}
              />
              <BrandMark size="xl" />
            </motion.div>

            <motion.p
              className="splash__brand"
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.5, delay: 0.2, ease: [0.22, 1, 0.36, 1] }}
            >
              {t("common.appName")}
            </motion.p>
            <motion.p
              className="splash__tagline"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.5, delay: 0.32, ease: [0.22, 1, 0.36, 1] }}
            >
              {t("landing.title")}
            </motion.p>

            <div className="splash__progress" aria-hidden="true">
              <motion.span
                initial={{ scaleX: 0 }}
                animate={{ scaleX: 1 }}
                transition={{ duration: 1.35, delay: 0.12, ease: [0.4, 0, 0.2, 1] }}
              />
            </div>
          </div>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}

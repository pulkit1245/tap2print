import { motion } from "framer-motion";
import type { ReactNode } from "react";
import { usePrefersReducedMotion } from "@/lib/motion";

/**
 * Shared enter/exit wrapper for route-level transitions. Transforms are limited
 * to opacity + a small translate so layout and fixed overlays stay stable.
 */
export function PageTransition({ children }: { children: ReactNode }) {
  const shouldReduceMotion = usePrefersReducedMotion();

  if (shouldReduceMotion) {
    return <div className="page-transition">{children}</div>;
  }

  return (
    <motion.div
      className="page-transition"
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -8 }}
      transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
    >
      <motion.span
        className="route-progress"
        aria-hidden="true"
        initial={{ scaleX: 0, opacity: 1 }}
        animate={{ scaleX: 1, opacity: 0 }}
        transition={{ duration: 0.75, ease: "easeOut" }}
      />
      {children}
    </motion.div>
  );
}

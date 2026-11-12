import { useReducedMotion } from "framer-motion";

/**
 * Returns true for users who prefer reduced motion and for environments
 * without matchMedia (for example jsdom in unit tests), so animations stay
 * subtle and test runs do not spin up infinite animation frames.
 */
export function usePrefersReducedMotion(): boolean {
  const reduced = useReducedMotion();
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return true;
  }
  return Boolean(reduced);
}

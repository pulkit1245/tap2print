import { motion, useSpring } from "framer-motion";
import {
  useCallback,
  useSyncExternalStore,
  type PointerEvent as ReactPointerEvent,
  type ReactNode
} from "react";
import { usePrefersReducedMotion } from "@/lib/motion";

const SPRING = { damping: 34, mass: 0.5, stiffness: 250 } as const;
const HOVER_QUERY = "(hover: hover) and (pointer: fine)";

function subscribeFinePointer(onStoreChange: () => void): () => void {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return () => undefined;
  }
  const query = window.matchMedia(HOVER_QUERY);
  query.addEventListener("change", onStoreChange);
  return () => query.removeEventListener("change", onStoreChange);
}

function getFinePointerSnapshot(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return false;
  }
  return window.matchMedia(HOVER_QUERY).matches;
}

export interface GlassCardProps {
  children: ReactNode;
  className?: string;
  interactive?: boolean;
  specular?: boolean;
  padding?: "none" | "sm" | "md" | "lg";
}

function cardClassName(padding: GlassCardProps["padding"], className: string): string {
  return `glass-card glass-card--pad-${padding}${className ? ` ${className}` : ""}`;
}

/**
 * Frosted glass pane adapted from 21st.dev's Glass Card (educalvolpz).
 * The pointer-tracked specular highlight uses a spring so light settles
 * instead of snapping, and stays disabled for touch and reduced-motion users.
 */
export function GlassCard(props: GlassCardProps) {
  const shouldReduceMotion = usePrefersReducedMotion();
  if (shouldReduceMotion) {
    return <StaticGlassCard {...props} />;
  }
  return <AnimatedGlassCard {...props} />;
}

function StaticGlassCard({
  children,
  className = "",
  specular = true,
  padding = "md"
}: GlassCardProps) {
  return (
    <div className={cardClassName(padding, className)}>
      <div className="glass-card__body">{children}</div>
      {specular ? <div aria-hidden="true" className="glass-card__specular" /> : null}
      <div aria-hidden="true" className="glass-card__rim" />
    </div>
  );
}

function AnimatedGlassCard({
  children,
  className = "",
  interactive = true,
  specular = true,
  padding = "md"
}: GlassCardProps) {
  const finePointer = useSyncExternalStore(
    subscribeFinePointer,
    getFinePointerSnapshot,
    () => false
  );
  const specularX = useSpring(0, SPRING);
  const specularY = useSpring(0, SPRING);

  const tracksPointer = interactive && finePointer;

  const handlePointerMove = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      const rect = event.currentTarget.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) {
        return;
      }
      const pointerX = event.clientX - rect.left;
      const pointerY = event.clientY - rect.top;
      specularX.set(pointerX - rect.width * 0.3);
      specularY.set(pointerY - rect.height * 0.28);
    },
    [specularX, specularY]
  );

  const handlePointerLeave = useCallback(() => {
    specularX.set(0);
    specularY.set(0);
  }, [specularX, specularY]);

  return (
    <motion.div
      className={cardClassName(padding, className)}
      {...(tracksPointer
        ? {
            onPointerMove: handlePointerMove,
            onPointerLeave: handlePointerLeave,
            whileHover: { y: -3 }
          }
        : {})}
      transition={{ type: "spring", stiffness: 260, damping: 24 }}
    >
      <div className="glass-card__body">{children}</div>
      {specular ? (
        <motion.div
          aria-hidden="true"
          className="glass-card__specular"
          style={{ x: specularX, y: specularY }}
        />
      ) : null}
      <div aria-hidden="true" className="glass-card__rim" />
    </motion.div>
  );
}

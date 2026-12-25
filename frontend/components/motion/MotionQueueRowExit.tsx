"use client";

import { useEffect, useRef, type CSSProperties, type ReactNode } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { MOTION_DURATION, MOTION_EASE_OUT } from "./tokens";

export const QUEUE_ROW_EXIT_BATCH_LIMIT = 10;
export const QUEUE_ROW_EXIT_OFFSET_X = 16;

/** Skips exit slide animation for bulk queue removals (> 10) or reduced motion. */
export function shouldSkipQueueExit(
  batchSize = 1,
  reducedMotion?: boolean | null,
): boolean {
  return Boolean(reducedMotion) || batchSize > QUEUE_ROW_EXIT_BATCH_LIMIT;
}

export interface MotionQueueRowExitProps {
  /** Controlled exit flag when used outside `<AnimatePresence>`. */
  exiting?: boolean;
  /** Number of rows removed together; `> 10` bypasses animation (`0ms`). */
  batchSize?: number;
  /** Called once exit completes (immediately when skipped). */
  onExitComplete?: () => void;
  className?: string;
  style?: CSSProperties;
  children: ReactNode;
}

const EXIT_REST = { x: 0, opacity: 1 };
const EXIT_SLIDE = { x: QUEUE_ROW_EXIT_OFFSET_X, opacity: 0 };
const EXIT_INSTANT = { x: 0, opacity: 0, transition: { duration: 0 } };
/** Matches CSS token `--motion-exit: 95ms` and `--motion-ease-out`. */
const EXIT_TRANSITION = {
  duration: MOTION_DURATION.popExit,
  ease: MOTION_EASE_OUT,
};
const INSTANT_TRANSITION = { duration: 0 };

/**
 * Queue row exit wrapper for `<AnimatePresence>` or controlled `exiting` removal.
 * Slides right (`x: 16`, `opacity: 0`) over `--motion-exit` (95ms) ease-out for
 * individual removals, skipping immediately when `batchSize > 10` or reduced motion is active.
 */
export function MotionQueueRowExit({
  exiting = false,
  batchSize = 1,
  onExitComplete,
  className,
  style,
  children,
}: MotionQueueRowExitProps) {
  const reduced = useReducedMotion();
  const skipExit = shouldSkipQueueExit(batchSize, reduced);
  const completedRef = useRef(false);
  const onExitCompleteRef = useRef(onExitComplete);

  useEffect(() => {
    onExitCompleteRef.current = onExitComplete;
  }, [onExitComplete]);

  useEffect(() => {
    if (!exiting) {
      completedRef.current = false;
      return;
    }
    if (skipExit && !completedRef.current) {
      completedRef.current = true;
      onExitCompleteRef.current?.();
    }
  }, [exiting, skipExit]);

  const exitTarget = skipExit ? EXIT_INSTANT : EXIT_SLIDE;
  const transition = skipExit ? INSTANT_TRANSITION : EXIT_TRANSITION;

  return (
    <motion.div
      data-exiting={exiting ? "true" : "false"}
      data-exit-skipped={skipExit ? "true" : "false"}
      className={className}
      style={style}
      initial={false}
      animate={exiting ? exitTarget : EXIT_REST}
      exit={exitTarget}
      transition={transition}
      onAnimationComplete={() => {
        if (!exiting || skipExit || completedRef.current) return;
        completedRef.current = true;
        onExitCompleteRef.current?.();
      }}
    >
      {children}
    </motion.div>
  );
}

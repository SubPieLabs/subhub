import type { Transition } from "framer-motion";

/**
 * Unified Prism × SubMate L0 Motion & Physics Contract.
 * Frequency-inverse & asymmetric timing (enter 140–175ms / exit 95–115ms; < 300ms ceiling).
 */
export const MOTION_EASE_OUT = [0.22, 1, 0.36, 1] as const;
export const MOTION_EASE_IN_OUT = [0.4, 0, 0.2, 1] as const;

export const MOTION_DURATION = {
  instant: 0.09,
  popExit: 0.095,
  stepExit: 0.115,
  fast: 0.14,
  branch: 0.15,
  stepEnter: 0.175,
  base: 0.2,
  rail: 0.22,
  slow: 0.26,
} as const;

/** Critically damped glide spring (~160ms, overshoot = 0) for isolated LayoutGroup indicators. */
export const MOTION_SPRING_GLIDE: Transition = {
  type: "spring",
  stiffness: 480,
  damping: 38,
  mass: 0.7,
};

/** Family-Tray bounded height & origin-morph spring (~185ms, strictly overshoot = 0). */
export const MOTION_SPRING_TRAY: Transition = {
  type: "spring",
  stiffness: 420,
  damping: 38,
  mass: 0.75,
};

export const MOTION_SPRING_SNAPPY: Transition = {
  type: "spring",
  stiffness: 420,
  damping: 37,
  mass: 0.78,
};

/** Lifecycle fold spring (~220ms, overshoot = 0) for coordinate-only layout="position". */
export const MOTION_SPRING_FOLD: Transition = {
  type: "spring",
  stiffness: 380,
  damping: 35,
  mass: 0.8,
};

export const MOTION_SPRING_PROGRESS: Transition = {
  type: "spring",
  stiffness: 260,
  damping: 30,
  mass: 0.85,
};

export const MOTION_TRANSITION_FAST: Transition = {
  duration: MOTION_DURATION.fast,
  ease: MOTION_EASE_OUT,
};

export const MOTION_TRANSITION_BASE: Transition = {
  duration: MOTION_DURATION.base,
  ease: MOTION_EASE_OUT,
};

/** Static module-level Web Animations timing for @number-flow/react (prevents 750ms slow default spin). */
export const MOTION_NUMBER_FLOW_TIMING = {
  duration: 190,
  easing: "cubic-bezier(0.22, 1, 0.36, 1)",
} as const;

export const MOTION_NUMBER_OPACITY_TIMING = {
  duration: 120,
  easing: "ease-out",
} as const;

/** Aligned Ant Design 6 ConfigProvider motion tokens so overlays match custom motion curves. */
export const PRISM_ANTD_MOTION_TOKENS = {
  motionDurationFast: "0.14s",
  motionDurationMid: "0.18s",
  motionDurationSlow: "0.24s",
  motionEaseOut: "cubic-bezier(0.22, 1, 0.36, 1)",
  motionEaseOutCirc: "cubic-bezier(0.22, 1, 0.36, 1)",
  motionEaseInOut: "cubic-bezier(0.4, 0, 0.2, 1)",
  motionEaseInOutCirc: "cubic-bezier(0.4, 0, 0.2, 1)",
} as const;

"use client";

import { useState, type CSSProperties, type KeyboardEvent, type ReactNode } from "react";
import { AnimatePresence, LayoutGroup, motion, useReducedMotion } from "framer-motion";
import {
  MOTION_DURATION,
  MOTION_EASE_OUT,
  MOTION_SPRING_GLIDE,
  MOTION_SPRING_PROGRESS,
} from "./tokens";
import styles from "./LayoutPrimitives.module.css";

export type SurfaceMaterialVariant = "s1-solid" | "s2-ticket" | "s3-translucent-deck" | "s4-intent-lens";

/** Stratified S1–S4 Surface Material Vessel enforcing Cohesive Harmony without monotonous boxes. */
export function SurfaceVessel({
  variant = "s1-solid",
  className,
  style,
  children,
}: {
  variant?: SurfaceMaterialVariant;
  className?: string;
  style?: CSSProperties;
  children: ReactNode;
}) {
  return (
    <div
      data-surface-tier={variant}
      style={style}
      className={[styles.surfaceVessel, className].filter(Boolean).join(" ")}
    >
      {children}
    </div>
  );
}

export type MotionGlideOption<K extends string = string> = {
  key: K;
  label: ReactNode;
  badge?: ReactNode;
  disabled?: boolean;
};

/**
 * Surgically adapted ibelick/AnimatedBackground (<MotionGlideTrack>).
 * Dual-layer magnetic choreography:
 * 1) 120ms subtle hover-ghost tracker;
 * 2) Critically damped (`overshoot = 0`) graphite active pill (#27272A dark / bordered light — NEVER solid white colliding with primary CTA).
 */
export function MotionGlideTrack<K extends string = string>({
  scopeId,
  options,
  value,
  onChange,
  ariaLabel,
  role = "tablist",
  size = "sm",
  className,
}: {
  scopeId: string;
  options: readonly MotionGlideOption<K>[];
  value: K;
  onChange: (next: K) => void;
  ariaLabel?: string;
  role?: "tablist" | "radiogroup";
  size?: "xs" | "sm";
  className?: string;
}) {
  const reduced = useReducedMotion();
  const [hoverKey, setHoverKey] = useState<K | null>(null);
  const itemRole = role === "tablist" ? "tab" : "radio";
  const enabledOptions = options.filter((o) => !o.disabled);

  function handleKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    if (enabledOptions.length <= 1) return;
    e.preventDefault();
    const idx = enabledOptions.findIndex((o) => o.key === value);
    const delta = e.key === "ArrowRight" ? 1 : -1;
    const next = enabledOptions[(idx + delta + enabledOptions.length) % enabledOptions.length];
    if (next) onChange(next.key);
  }

  return (
    <LayoutGroup id={scopeId}>
      <div
        role={role}
        aria-label={ariaLabel}
        data-size={size}
        onKeyDown={handleKeyDown}
        onMouseLeave={() => setHoverKey(null)}
        className={[styles.glideTrack, className].filter(Boolean).join(" ")}
      >
        {options.map((opt) => {
          const active = opt.key === value;
          const hovered = hoverKey === opt.key && !active && !opt.disabled;
          return (
            <button
              key={opt.key}
              type="button"
              role={itemRole}
              disabled={opt.disabled}
              aria-selected={role === "tablist" ? active : undefined}
              aria-checked={role === "radiogroup" ? active : undefined}
              tabIndex={active ? 0 : -1}
              data-active={active ? "true" : undefined}
              className={[styles.glideBtn, active ? styles.glideBtnActive : ""].filter(Boolean).join(" ")}
              onMouseEnter={() => { if (!opt.disabled) setHoverKey(opt.key); }}
              onClick={() => { if (!opt.disabled && opt.key !== value) onChange(opt.key); }}
            >
              {hovered ? (
                <motion.span
                  layoutId={`${scopeId}-hover-ghost`}
                  className={styles.glideHoverGhost}
                  transition={reduced ? { duration: 0 } : { duration: 0.12, ease: MOTION_EASE_OUT }}
                />
              ) : null}
              {active ? (
                <motion.span
                  layoutId={`${scopeId}-indicator`}
                  className={styles.glideIndicator}
                  transition={reduced ? { duration: 0 } : MOTION_SPRING_GLIDE}
                />
              ) : null}
              <span className={styles.glideLabel}>
                {opt.label}
                {opt.badge !== undefined && opt.badge !== null ? (
                  <span className={styles.glideBadge}>{opt.badge}</span>
                ) : null}
              </span>
            </button>
          );
        })}
      </div>
    </LayoutGroup>
  );
}

/**
 * Surgically adapted ibelick/Disclosure + CSS Grid `0fr -> 1fr` (<MotionDisclosure> / <MotionBranchSlot>).
 * Outer CSS Grid guarantees 0.00px overshoot & zero 100dvh scrollbar flash (`inert` when closed);
 * inner body adds a synchronized `-5px -> 0` + opacity reveal (150ms) so disclosures feel alive, not mechanical.
 */
export function MotionDisclosure({
  open = true,
  className,
  innerClassName,
  children,
}: {
  open?: boolean;
  className?: string;
  innerClassName?: string;
  children: ReactNode;
}) {
  return (
    <div
      data-open={open ? "true" : "false"}
      aria-hidden={!open}
      inert={!open ? true : undefined}
      className={[styles.branchCollapseGrid, className].filter(Boolean).join(" ")}
    >
      <div className={styles.branchCollapseClip}>
        <div className={[styles.branchCollapseBody, innerClassName].filter(Boolean).join(" ")}>
          {children}
        </div>
      </div>
    </div>
  );
}

export function MotionBranchSlot({
  open = true,
  branchKey,
  mode = "collapse",
  className,
  innerClassName,
  children,
}: {
  open?: boolean;
  branchKey?: string;
  mode?: "collapse" | "step";
  className?: string;
  innerClassName?: string;
  children: ReactNode;
}) {
  const reduced = useReducedMotion();

  if (mode === "step") {
    return (
      <div className={[styles.branchStepOuter, className].filter(Boolean).join(" ")}>
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={branchKey ?? "default"}
            className={innerClassName}
            initial={reduced ? { opacity: 1 } : { opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reduced ? { opacity: 0 } : { opacity: 0, y: -4 }}
            transition={reduced ? { duration: 0 } : { duration: MOTION_DURATION.branch, ease: MOTION_EASE_OUT }}
          >
            {children}
          </motion.div>
        </AnimatePresence>
      </div>
    );
  }

  return (
    <MotionDisclosure open={open} className={className} innerClassName={innerClassName}>
      {children}
    </MotionDisclosure>
  );
}

/** Width-locked deterministic action/status slot (<MotionActionMorph> — strictly 0.00px sibling shift). */
export function MotionActionMorph({
  active,
  idleContent,
  activeContent,
  className,
}: {
  active: boolean;
  idleContent: ReactNode;
  activeContent: ReactNode;
  className?: string;
}) {
  return (
    <span
      data-active={active ? "true" : "false"}
      className={[styles.actionMorph, className].filter(Boolean).join(" ")}
    >
      <span className={styles.actionCellIdle} aria-hidden={active}>
        {idleContent}
      </span>
      <span className={styles.actionCellActive} aria-hidden={!active}>
        {activeContent}
      </span>
    </span>
  );
}

export type MotionProgressTone = "primary" | "active" | "success" | "warning" | "danger" | "neutral";

/** Continuous GPU-composited progress bar (`transform: scaleX`, left origin). */
export function MotionProgressBar({
  ratio,
  tone = "primary",
  height = 4,
  ariaLabel,
  className,
}: {
  ratio: number;
  tone?: MotionProgressTone;
  height?: number;
  ariaLabel?: string;
  className?: string;
}) {
  const reduced = useReducedMotion();
  const clamped = Number.isFinite(ratio) ? Math.min(1, Math.max(0, ratio)) : 0;
  return (
    <span
      className={[styles.progressTrack, className].filter(Boolean).join(" ")}
      style={{ height }}
      role="progressbar"
      aria-label={ariaLabel}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(clamped * 100)}
    >
      <motion.span
        className={styles.progressFill}
        data-tone={tone}
        initial={reduced ? false : { scaleX: 0 }}
        animate={{ scaleX: clamped }}
        transition={reduced ? { duration: 0 } : MOTION_SPRING_PROGRESS}
      />
    </span>
  );
}

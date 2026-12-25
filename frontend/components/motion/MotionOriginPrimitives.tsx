"use client";

import type { CSSProperties, ReactNode } from "react";
import { Popover, type PopoverProps } from "antd";
import { Info } from "lucide-react";
import styles from "./MotionOriginPrimitives.module.css";

const ORIGIN_BY_PLACEMENT: Partial<Record<NonNullable<PopoverProps["placement"]>, string>> = {
  top: "bottom center",
  topLeft: "bottom left",
  topRight: "bottom right",
  bottom: "top center",
  bottomLeft: "top left",
  bottomRight: "top right",
  left: "center right",
  right: "center left",
};

export function MotionOriginPopover({
  content,
  placement = "topLeft",
  trigger = "click",
  open,
  onOpenChange,
  mouseEnterDelay = 0.14,
  mouseLeaveDelay = 0.14,
  overlayMaxWidth,
  triggerLabel,
  children,
}: {
  content: ReactNode;
  placement?: PopoverProps["placement"];
  trigger?: PopoverProps["trigger"];
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  mouseEnterDelay?: number;
  mouseLeaveDelay?: number;
  overlayMaxWidth?: number;
  triggerLabel: string;
  children?: ReactNode;
}) {
  const origin = ORIGIN_BY_PLACEMENT[placement] ?? "bottom left";
  const bodyStyle = overlayMaxWidth !== undefined ? ({ maxWidth: overlayMaxWidth } as CSSProperties) : undefined;
  return (
    <Popover
      trigger={trigger}
      placement={placement}
      open={open}
      onOpenChange={onOpenChange}
      mouseEnterDelay={mouseEnterDelay}
      mouseLeaveDelay={mouseLeaveDelay}
      classNames={{ root: styles.originPopoverRoot }}
      styles={{ container: { transformOrigin: origin } as CSSProperties }}
      content={<div className={styles.originPopoverBody} style={bodyStyle}>{content}</div>}
    >
      {children ?? (
        <button type="button" className={styles.infoTriggerBtn} aria-label={triggerLabel}>
          <Info size={12} aria-hidden="true" />
        </button>
      )}
    </Popover>
  );
}

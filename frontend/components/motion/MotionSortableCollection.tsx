"use client";

import { useState, type CSSProperties, type HTMLAttributes, type ReactNode } from "react";
import { createPortal } from "react-dom";
import {
  closestCenter,
  defaultDropAnimationSideEffects,
  DndContext,
  DragOverlay,
  KeyboardSensor,
  MeasuringStrategy,
  MouseSensor,
  TouchSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
  type DropAnimation,
} from "@dnd-kit/core";
import {
  arrayMove,
  rectSortingStrategy,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { useReducedMotion } from "framer-motion";
import { GripVertical } from "lucide-react";
import { useLocale } from "@/lib/i18n/I18nProvider";
import styles from "./MotionSortableCollection.module.css";

export type SortableId = string | number;

const MEASURING_CONFIG = {
  droppable: { strategy: MeasuringStrategy.Always },
};

const DROP_ANIMATION: DropAnimation = {
  duration: 180,
  easing: "cubic-bezier(0.22, 1, 0.36, 1)",
  sideEffects: defaultDropAnimationSideEffects({
    styles: { active: { opacity: "0.28" } },
  }),
};

/** Pure helper: applies a persisted custom ID sequence while appending newly added items at the end. */
export function applyCustomOrder<T>(
  items: readonly T[],
  getId: (item: T) => SortableId,
  orderedIds: readonly SortableId[],
): T[] {
  if (!orderedIds.length || items.length <= 1) return [...items];
  const rank = new Map<string, number>();
  orderedIds.forEach((id, idx) => rank.set(String(id), idx));
  const indexed = items.map((item, fallbackIdx) => ({
    item,
    order: rank.get(String(getId(item))) ?? orderedIds.length + fallbackIdx,
  }));
  indexed.sort((a, b) => a.order - b.order);
  return indexed.map((entry) => entry.item);
}

/** Pure helper: computes next full ID order when dragging `activeId` onto `overId`. */
export function moveOrderedIds(
  allIds: readonly SortableId[],
  activeId: SortableId,
  overId: SortableId,
): SortableId[] {
  const from = allIds.findIndex((id) => String(id) === String(activeId));
  const to = allIds.findIndex((id) => String(id) === String(overId));
  if (from < 0 || to < 0 || from === to) return [...allIds];
  return arrayMove([...allIds], from, to);
}

export type MotionSortableCollectionProps = {
  items: readonly SortableId[];
  layout?: "vertical" | "grid";
  disabled?: boolean;
  onReorder: (activeId: SortableId, overId: SortableId) => void;
  renderOverlay?: (activeId: SortableId) => ReactNode;
  className?: string;
  style?: CSSProperties;
  ariaLabel?: string;
  children: ReactNode;
  dataCatalogItems?: boolean;
  dataCatalogColumns?: number;
};

/**
 * S3 Headerless 1D row / 2D grid direct-manipulation container.
 * Splits MouseSensor (5px instant grab) + TouchSensor (160ms hold, 6px tolerance to protect scroll) + KeyboardSensor,
 * and portals an S3 frosted <DragOverlay adjustScale={false}> to document.body so 100dvh overflow:clip never clips shadows.
 */
export function MotionSortableCollection({
  items,
  layout = "vertical",
  disabled = false,
  onReorder,
  renderOverlay,
  className,
  style,
  ariaLabel,
  children,
  dataCatalogItems,
  dataCatalogColumns,
}: MotionSortableCollectionProps) {
  const reduced = Boolean(useReducedMotion());
  const [activeId, setActiveId] = useState<SortableId | null>(null);

  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 5 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 160, tolerance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  function handleDragStart(event: DragStartEvent) {
    if (disabled) return;
    setActiveId(event.active.id);
    if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
      try {
        navigator.vibrate(8);
      } catch (error) {
        if (!(error instanceof Error)) throw error;
      }
    }
  }

  function handleDragEnd(event: DragEndEvent) {
    setActiveId(null);
    if (disabled) return;
    const { active, over } = event;
    if (over && String(active.id) !== String(over.id)) {
      onReorder(active.id, over.id);
    }
  }

  const containerProps = {
    className: [styles.collection, className].filter(Boolean).join(" "),
    style,
    "aria-label": ariaLabel,
    ...(dataCatalogItems ? { "data-catalog-items": "true" } : {}),
    ...(typeof dataCatalogColumns === "number" ? { "data-catalog-columns": dataCatalogColumns } : {}),
  };

  if (disabled) {
    return <div {...containerProps}>{children}</div>;
  }

  const overlayNode =
    typeof document !== "undefined" && renderOverlay
      ? createPortal(
          <DragOverlay adjustScale={false} dropAnimation={reduced ? null : DROP_ANIMATION} zIndex={1200}>
            {activeId !== null ? (
              <div className={styles.overlayVessel} data-s3-drag-overlay="true">
                {renderOverlay(activeId)}
              </div>
            ) : null}
          </DragOverlay>,
          document.body,
        )
      : null;

  return (
    <DndContext
      sensors={sensors}
      measuring={MEASURING_CONFIG}
      collisionDetection={closestCenter}
      onDragStart={handleDragStart}
      onDragEnd={handleDragEnd}
      onDragCancel={() => setActiveId(null)}
    >
      <SortableContext
        items={items.map((id) => id)}
        strategy={layout === "grid" ? rectSortingStrategy : verticalListSortingStrategy}
      >
        <div {...containerProps}>{children}</div>
      </SortableContext>
      {overlayNode}
    </DndContext>
  );
}

export type MotionSortableHandleRenderProps = {
  handleProps: HTMLAttributes<HTMLButtonElement>;
  isDragging: boolean;
  disabled: boolean;
};

export function MotionSortableItem({
  id,
  disabled = false,
  className,
  children,
}: {
  id: SortableId;
  disabled?: boolean;
  className?: string;
  children: ReactNode | ((ctx: MotionSortableHandleRenderProps) => ReactNode);
}) {
  const reduced = Boolean(useReducedMotion());
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id,
    disabled,
    transition: reduced ? null : { duration: 180, easing: "cubic-bezier(0.22, 1, 0.36, 1)" },
  });

  // Strictly CSS.Translate (never CSS.Transform scale) so 1px borders and CJK 13px text never distort.
  const translateStyle: CSSProperties = {
    transform: CSS.Translate.toString(transform),
    transition: reduced ? undefined : (transition ?? undefined),
  };

  const handleProps: HTMLAttributes<HTMLButtonElement> = disabled ? {} : { ...attributes, ...listeners };

  return (
    <div
      ref={disabled ? undefined : setNodeRef}
      style={disabled ? undefined : translateStyle}
      data-dragging={isDragging ? "true" : undefined}
      className={[styles.item, isDragging ? styles.itemRecess : "", className].filter(Boolean).join(" ")}
    >
      {typeof children === "function" ? children({ handleProps, isDragging, disabled }) : children}
    </div>
  );
}

export function MotionDragHandle({
  label,
  disabled = false,
  disabledMode = "hide",
  handleProps,
  className,
}: {
  label: string;
  disabled?: boolean;
  disabledMode?: "hide" | "mute";
  handleProps?: HTMLAttributes<HTMLButtonElement>;
  className?: string;
}) {
  const isEn = useLocale() === "en";
  if (disabled && disabledMode === "hide") return null;
  const titleText = disabled
    ? (isEn ? "Custom ordering is locked while filters are active" : "当前筛选状态下已锁定自定义排序")
    : (isEn ? "Drag or press Space + arrow keys to reorder" : "拖拽或按空格+方向键调整顺序");
  return (
    <button
      type="button"
      disabled={disabled}
      aria-label={label}
      title={titleText}
      className={[styles.dragHandle, disabled ? styles.dragHandleDisabled : "", className].filter(Boolean).join(" ")}
      {...(disabled ? {} : handleProps)}
    >
      <GripVertical size={13} aria-hidden="true" />
    </button>
  );
}

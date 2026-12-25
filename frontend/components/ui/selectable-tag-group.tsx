"use client";

import type { CSSProperties, ReactNode } from "react";
import styles from "./selectable-tag-group.module.css";

export type SelectableTagOption<T extends string = string> = {
  value: T;
  label: ReactNode;
  count?: number | string;
  icon?: ReactNode;
  disabled?: boolean;
  title?: string;
};

type SingleProps<T extends string> = {
  mode?: "single";
  value?: T;
  onChange?: (next: T) => void;
};

type MultiProps<T extends string> = {
  mode: "multiple";
  value?: T[];
  onChange?: (next: T[]) => void;
};

export type SelectableTagGroupProps<T extends string = string> = (SingleProps<T> | MultiProps<T>) & {
  options: readonly SelectableTagOption<T>[];
  size?: "sm" | "md";
  columns?: 2 | 3 | 4;
  disabled?: boolean;
  ariaLabel?: string;
  className?: string;
};

/**
 * Canonical intrinsic-width tag selector (Doc 17 · 标签选择化).
 * Replaces bloated radio cards, awkward dropdowns for <=8 items, and stretched 1fr bricks.
 * Compatible with AntD <Form.Item> controlled `value` / `onChange`.
 */
export function SelectableTagGroup<T extends string = string>(props: SelectableTagGroupProps<T>) {
  const { options, size = "sm", columns, disabled = false, ariaLabel, className } = props;
  const isMulti = props.mode === "multiple";

  function isSelected(val: T): boolean {
    if (isMulti) {
      return Array.isArray(props.value) && props.value.includes(val);
    }
    return props.value === val;
  }

  function handleSelect(val: T) {
    if (disabled) return;
    if (isMulti) {
      const current = Array.isArray(props.value) ? props.value : [];
      const next = current.includes(val) ? current.filter((item) => item !== val) : [...current, val];
      props.onChange?.(next);
    } else {
      props.onChange?.(val);
    }
  }

  return (
    <div
      role={isMulti ? "group" : "radiogroup"}
      aria-label={ariaLabel}
      className={[columns ? styles.grid : styles.group, className].filter(Boolean).join(" ")}
      style={columns ? ({ "--stg-cols": String(columns) } as CSSProperties) : undefined}
    >
      {options.map((opt) => {
        const active = isSelected(opt.value);
        const itemDisabled = disabled || Boolean(opt.disabled);
        return (
          <button
            key={opt.value}
            type="button"
            role={isMulti ? undefined : "radio"}
            aria-checked={isMulti ? undefined : active}
            aria-pressed={isMulti ? active : undefined}
            data-active={active ? "true" : undefined}
            data-size={size}
            title={opt.title}
            disabled={itemDisabled}
            className={styles.tag}
            onClick={() => handleSelect(opt.value)}
          >
            {opt.icon}
            <span>{opt.label}</span>
            {opt.count !== undefined ? <span className={styles.count}>{opt.count}</span> : null}
          </button>
        );
      })}
    </div>
  );
}

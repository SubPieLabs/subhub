import type { CSSProperties, ReactNode, Ref } from "react";

import styles from "./ConsumerShell.module.css";

export type ConsumerContentVariant = "plain" | "workspace" | "visitor" | "subscription";

export type ConsumerShellProps = {
  children: ReactNode;
  navigation?: ReactNode;
  mobileNavigation?: ReactNode;
  header?: ReactNode;
  className?: string;
  cardClassName?: string;
  mainClassName?: string;
  contentClassName?: string;
  contentVariant?: ConsumerContentVariant;
  style?: CSSProperties;
  cardStyle?: CSSProperties;
  cardRef?: Ref<HTMLDivElement>;
  mainId?: string;
  mainTabIndex?: number;
  skipLink?: { label: string; href: `#${string}` };
  skipLinkClassName?: string;
};

function classes(...values: Array<string | undefined>) {
  return values.filter(Boolean).join(" ");
}

/**
 * Shared geometry for every customer-facing surface.
 *
 * Navigation, headers and business content stay owned by their route domain;
 * viewport sizing, the desktop card, the main column and the content viewport
 * have one implementation here.
 */
export function ConsumerShell({
  children,
  navigation,
  mobileNavigation,
  header,
  className,
  cardClassName,
  mainClassName,
  contentClassName,
  contentVariant = "plain",
  style,
  cardStyle,
  cardRef,
  mainId,
  mainTabIndex,
  skipLink,
  skipLinkClassName,
}: ConsumerShellProps) {
  return (
    <div style={style} className={classes(styles.viewport, className)}>
      {skipLink ? (
        <a className={classes(styles.skipLink, skipLinkClassName)} href={skipLink.href}>
          {skipLink.label}
        </a>
      ) : null}
      <div
        ref={cardRef}
        style={{
          background: "var(--color-surface)",
          color: "var(--color-ink)",
          borderColor: "var(--color-border)",
          ...cardStyle,
        }}
        className={classes(styles.card, cardClassName)}
      >
        {navigation}
        {mobileNavigation}
        <main
          id={mainId}
          tabIndex={mainTabIndex}
          className={classes(styles.main, mainClassName)}
        >
          {header}
          <div
            className={classes(
              styles.content,
              styles[`${contentVariant}Content`],
              contentClassName,
            )}
            data-consumer-content={contentVariant}
          >
            {children}
          </div>
        </main>
      </div>
    </div>
  );
}

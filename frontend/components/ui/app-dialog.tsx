"use client";

import { Button, ConfigProvider, Modal, Skeleton, theme, type ButtonProps, type ModalProps, type ThemeConfig } from "antd";
import { animate, useReducedMotion } from "framer-motion";
import {
  createContext, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore,
  type CSSProperties, type MouseEvent, type ReactNode,
} from "react";
import { Drawer as VaulDrawer } from "vaul";
import { MOTION_SPRING_TRAY, PRISM_ANTD_MOTION_TOKENS } from "../motion/tokens";
import { submateSignalTokens } from "../themes/commerce-palettes";
import dialogStyles from "./app-dialog.module.css";

export type AppDialogSize = "XXS" | "XS" | "S" | "F" | "M" | "T" | "L" | "XL";
export type AppDialogMobile = "dialog" | "fullscreen" | "sheet";
export type AppDialogArchetype = "split" | "ticket" | "form" | "ledger";
export type AppDialogAccent = "deal" | "deck" | "community" | "utility" | "protocol";

type DialogWidth =
  | { size: AppDialogSize; width?: never }
  | { size: "custom"; width: number | string };

export type AppDialogProps = Omit<ModalProps, "width" | "centered" | "title" | "maskClosable" | "focusTriggerAfterClose" | "destroyOnClose" | "bodyStyle" | "maskStyle"> & DialogWidth & {
  title: Exclude<ModalProps["title"], null | undefined | boolean>;
  /** Right-aligned header metadata (live count, eye toggle, status badge, ⓘ rule, refresh) fused into the single top bar. */
  headerMeta?: ReactNode;
  mobile?: AppDialogMobile;
  neutral?: boolean;
  spacing?: "compact" | "relaxed";
  archetype?: AppDialogArchetype;
  accent?: AppDialogAccent;
  /** Left-aligned quiet note (or inline error summary) paired with right-aligned action buttons. */
  footerNote?: ReactNode;
  footerNoteTone?: "muted" | "error";
  /** Increment/change on form submission validation failure to trigger subtle horizontal detent feedback. */
  errorShakeKey?: number | string;
};

const widths: Record<AppDialogSize, number> = { XXS: 256, XS: 300, S: 340, F: 420, M: 480, T: 480, L: 640, XL: 880 };

function resolveArchetypeTransition(archetype?: AppDialogArchetype): string {
  if (archetype === "ticket") return "prism-dialog-ticket";
  if (archetype === "form") return "prism-dialog-form";
  if (archetype === "ledger") return "prism-dialog-ledger";
  if (archetype === "split") return "prism-dialog-split";
  return "prism-dialog-zoom";
}
const subscribe = () => () => {};
const clientReady = () => true;
const serverReady = () => false;

const MOBILE_SHEET_QUERY = "(max-width: 767px)";
function readMobileSheet() {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return false;
  return window.matchMedia(MOBILE_SHEET_QUERY).matches;
}

const ANTD_PORTAL_SELECTOR = ".ant-select-dropdown, .ant-picker-dropdown, .ant-popover, .ant-tooltip, .ant-dropdown, .ant-message";
const FallbackConfigContext = createContext<{ modal?: { className?: string } }>({});

type OriginPoint = { x: number; y: number };
let lastTriggerOrigin: (OriginPoint & { ts: number }) | null = null;
const ORIGIN_TTL_MS = 450;

function recordPointerOrigin(event: PointerEvent | globalThis.MouseEvent) {
  if (typeof event.pageX === "number" && typeof event.pageY === "number" && (event.pageX !== 0 || event.pageY !== 0)) {
    lastTriggerOrigin = { x: event.pageX, y: event.pageY, ts: Date.now() };
    return;
  }
  const target = event.target instanceof Element ? event.target : null;
  if (target && typeof window !== "undefined") {
    const rect = target.getBoundingClientRect();
    if (rect.width > 0 || rect.height > 0) {
      lastTriggerOrigin = {
        x: Math.round(rect.left + rect.width / 2 + (window.scrollX || 0)),
        y: Math.round(rect.top + rect.height / 2 + (window.scrollY || 0)),
        ts: Date.now(),
      };
    }
  }
}

if (typeof document !== "undefined" && typeof document.documentElement?.addEventListener === "function") {
  document.documentElement.addEventListener("pointerdown", recordPointerOrigin, { capture: true, passive: true });
  document.documentElement.addEventListener("click", recordPointerOrigin, { capture: true, passive: true });
}

function readFreshTriggerOrigin(): OriginPoint | undefined {
  if (!lastTriggerOrigin || Date.now() - lastTriggerOrigin.ts > ORIGIN_TTL_MS) return undefined;
  return { x: lastTriggerOrigin.x, y: lastTriggerOrigin.y };
}

const openDialogStack: symbol[] = [];
export function hasOpenAppDialog(): boolean {
  return openDialogStack.length > 0;
}
const stackSubscribers = new Set<() => void>();
function notifyStackSubscribers() {
  for (const listener of stackSubscribers) listener();
}

function hasClassToken(value: unknown, tokenName: string): boolean {
  return typeof value === "string" && value.split(/\s+/).includes(tokenName);
}

function resolveOkButtonProps(okType: ModalProps["okType"]): Pick<ButtonProps, "type" | "danger"> {
  if (okType === "danger") return { type: "primary", danger: true };
  if (!okType || okType === "primary") return { type: "primary" };
  return { type: okType };
}

const useIsomorphicLayoutEffect = typeof window !== "undefined" ? useLayoutEffect : useEffect;

/** Smoothly springs dialog body height changes via ResizeObserver + MOTION_SPRING_TRAY without breaking scroll or maxHeight. */
function DialogBodySizer({ open, reduced, children }: { open: boolean; reduced: boolean; children: ReactNode }) {
  const outerRef = useRef<HTMLDivElement>(null);
  const measureRef = useRef<HTMLDivElement>(null);
  const animationRef = useRef<{ stop: () => void } | null>(null);
  const initializedRef = useRef(false);

  useIsomorphicLayoutEffect(() => {
    const outer = outerRef.current;
    const measure = measureRef.current;
    if (!open || reduced || !outer || !measure || typeof ResizeObserver === "undefined") {
      animationRef.current?.stop();
      animationRef.current = null;
      initializedRef.current = false;
      if (outer) { outer.style.height = ""; outer.style.overflow = ""; }
      return;
    }

    let prevHeight = Math.ceil(measure.offsetHeight);
    if (prevHeight > 0) initializedRef.current = true;

    const observer = new ResizeObserver((entries) => {
      const nextHeight = Math.ceil(entries[0]?.borderBoxSize?.[0]?.blockSize ?? measure.offsetHeight);
      if (nextHeight <= 0) return;
      if (!initializedRef.current) {
        initializedRef.current = true;
        prevHeight = nextHeight;
        return;
      }
      const currentVisualHeight = Math.ceil(outer.offsetHeight || prevHeight);
      prevHeight = nextHeight;
      if (Math.abs(nextHeight - currentVisualHeight) < 2) return;

      animationRef.current?.stop();
      outer.style.height = `${currentVisualHeight}px`;
      outer.style.overflow = "clip";
      animationRef.current = animate(currentVisualHeight, nextHeight, {
        ...MOTION_SPRING_TRAY,
        onUpdate: (latest) => { outer.style.height = `${latest}px`; },
        onComplete: () => {
          outer.style.height = "";
          outer.style.overflow = "";
          animationRef.current = null;
        },
      });
    });

    observer.observe(measure);
    return () => {
      observer.disconnect();
      animationRef.current?.stop();
      animationRef.current = null;
      if (outer) { outer.style.height = ""; outer.style.overflow = ""; }
    };
  }, [open, reduced]);

  return (
    <div ref={outerRef} className={dialogStyles.bodyTrack}>
      <div ref={measureRef} className={dialogStyles.bodyMeasure}>{children}</div>
    </div>
  );
}

/** Shared declarative dialog. Defaults to Vaul bottom sheet on <768px for non-admin overlays. */
export function AppDialog({
  size, width, headerMeta, mobile, neutral = false, spacing, archetype, accent, footerNote, footerNoteTone = "muted", errorShakeKey,
  className, classNames = {}, rootClassName,
  style = {}, styles = {}, mask, focusable = {}, open, forceRender, ...props
}: AppDialogProps) {
  const rawWidth = size === "custom" ? width : widths[size];
  const modalWidth = typeof rawWidth === "string"
    ? rawWidth.trim()
    : Number.isFinite(rawWidth) && rawWidth > 0 ? `min(${rawWidth}px, calc(100vw - 24px))` : "";
  if (!modalWidth) {
    throw new Error("AppDialog width must be a positive finite number or non-empty CSS length");
  }

  const reducedMotion = Boolean(useReducedMotion());
  const mounted = useSyncExternalStore(subscribe, clientReady, serverReady);
  const configContext = useContext((ConfigProvider as unknown as { ConfigContext?: React.Context<{ modal?: { className?: string } }> })?.ConfigContext ?? FallbackConfigContext);
  const isAdminOverlay =
    hasClassToken(className, "admin-overlay")
    || hasClassToken(rootClassName, "admin-overlay")
    || hasClassToken(configContext?.modal?.className, "admin-overlay");
  const resolvedMobile: AppDialogMobile = mobile ?? (isAdminOverlay ? "dialog" : "sheet");

  const [, bumpViewport] = useState(0);
  useEffect(() => {
    if (resolvedMobile !== "sheet" || isAdminOverlay || typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    const mql = window.matchMedia(MOBILE_SHEET_QUERY);
    const onChange = () => bumpViewport((n) => n + 1);
    mql.addEventListener?.("change", onChange);
    return () => mql.removeEventListener?.("change", onChange);
  }, [resolvedMobile, isAdminOverlay]);

  const isMobileSheetViewport = mounted && readMobileSheet();
  const isOpen = Boolean(mounted && open);

  const [prevIsOpen, setPrevIsOpen] = useState(false);
  const [origin, setOrigin] = useState<OriginPoint | undefined>(undefined);
  if (isOpen !== prevIsOpen) {
    setPrevIsOpen(isOpen);
    if (isOpen) setOrigin(props.mousePosition ?? readFreshTriggerOrigin());
  }

  const [instanceId] = useState(() => Symbol("app-dialog"));
  const [, bumpStack] = useState(0);

  useEffect(() => {
    if (!isOpen) return;
    const id = instanceId;
    const rerender = () => bumpStack((n) => n + 1);
    stackSubscribers.add(rerender);
    if (!openDialogStack.includes(id)) {
      openDialogStack.push(id);
      notifyStackSubscribers();
    }
    return () => {
      stackSubscribers.delete(rerender);
      const idx = openDialogStack.indexOf(id);
      if (idx !== -1) {
        openDialogStack.splice(idx, 1);
        notifyStackSubscribers();
      }
    };
  }, [instanceId, isOpen]);

  const stackIndex = isOpen ? openDialogStack.indexOf(instanceId) : -1;
  const isStackedUnder = stackIndex >= 0 && stackIndex < openDialogStack.length - 1;
  const resolvedZIndex = props.zIndex ?? (stackIndex > 0 ? 1000 + stackIndex * 4 : undefined);

  const { token } = theme.useToken();
  const compact = !isAdminOverlay && spacing !== "relaxed";
  const isDarkModal = !isAdminOverlay && /^#?[cdef]/i.test(String(token.colorText ?? "").trim());
  const dialogTheme = useMemo<ThemeConfig>(() => ({
    token: {
      ...PRISM_ANTD_MOTION_TOKENS,
      ...(neutral ? {
        colorPrimary: token.colorText,
        colorInfo: token.colorText,
        colorPrimaryHover: token.colorTextSecondary,
        colorPrimaryActive: token.colorText,
      } : {}),
    },
    ...(isDarkModal && !neutral ? {
      components: {
        Button: {
          colorPrimary: submateSignalTokens.dark.signal,
          colorPrimaryHover: submateSignalTokens.dark.hover,
          colorPrimaryActive: submateSignalTokens.dark.active,
          primaryColor: submateSignalTokens.dark.ink,
          primaryShadow: "none",
        },
      },
    } : {}),
  }), [isDarkModal, neutral, token.colorText, token.colorTextSecondary]);

  const palette = neutral ? {
    "--color-ink": token.colorText,
    "--color-ink-muted": token.colorTextSecondary,
    "--color-bg-alt": token.colorFillAlter,
    "--color-border": token.colorBorder,
    "--color-primary": token.colorText,
    "--primary": token.colorText,
    "--service-image-bg": token.colorFillAlter,
    "--service-image-border": token.colorBorder,
    "--service-image-color": token.colorTextSecondary,
  } as CSSProperties : {};

  const bodyNode = props.loading
    ? <Skeleton active title={false} paragraph={{ rows: 4 }} />
    : <DialogBodySizer open={isOpen} reduced={reducedMotion}>{props.children}</DialogBodySizer>;

  if (mounted && resolvedMobile === "sheet" && !isAdminOverlay && isMobileSheetViewport) {
    const closableObj = typeof props.closable === "object" && props.closable !== null ? props.closable : null;
    const showCloseBtn = props.closable !== false;
    const closeDisabled = Boolean(props.confirmLoading) || Boolean(closableObj?.disabled);
    const canDismiss = showCloseBtn && !closeDisabled;
    const maskForbidsClose = typeof mask === "object" && mask !== null && mask.closable === false;
    const closeIconNode = closableObj?.closeIcon !== undefined ? closableObj.closeIcon : (props.closeIcon ?? "×");
    const closeAriaLabel = (closableObj as { "aria-label"?: string } | null)?.["aria-label"] || "关闭弹窗";

    const handleSheetCancel = (event?: MouseEvent<HTMLElement>) => {
      if (props.confirmLoading) return;
      props.onCancel?.((event ?? {}) as MouseEvent<HTMLButtonElement>);
      closableObj?.onClose?.();
    };
    const handleSheetOk = (event: MouseEvent<HTMLElement>) => {
      props.onOk?.(event as MouseEvent<HTMLButtonElement>);
      closableObj?.onClose?.();
    };

    const cancelButtonNode = (
      <Button disabled={Boolean(props.confirmLoading)} onClick={handleSheetCancel} {...props.cancelButtonProps}>
        {props.cancelText ?? "取消"}
      </Button>
    );
    const okButtonNode = (
      <Button {...resolveOkButtonProps(props.okType)} loading={props.confirmLoading} onClick={handleSheetOk} {...props.okButtonProps}>
        {props.okText ?? "确定"}
      </Button>
    );
    const CancelBtn = () => cancelButtonNode;
    const OkBtn = () => okButtonNode;
    const defaultFooterNode = footerNote !== undefined ? (
      <div className={dialogStyles.symmetricFooter}>
        <div className={dialogStyles.footerNote} data-tone={footerNoteTone}>{footerNote}</div>
        <div className={dialogStyles.footerActions}>{cancelButtonNode}{okButtonNode}</div>
      </div>
    ) : (
      <div className={dialogStyles.vaulDefaultActions}>{cancelButtonNode}{okButtonNode}</div>
    );
    const renderedFooter = props.footer === null || props.loading
      ? null
      : props.footer === undefined
        ? defaultFooterNode
        : typeof props.footer === "function"
          ? props.footer(defaultFooterNode, { OkBtn, CancelBtn })
          : props.footer;

    return (
      <ConfigProvider theme={dialogTheme}>
        {!isOpen && forceRender && !props.destroyOnHidden ? (
          <div style={{ display: "none" }} aria-hidden="true">{props.children}</div>
        ) : null}
        <VaulDrawer.Root
          open={isOpen}
          modal={mask !== false}
          shouldScaleBackground={false}
          closeThreshold={0.35}
          dismissible={canDismiss}
          onOpenChange={(next) => {
            props.afterOpenChange?.(next);
            if (!next) {
              if (canDismiss) handleSheetCancel();
              closableObj?.afterClose?.();
              props.afterClose?.();
            }
          }}
        >
          <VaulDrawer.Portal>
            {mask !== false ? (
              <VaulDrawer.Overlay
                className={dialogStyles.vaulOverlay}
                style={resolvedZIndex !== undefined ? { zIndex: resolvedZIndex } : undefined}
              />
            ) : null}
            <VaulDrawer.Content
              data-vaul-adaptive-sheet="true"
              data-dialog-state={isOpen ? "open" : "closed"}
              data-dialog-spacing={compact ? "compact" : "relaxed"}
              data-dialog-archetype={archetype}
              data-domain-accent={accent}
              data-dialog-stacked={isStackedUnder ? "under" : undefined}
              aria-describedby={undefined}
              style={{ ...palette, ...(resolvedZIndex !== undefined ? { zIndex: resolvedZIndex + 1 } : {}) }}
              className={[dialogStyles.vaulSheet, rootClassName, className].filter(Boolean).join(" ")}
              onEscapeKeyDown={props.keyboard === false || !canDismiss ? (e) => e.preventDefault() : undefined}
              onPointerDownOutside={(event) => {
                const target = event.target as HTMLElement | null;
                if (maskForbidsClose || !canDismiss || target?.closest?.(ANTD_PORTAL_SELECTOR)) {
                  event.preventDefault();
                }
              }}
            >
              <div className={dialogStyles.vaulHandleBar} aria-hidden="true">
                <span className={dialogStyles.vaulHandlePill} />
              </div>
              <div className={dialogStyles.vaulHeader}>
                <VaulDrawer.Title className={dialogStyles.vaulTitle}>{props.title}</VaulDrawer.Title>
                <div className={dialogStyles.vaulHeaderRight}>
                  {headerMeta ? <div className={dialogStyles.headerMetaSlot}>{headerMeta}</div> : null}
                  {showCloseBtn ? (
                    <button
                      type="button"
                      disabled={closeDisabled}
                      className={dialogStyles.vaulCloseBtn}
                      aria-label={closeAriaLabel}
                      onClick={(e) => { if (canDismiss) handleSheetCancel(e); }}
                    >
                      {closeIconNode}
                    </button>
                  ) : null}
                </div>
              </div>
              <div className={[dialogStyles.vaulBody, compact && dialogStyles.vaulBodyCompact].filter(Boolean).join(" ")}>
                {bodyNode}
              </div>
              {renderedFooter !== null && renderedFooter !== undefined ? (
                <div className={[dialogStyles.vaulFooter, compact && dialogStyles.vaulFooterCompact].filter(Boolean).join(" ")}>
                  {renderedFooter}
                </div>
              ) : null}
            </VaulDrawer.Content>
          </VaulDrawer.Portal>
        </VaulDrawer.Root>
      </ConfigProvider>
    );
  }

  const resolvedDesktopFooter =
    props.footer === undefined && footerNote !== undefined
      ? (_origin: ReactNode, { OkBtn, CancelBtn }: { OkBtn: React.FC; CancelBtn: React.FC }) => (
          <div className={dialogStyles.symmetricFooter}>
            <div className={dialogStyles.footerNote} data-tone={footerNoteTone}>{footerNote}</div>
            <div className={dialogStyles.footerActions}><CancelBtn /><OkBtn /></div>
          </div>
        )
      : props.footer;

  const resolvedDesktopTitle =
    headerMeta !== undefined && headerMeta !== null ? (
      <div className={dialogStyles.headerBar}>
        <div className={dialogStyles.headerTitleSlot}>{props.title}</div>
        <div className={dialogStyles.headerMetaSlot}>{headerMeta}</div>
      </div>
    ) : props.title;

  return (
    <ConfigProvider theme={dialogTheme}>
      <Modal
        {...props}
        title={resolvedDesktopTitle}
        footer={resolvedDesktopFooter}
        {...({
          "data-dialog-state": isOpen ? "open" : "closed",
          "data-dialog-spacing": compact ? "compact" : "relaxed",
          ...(archetype ? { "data-dialog-archetype": archetype } : {}),
          ...(accent ? { "data-domain-accent": accent } : {}),
          ...(isStackedUnder ? { "data-dialog-stacked": "under" } : {}),
        } as Record<string, string>)}
        zIndex={resolvedZIndex}
        mousePosition={props.mousePosition ?? origin}
        transitionName={props.transitionName ?? (reducedMotion ? "" : resolveArchetypeTransition(archetype))}
        maskTransitionName={props.maskTransitionName ?? (reducedMotion ? "" : "prism-dialog-mask")}
        centered
        className={[dialogStyles.dialog, errorShakeKey ? dialogStyles.errorShake : "", className].filter(Boolean).join(" ")}
        rootClassName={[dialogStyles.root, resolvedMobile !== "dialog" && dialogStyles[resolvedMobile], rootClassName].filter(Boolean).join(" ")}
        classNames={(info) => {
          const resolved = (typeof classNames === "function" ? classNames(info) : classNames) ?? {};
          if (!isAdminOverlay) {
            return {
              ...resolved,
              wrapper: [dialogStyles.wrapper, resolved.wrapper].filter(Boolean).join(" "),
              container: [dialogStyles.container, resolved.container].filter(Boolean).join(" "),
            };
          }
          return {
            ...resolved,
            wrapper: [dialogStyles.wrapper, "admin-modal-wrapper", resolved.wrapper].filter(Boolean).join(" "),
            container: [dialogStyles.container, "admin-modal-container", resolved.container].filter(Boolean).join(" "),
            header: ["admin-modal-header", resolved.header].filter(Boolean).join(" "),
            title: ["admin-modal-title", resolved.title].filter(Boolean).join(" "),
            body: ["admin-modal-body", resolved.body].filter(Boolean).join(" "),
            footer: ["admin-modal-footer", resolved.footer].filter(Boolean).join(" "),
            close: ["admin-modal-close", resolved.close].filter(Boolean).join(" "),
          };
        }}
        width={modalWidth}
        style={{ ...style, maxWidth: "calc(100vw - 24px)" }}
        styles={(info) => {
          const resolved = (typeof styles === "function" ? styles(info) : styles) ?? {};
          return {
            ...resolved,
            container: {
              ...(isAdminOverlay ? { padding: "var(--admin-modal-content-padding, 0px)" } : { padding: 0 }),
              ...resolved.container,
              ...palette,
              display: "flex",
              flexDirection: "column",
              minHeight: 0,
              maxHeight: "calc(100dvh - 24px - env(safe-area-inset-top) - env(safe-area-inset-bottom))",
            },
            header: {
              ...(isAdminOverlay ? { padding: "var(--admin-modal-header-padding, 10px 42px 9px 16px)", margin: 0 } : { padding: compact ? "8px 34px 7px 10px" : "12px 42px 10px 16px", margin: 0 }),
              ...resolved.header,
              flex: "0 0 auto",
            },
            body: {
              ...(isAdminOverlay
                ? { padding: "var(--admin-modal-body-padding, 12px 16px)", maxHeight: "var(--admin-modal-body-max-height, calc(100dvh - 136px))" }
                : { padding: compact ? "8px 10px 9px" : "12px 16px 14px", ...resolved.body }),
              minHeight: 0,
              flex: "1 1 auto",
              overflowY: "auto",
              overflowX: "hidden",
              overscrollBehavior: "contain",
            },
            footer: {
              ...(isAdminOverlay ? { padding: "var(--admin-modal-footer-padding, 8px 16px 10px)", margin: 0 } : { padding: compact ? "7px 10px 8px" : "10px 16px 12px", margin: 0 }),
              ...resolved.footer,
              flex: "0 0 auto",
            },
          };
        }}
        mask={mask === false ? false : { closable: false, ...(mask === true ? { enabled: true } : mask) }}
        focusable={{ focusTriggerAfterClose: true, ...focusable }}
        open={isOpen}
        forceRender={mounted && forceRender}
      >
        {bodyNode}
      </Modal>
    </ConfigProvider>
  );
}

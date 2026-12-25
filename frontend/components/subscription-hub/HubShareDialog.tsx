"use client";

import { useState } from "react";
import { Button, Input } from "antd";
import { AppDialog } from "@/components/ui/app-dialog";
import { SelectableTagGroup } from "@/components/ui/selectable-tag-group";
import { MotionOriginPopover } from "@/components/motion";
import { useLocale } from "@/lib/i18n/I18nProvider";
import { personalShareBlockedReason, personalSubscriptionShare, type HubEntry, type HubShareSelection } from "@/lib/subscription-hub";
import styles from "./hub.module.css";

type ShareActions = { copy: (text: string) => Promise<void>; share: (text: string) => Promise<void> };
type ShareFieldKey = keyof HubShareSelection;

export function HubShareDialog({ entry, onClose, previewActions }: { entry: HubEntry; onClose: () => void; previewActions?: ShareActions }) {
  const isEn = useLocale() === "en";
  const [selection, setSelection] = useState<HubShareSelection>({ title: true, plan: false, amount: false });
  const [notice, setNotice] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const blocked = personalShareBlockedReason(entry, selection);
  const text = personalSubscriptionShare(entry, selection);

  const selectedFields: ShareFieldKey[] = (["title", "plan", "amount"] as const).filter((field) => selection[field]);

  function handleSelectionChange(next: ShareFieldKey[]) {
    setSelection({
      title: next.includes("title"),
      plan: next.includes("plan"),
      amount: next.includes("amount"),
    });
    setNotice(null);
  }

  async function copy() {
    if (!text || busy) return;
    setBusy(true); setNotice(null);
    try {
      if (previewActions && process.env.NODE_ENV === "development") await previewActions.copy(text);
      else {
        if (!navigator.clipboard?.writeText) {
          setNotice({ type: "error", text: isEn ? "Clipboard unavailable. Select and copy manually." : "无法自动复制，请手动选择下方内容" });
          return;
        }
        await navigator.clipboard.writeText(text);
      }
      setNotice({ type: "success", text: isEn ? "Copied to clipboard." : "已复制，可直接粘贴分享" });
    } catch {
      setNotice({ type: "error", text: isEn ? "Clipboard unavailable. Select and copy manually." : "无法自动复制，请手动选择下方内容" });
    } finally { setBusy(false); }
  }

  async function share() {
    if (!text || busy) return;
    setBusy(true); setNotice(null);
    try {
      if (previewActions && process.env.NODE_ENV === "development") {
        await previewActions.share(text);
        return;
      }
      if (!navigator.share) {
        setNotice({ type: "error", text: isEn ? "System share not supported. Click Copy instead." : "当前浏览器不支持系统分享，请点击复制" });
        return;
      }
      await navigator.share({ text });
    } catch (reason) {
      if (!(reason instanceof Error && reason.name === "AbortError")) {
        setNotice({ type: "error", text: isEn ? "Share cancelled. Click Copy instead." : "系统分享未完成，请改用复制内容" });
      }
    } finally { setBusy(false); }
  }

  const noteTone: "muted" | "error" = blocked || notice?.type === "error" ? "error" : "muted";
  const noteText = notice?.text || blocked || (isEn ? "Excludes screenshots and private notes" : "不含截图与私密备注");

  return (
    <AppDialog
      title={isEn ? "Share Subscription" : "分享订阅信息"}
      headerMeta={
        <MotionOriginPopover
          triggerLabel={isEn ? "Privacy notice" : "查看分享隐私提示"}
          placement="bottomRight"
          overlayMaxWidth={240}
          content={isEn ? "Only selected fields are included. Private notes and screenshots are excluded. Review before sharing publicly." : "仅分享你选中的字段，不含私密备注或截图；自动检查无法识别所有隐私，请确认名称和套餐适合公开。"}
        />
      }
      archetype="ticket"
      accent="utility"
      mobile="sheet"
      spacing="compact"
      size="S"
      open
      mask={{ closable: true }}
      onCancel={onClose}
      onOk={() => void copy()}
      okText={isEn ? "Copy" : "复制内容"}
      confirmLoading={busy}
      okButtonProps={{ size: "small", disabled: !text }}
      footer={(_origin, { OkBtn }) => (
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, width: "100%", minWidth: 0 }}>
          <span
            title={noteText}
            style={{
              flex: "1 1 auto",
              minWidth: 0,
              fontSize: 11,
              lineHeight: 1.3,
              color: noteTone === "error" ? "var(--color-danger)" : "var(--color-ink-muted)",
              fontWeight: noteTone === "error" ? 500 : 400,
              whiteSpace: "nowrap",
              overflow: "hidden",
              textOverflow: "ellipsis",
              textAlign: "start",
            }}
          >
            {noteText}
          </span>
          <div style={{ display: "inline-flex", alignItems: "center", gap: 6, flexShrink: 0 }}>
            <Button size="small" disabled={!text || busy} onClick={() => void share()}>
              {isEn ? "Share" : "系统分享"}
            </Button>
            <OkBtn />
          </div>
        </div>
      )}
      destroyOnHidden
    >
      <div className={styles.shareDialog}>
        <SelectableTagGroup<ShareFieldKey>
          mode="multiple"
          size="sm"
          ariaLabel={isEn ? "Select fields to share" : "选择分享内容"}
          value={selectedFields}
          onChange={handleSelectionChange}
          options={[
            { value: "title", label: isEn ? "Name" : "订阅名称" },
            { value: "plan", label: isEn ? "Plan" : "套餐", disabled: !entry.plan.trim() },
            { value: "amount", label: isEn ? "Amount & cycle" : "金额与周期", disabled: entry.amount_cents === null },
          ]}
        />
        <Input.TextArea
          id="personal-subscription-share-preview"
          aria-label={isEn ? "Share preview" : "分享预览"}
          value={text}
          readOnly
          rows={4}
          placeholder={isEn ? "Select fields to share" : "请选择要分享的内容"}
        />
      </div>
    </AppDialog>
  );
}

"use client";

import { useState } from "react";
import { Alert, Button, Checkbox, Input, Tag, Upload } from "antd";
import { FileUp } from "lucide-react";
import { AppDialog } from "@/components/ui/app-dialog";
import { CompactMetricTable } from "@/components/ui/compact-metric-table";
import { SelectableTagGroup } from "@/components/ui/selectable-tag-group";
import { apiFetch, type ApiFetch } from "@/lib/api";
import { useLocale } from "@/lib/i18n/I18nProvider";
import {
  HUB_CADENCES,
  HUB_CATEGORIES,
  HUB_CATEGORIES_EN,
  hubMoney,
  type HubImportFormat,
  type HubImportResult,
} from "@/lib/subscription-hub";
import { HUB_CADENCES_EN } from "./HubEntryStages";
import { hubApiError } from "./hub-editor-helpers";
import styles from "./hub.module.css";

const MAX_IMPORT_BYTES = 480_000;

export function HubImportDialog({
  open,
  onClose,
  onImported,
  transport = apiFetch,
}: {
  open: boolean;
  onClose: () => void;
  onImported: () => Promise<unknown>;
  transport?: ApiFetch;
}) {
  const isEn = useLocale() === "en";
  const [format, setFormat] = useState<HubImportFormat>("wallos_json");
  const [fileName, setFileName] = useState("");
  const [content, setContent] = useState("");
  const [skipDuplicates, setSkipDuplicates] = useState(true);
  const [preview, setPreview] = useState<HubImportResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  function resetAll() {
    setFileName("");
    setContent("");
    setPreview(null);
    setError("");
  }

  async function handleFilePick(file: File) {
    if (file.size > MAX_IMPORT_BYTES) {
      setError(isEn ? "File must be under 480 KB (max 200 items per import)." : "文件大小需在 480 KB 以内（单次最多导入 200 条）");
      return;
    }
    try {
      const text = await file.text();
      setFileName(file.name);
      setContent(text);
      setPreview(null);
      setError("");
      if (/\.csv$/i.test(file.name)) setFormat("csv");
      else if (/\.json$/i.test(file.name)) setFormat("wallos_json");
    } catch {
      setError(isEn ? "Unable to read the selected file." : "文件读取失败，请重试");
    }
  }

  async function runImport(dryRun: boolean, nextSkipDuplicates = skipDuplicates) {
    const trimmed = content.trim();
    if (trimmed.length < 2 || busy) return;
    setBusy(true);
    setError("");
    try {
      const res = await transport("/subscription-hub/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          format,
          content: trimmed,
          dry_run: dryRun,
          skip_duplicates: nextSkipDuplicates,
        }),
      });
      if (!res.ok) throw new Error(await hubApiError(res, isEn ? "en" : "zh-CN"));
      const result = (await res.json()) as HubImportResult;
      if (dryRun) {
        setPreview(result);
        setSkipDuplicates(nextSkipDuplicates);
      } else {
        await onImported();
        resetAll();
        onClose();
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : (isEn ? "Import failed. Check file format." : "导入失败，请核对文件格式"));
    } finally {
      setBusy(false);
    }
  }

  const inPreviewStep = preview !== null;

  return (
    <AppDialog
      title={isEn ? "Batch Import Subscriptions" : "批量导入订阅（Wallos JSON / CSV）"}
      archetype="form"
      accent="deck"
      mobile="sheet"
      size="M"
      open={open}
      onCancel={() => { if (!busy) { resetAll(); onClose(); } }}
      onOk={() => {
        if (inPreviewStep) void runImport(false);
        else void runImport(true);
      }}
      okText={
        inPreviewStep
          ? isEn ? `Import ${preview.created_count} items` : `确认导入 ${preview.created_count} 条`
          : isEn ? "Preview import" : "解析并预览"
      }
      cancelText={isEn ? "Cancel" : "取消"}
      okButtonProps={{
        disabled: inPreviewStep ? preview.created_count === 0 : content.trim().length < 2,
      }}
      confirmLoading={busy}
      closable={!busy}
      cancelButtonProps={{ disabled: busy }}
      mask={{ closable: !busy }}
      footerNote={
        inPreviewStep ? (
          <Button size="small" type="text" disabled={busy} style={{ paddingInline: 0 }} onClick={() => setPreview(null)}>
            {isEn ? "← Back to file" : "← 返回重新选择"}
          </Button>
        ) : (
          isEn ? "Up to 200 items per import · Preview before saving" : "单次上限 200 条 · 预览核对并去重后再写入"
        )
      }
      destroyOnHidden
    >
      <div className={styles.importStack}>
        {error ? <Alert type="error" showIcon title={error} /> : null}

        {!inPreviewStep ? (
          <>
            <div className={styles.editorFormGrid}>
              <span className={styles.editorRowLabel}>{isEn ? "Format" : "导入格式"}</span>
              <div className={styles.editorRowTrack}>
                <SelectableTagGroup
                  mode="single"
                  size="sm"
                  ariaLabel={isEn ? "Select import format" : "选择导入格式"}
                  value={format}
                  onChange={(val) => { setFormat(val as HubImportFormat); setError(""); }}
                  options={[
                    { value: "wallos_json", label: "Wallos JSON" },
                    { value: "csv", label: "CSV" },
                  ]}
                  disabled={busy}
                />
                <Checkbox
                  checked={skipDuplicates}
                  disabled={busy}
                  onChange={(e) => setSkipDuplicates(e.target.checked)}
                >
                  {isEn ? "Skip duplicates" : "自动跳过重复订阅"}
                </Checkbox>
              </div>

              <span className={styles.editorRowLabel}>{isEn ? "Source File" : "选择文件"}</span>
              <div className={styles.editorRowTrack}>
                <Upload
                  accept=".json,.csv,application/json,text/csv,text/plain"
                  showUploadList={false}
                  disabled={busy}
                  beforeUpload={(file) => {
                    void handleFilePick(file);
                    return false;
                  }}
                >
                  <Button size="small" icon={<FileUp size={13} aria-hidden="true" />} disabled={busy}>
                    {fileName ? (isEn ? `Selected: ${fileName}` : `已选：${fileName}`) : isEn ? "Choose JSON / CSV file" : "选择 JSON / CSV 文件"}
                  </Button>
                </Upload>
                {fileName ? (
                  <Button size="small" type="text" disabled={busy} onClick={resetAll}>
                    {isEn ? "Clear" : "清空"}
                  </Button>
                ) : null}
              </div>
            </div>

            <Input.TextArea
              rows={5}
              maxLength={500_000}
              disabled={busy}
              aria-label={isEn ? "Paste Wallos JSON or CSV content" : "粘贴 Wallos JSON 或 CSV 内容"}
              placeholder={
                format === "wallos_json"
                  ? isEn
                    ? 'Paste Wallos / SubHub JSON (e.g. {"subscriptions":[...]}) or choose a file above'
                    : '也可直接粘贴 Wallos / SubHub 导出的 JSON 内容（或上方选择文件）'
                  : isEn
                    ? "Paste CSV with header row (title,plan,category,currency,amount,cadence,expires_on...)"
                    : "也可直接粘贴 CSV 文本（首行为列名：title,plan,category,currency,amount,cadence,expires_on...）"
              }
              value={content}
              onChange={(e) => { setContent(e.target.value); if (error) setError(""); }}
            />
          </>
        ) : (
          <>
            <CompactMetricTable
              columns={3}
              ariaLabel={isEn ? "Import preview summary" : "导入预览汇总"}
              items={[
                { key: "create", label: isEn ? "To Create" : "将新增", value: `${preview.created_count}`, tone: "active" },
                { key: "dup", label: isEn ? "Duplicates" : "重复跳过", value: `${preview.skipped_duplicate_count}`, tone: preview.skipped_duplicate_count > 0 ? "warning" : "muted" },
                { key: "err", label: isEn ? "Errors" : "格式异常", value: `${preview.error_count}`, tone: preview.error_count > 0 ? "danger" : "muted" },
              ]}
            />

            <div className={styles.importDedupRow}>
              <Checkbox
                checked={skipDuplicates}
                disabled={busy}
                onChange={(e) => {
                  void runImport(true, e.target.checked);
                }}
              >
                {isEn ? "Skip duplicate subscriptions (same name/plan/due/cycle)" : "跳过已有重复订阅（按名称、套餐、到期日与周期去重）"}
              </Checkbox>
            </div>

            {preview.items.length > 0 ? (
              <ul className={styles.importPreviewList} aria-label={isEn ? "Parsed rows preview" : "待导入行预览"}>
                {preview.items.slice(0, 80).map((item) => (
                  <li key={`${item.row_index}-${item.title}`} className={styles.importPreviewRow}>
                    <span className={styles.importRowIdx}>#{item.row_index}</span>
                    <span className={styles.importRowTitle}>
                      <strong>{item.title}</strong>
                      {item.plan ? <span className={styles.fieldHint}> · {item.plan}</span> : null}
                    </span>
                    <span className={styles.importRowMeta}>
                      {isEn ? HUB_CATEGORIES_EN[item.category] : HUB_CATEGORIES[item.category]}
                      {item.amount_cents != null
                        ? ` · ${hubMoney(item.amount_cents, item.currency)}/${isEn ? HUB_CADENCES_EN[item.cadence] : HUB_CADENCES[item.cadence]}`
                        : ""}
                      {item.expires_on ? ` · ${item.expires_on}` : ""}
                    </span>
                    <span className={styles.importRowTag}>
                      <Tag color={item.action === "create" ? "success" : "default"} style={{ margin: 0 }}>
                        {item.action === "create" ? (isEn ? "New" : "新增") : isEn ? "Duplicate" : "跳过重复"}
                      </Tag>
                    </span>
                  </li>
                ))}
              </ul>
            ) : null}

            {preview.errors.length > 0 ? (
              <Alert
                type="warning"
                showIcon
                title={isEn ? `${preview.errors.length} row(s) skipped due to invalid format` : `${preview.errors.length} 行格式异常（将自动跳过）`}
                description={
                  <ul className={styles.importErrorList}>
                    {preview.errors.slice(0, 8).map((err) => (
                      <li key={`${err.row_index}-${err.reason}`}>
                        #{err.row_index} {err.title ? `${err.title} · ` : ""}{err.reason}
                      </li>
                    ))}
                  </ul>
                }
              />
            ) : null}
          </>
        )}
      </div>
    </AppDialog>
  );
}

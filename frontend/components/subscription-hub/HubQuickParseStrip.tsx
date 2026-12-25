"use client";

import { Button, Image, Input, Space, Upload } from "antd";
import { ImagePlus } from "lucide-react";
import styles from "./hub.module.css";

export type HubQuickParseStripProps = {
  isEn: boolean;
  quickText: string;
  parsing: boolean;
  parsingImage: boolean;
  busy: boolean;
  parseBadge: string;
  imagePreview: string;
  imageName: string;
  onChangeQuickText: (value: string) => void;
  onParseText: () => void;
  onPickImageForParse: (file: File) => void;
  onClearImage: () => void;
};

export function HubQuickParseStrip({
  isEn,
  quickText,
  parsing,
  parsingImage,
  busy,
  parseBadge,
  imagePreview,
  imageName,
  onChangeQuickText,
  onParseText,
  onPickImageForParse,
  onClearImage,
}: HubQuickParseStripProps) {
  const locked = busy || parsing || parsingImage;

  return (
    <div className={styles.quickParseBar} data-surface-tier="s4-intent-lens">
      <div className={styles.quickParseRow}>
        <Space.Compact size="small" className={styles.quickCompact}>
          <Input
            size="small"
            maxLength={240}
            className={styles.quickInput}
            aria-label={isEn ? "Paste billing text to parse" : "粘贴账单文本快速识别"}
            placeholder={
              isEn
                ? "Paste text or Ctrl+V receipt, e.g., ChatGPT $20/mo 2026-12-15"
                : "粘贴账单文本或 Ctrl+V 扣费截图，如 ChatGPT $20/mo 2026-12-15"
            }
            value={quickText}
            onChange={(e) => onChangeQuickText(e.target.value)}
            onPressEnter={onParseText}
            disabled={locked}
          />
          <Button
            size="small"
            type="primary"
            data-field-w="fit"
            loading={parsing}
            disabled={locked || quickText.trim().length < 2}
            onClick={onParseText}
          >
            {isEn ? "Parse" : "识别"}
          </Button>
        </Space.Compact>
        <Upload
          accept="image/png,image/jpeg,image/webp"
          showUploadList={false}
          disabled={locked}
          beforeUpload={(candidate) => {
            onPickImageForParse(candidate);
            return false;
          }}
        >
          <Button
            size="small"
            data-field-w="fit"
            icon={<ImagePlus size={13} aria-hidden="true" />}
            loading={parsingImage}
            disabled={busy || parsing}
            aria-label={isEn ? "Upload billing screenshot for AI parse" : "上传扣费截图 AI 识别"}
          >
            {parsingImage ? (isEn ? "Reading…" : "识图中…") : isEn ? "Screenshot" : "截图识别"}
          </Button>
        </Upload>
      </div>

      {parseBadge || imagePreview ? (
        <div className={styles.quickParseMeta}>
          {parseBadge ? <span className={styles.parseBadge}>{parseBadge}</span> : null}
          {imagePreview ? (
            <span className={styles.quickShotChip}>
              <Image
                src={imagePreview}
                alt={isEn ? "Parsed receipt preview" : "待保存的扣费截图"}
                width={18}
                height={18}
                preview={false}
                style={{ objectFit: "cover", borderRadius: 3 }}
              />
              <span className={styles.quickShotName} title={imageName}>
                {isEn ? `Kept as receipt: ${imageName}` : `已留作凭证：${imageName}`}
              </span>
              <button
                type="button"
                className={styles.quickShotClear}
                disabled={locked}
                onClick={onClearImage}
                aria-label={isEn ? "Remove screenshot" : "移除截图"}
              >
                ×
              </button>
            </span>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

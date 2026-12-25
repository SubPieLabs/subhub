import type { ApiFetch } from "@/lib/api";
import { hubApiError } from "./hub-editor-helpers";

export async function downloadHubExport(
  transport: ApiFetch,
  format: "json" | "csv",
  locale: "zh-CN" | "en" = "zh-CN",
): Promise<void> {
  const response = await transport(`/subscription-hub/export?format=${format}&include_archived=false`, {
    cache: "no-store",
  });
  if (!response.ok) {
    throw new Error(await hubApiError(response, locale));
  }
  const blob = await response.blob();
  const url = URL.createObjectURL(blob);
  try {
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = format === "csv" ? "subhub-export.csv" : "subhub-export.json";
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
  } finally {
    URL.revokeObjectURL(url);
  }
}

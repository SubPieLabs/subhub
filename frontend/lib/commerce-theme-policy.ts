export const SUBHUB_THEME_STORAGE_KEY = "subhub-oss:theme";

export function resolveCommerceDark(
  requestedTheme?: string | null,
  persistedTheme?: string | null,
  systemDark = false,
): boolean {
  if (requestedTheme === "light" || requestedTheme === "dark") return requestedTheme === "dark";
  if (persistedTheme === "light" || persistedTheme === "dark") return persistedTheme === "dark";
  return systemDark;
}

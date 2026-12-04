export type ThemeMode = "light" | "dark";

export const THEME_STORAGE_KEY = "neuroroute_theme_v1";

export function resolveStoredTheme(rawValue: string | null | undefined): ThemeMode {
  return rawValue === "dark" ? "dark" : "light";
}

export function applyThemeToDocument(theme: ThemeMode): void {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  if (theme === "dark") {
    root.classList.add("dark");
  } else {
    root.classList.remove("dark");
  }
  root.dataset.theme = theme;
  root.style.colorScheme = theme;
}

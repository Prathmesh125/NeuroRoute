import { describe, expect, it } from "vitest";
import {
  THEME_STORAGE_KEY,
  applyThemeToDocument,
  resolveStoredTheme,
} from "@/lib/theme";

describe("ThemeContext helpers", () => {
  it("uses the expected localStorage key", () => {
    expect(THEME_STORAGE_KEY).toBe("neuroroute_theme_v1");
  });

  it("defaults to light mode unless 'dark' is explicitly stored", () => {
    expect(resolveStoredTheme(null)).toBe("light");
    expect(resolveStoredTheme(undefined)).toBe("light");
    expect(resolveStoredTheme("")).toBe("light");
    expect(resolveStoredTheme("invalid")).toBe("light");
    expect(resolveStoredTheme("light")).toBe("light");
    expect(resolveStoredTheme("dark")).toBe("dark");
  });

  it("applies dark and light classes, dataset.theme, and colorScheme on documentElement", () => {
    const classSet = new Set<string>(["dark"]);
    const mockRoot = {
      classList: {
        add: (cls: string) => classSet.add(cls),
        remove: (cls: string) => classSet.delete(cls),
      },
      dataset: {} as Record<string, string>,
      style: { colorScheme: "" },
    };

    const prevDocument = (globalThis as { document?: unknown }).document;
    (globalThis as { document?: unknown }).document = { documentElement: mockRoot };

    try {
      applyThemeToDocument("light");
      expect(classSet.has("dark")).toBe(false);
      expect(mockRoot.dataset.theme).toBe("light");
      expect(mockRoot.style.colorScheme).toBe("light");

      applyThemeToDocument("dark");
      expect(classSet.has("dark")).toBe(true);
      expect(mockRoot.dataset.theme).toBe("dark");
      expect(mockRoot.style.colorScheme).toBe("dark");
    } finally {
      if (prevDocument === undefined) {
        delete (globalThis as { document?: unknown }).document;
      } else {
        (globalThis as { document?: unknown }).document = prevDocument;
      }
    }
  });
});

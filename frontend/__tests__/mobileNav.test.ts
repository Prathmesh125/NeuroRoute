import { describe, it, expect } from "vitest";
import { MOBILE_PRIMARY_TABS, resolveMobileNavTab } from "../lib/mobileNav";

describe("mobileNav route resolution", () => {
  it("defines 4 primary tabs for the floating bottom bar", () => {
    expect(MOBILE_PRIMARY_TABS.map((t) => t.id)).toEqual([
      "playground",
      "dashboard",
      "graphs",
      "analytics",
    ]);
  });

  it("maps root and primary routes to their exact tab", () => {
    expect(resolveMobileNavTab("/")).toBe("playground");
    expect(resolveMobileNavTab("/playground")).toBe("playground");
    expect(resolveMobileNavTab("/dashboard")).toBe("dashboard");
    expect(resolveMobileNavTab("/graphs")).toBe("graphs");
    expect(resolveMobileNavTab("/analytics")).toBe("analytics");
  });

  it("maps secondary drawer routes to more", () => {
    expect(resolveMobileNavTab("/models-tools")).toBe("more");
    expect(resolveMobileNavTab("/benchmarks")).toBe("more");
    expect(resolveMobileNavTab("/prompts")).toBe("more");
    expect(resolveMobileNavTab("/history")).toBe("more");
    expect(resolveMobileNavTab("/settings")).toBe("more");
    expect(resolveMobileNavTab("/routing-guide")).toBe("more");
  });
});

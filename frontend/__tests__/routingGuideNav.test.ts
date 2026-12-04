import { describe, expect, it } from "vitest";
import {
  DEFAULT_RETURN_ROUTE,
  ROUTING_GUIDE_PATH,
  ROUTING_RETURN_KEY,
  consumeReturnRoute,
  getReturnRouteLabel,
  isRoutingGuidePath,
  normalizeReturnRoute,
  peekReturnRoute,
  saveReturnRoute,
} from "@/lib/routingGuideNav";

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear: () => store.clear(),
    getItem: (key: string) => store.get(key) ?? null,
    key: (index: number) => Array.from(store.keys())[index] ?? null,
    removeItem: (key: string) => {
      store.delete(key);
    },
    setItem: (key: string, value: string) => {
      store.set(key, value);
    },
  };
}

describe("routingGuideNav helpers", () => {
  it("detects /routing-guide routes accurately", () => {
    expect(isRoutingGuidePath(ROUTING_GUIDE_PATH)).toBe(true);
    expect(isRoutingGuidePath("/routing-guide/details")).toBe(true);
    expect(isRoutingGuidePath("/playground")).toBe(false);
    expect(isRoutingGuidePath("/benchmarks")).toBe(false);
    expect(isRoutingGuidePath(null)).toBe(false);
  });

  it("normalizes invalid, external, and self-loop routes safely", () => {
    expect(normalizeReturnRoute(null)).toBe(DEFAULT_RETURN_ROUTE);
    expect(normalizeReturnRoute("")).toBe(DEFAULT_RETURN_ROUTE);
    expect(normalizeReturnRoute("https://evil.example")).toBe(DEFAULT_RETURN_ROUTE);
    expect(normalizeReturnRoute("//evil.example")).toBe(DEFAULT_RETURN_ROUTE);
    expect(normalizeReturnRoute("/routing-guide")).toBe(DEFAULT_RETURN_ROUTE);
    expect(normalizeReturnRoute("/graphs?id=exec-123")).toBe("/graphs?id=exec-123");
  });

  it("saves, peeks, and consumes return routes without storing /routing-guide itself", () => {
    const storage = createMemoryStorage();

    saveReturnRoute("/benchmarks?tab=results", storage);
    expect(storage.getItem(ROUTING_RETURN_KEY)).toBe("/benchmarks?tab=results");
    expect(peekReturnRoute(storage)).toBe("/benchmarks?tab=results");

    // Attempting to save /routing-guide does not overwrite the stored origin route
    saveReturnRoute("/routing-guide", storage);
    expect(peekReturnRoute(storage)).toBe("/benchmarks?tab=results");

    expect(consumeReturnRoute(storage)).toBe("/benchmarks?tab=results");
    expect(storage.getItem(ROUTING_RETURN_KEY)).toBeNull();
    expect(consumeReturnRoute(storage)).toBe(DEFAULT_RETURN_ROUTE);
  });

  it("formats human-readable back labels from return routes", () => {
    expect(getReturnRouteLabel("/benchmarks")).toBe("Back to Benchmarks");
    expect(getReturnRouteLabel("/graphs?id=42")).toBe("Back to Execution Graphs");
    expect(getReturnRouteLabel("/history")).toBe("Back to Execution History");
    expect(getReturnRouteLabel("/unknown")).toBe("Back to Playground");
  });
});

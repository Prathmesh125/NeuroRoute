import { describe, expect, it } from "vitest";
import { cn, formatCost, formatMs } from "@/lib/utils";

describe("lib/utils formatting helpers", () => {
  it("merges Tailwind classes while resolving conflicts", () => {
    expect(cn("px-2 py-1", "px-4")).toBe("py-1 px-4");
  });

  it("formats sub-second and multi-second latencies cleanly", () => {
    expect(formatMs(142.4)).toBe("142ms");
    expect(formatMs(1000)).toBe("1.00s");
    expect(formatMs(2345)).toBe("2.35s");
  });

  it("formats USD inference costs across magnitude bands", () => {
    expect(formatCost(0)).toBe("$0.00");
    expect(formatCost(0.00001)).toBe("<$0.0001");
    expect(formatCost(0.00124)).toBe("$0.0012");
    expect(formatCost(0.1256)).toBe("$0.126");
  });
});

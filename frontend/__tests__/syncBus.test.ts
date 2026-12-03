import { describe, expect, it, vi } from "vitest";
import { emitSyncEvent, subscribeSync } from "@/lib/syncBus";

describe("syncBus cross-component synchronization", () => {
  it("dispatches emitted events to active subscribers and cleans up on unsubscribe", () => {
    const received: string[] = [];
    const unsub = subscribeSync((topic) => {
      received.push(topic);
    });

    emitSyncEvent("execution:completed", { execution_id: "exec-1" });
    emitSyncEvent("settings:updated");
    expect(received).toEqual(["execution:completed", "settings:updated"]);

    unsub();
    emitSyncEvent("cache:cleared");
    expect(received).toEqual(["execution:completed", "settings:updated"]);
  });

  it("isolates listener exceptions so other subscribers still sync", () => {
    const healthyListener = vi.fn();
    const unsubBad = subscribeSync(() => {
      throw new Error("boom");
    });
    const unsubGood = subscribeSync(healthyListener);

    emitSyncEvent("kb:updated");
    expect(healthyListener).toHaveBeenCalledWith("kb:updated", undefined);

    unsubBad();
    unsubGood();
  });
});

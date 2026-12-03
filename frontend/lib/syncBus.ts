import { useEffect, useRef } from "react";

export type SyncTopic =
  | "execution:completed"
  | "execution:feedback"
  | "benchmark:completed"
  | "settings:updated"
  | "kb:updated"
  | "cache:cleared"
  | "breaker:reset";

type SyncListener = (topic: SyncTopic, payload?: Record<string, unknown>) => void;

const listeners = new Set<SyncListener>();
let channel: BroadcastChannel | null = null;
let channelInitialized = false;

function getBroadcastChannel(): BroadcastChannel | null {
  if (typeof window === "undefined" || typeof BroadcastChannel === "undefined") {
    return null;
  }
  if (!channelInitialized) {
    channelInitialized = true;
    try {
      channel = new BroadcastChannel("neuroroute_sync_v1");
      channel.onmessage = (event: MessageEvent<{ topic?: SyncTopic; payload?: Record<string, unknown> }>) => {
        const topic = event.data?.topic;
        if (!topic) return;
        listeners.forEach((fn) => {
          try {
            fn(topic, event.data?.payload);
          } catch {
            // Isolate listener errors
          }
        });
      };
    } catch {
      channel = null;
    }
  }
  return channel;
}

export function emitSyncEvent(topic: SyncTopic, payload?: Record<string, unknown>): void {
  listeners.forEach((fn) => {
    try {
      fn(topic, payload);
    } catch {
      // Isolate listener errors
    }
  });
  const bc = getBroadcastChannel();
  if (bc) {
    try {
      bc.postMessage({ topic, payload, timestamp: Date.now() });
    } catch {
      // Ignore closed channel
    }
  }
}

export function subscribeSync(listener: SyncListener): () => void {
  getBroadcastChannel();
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useSyncSubscription(
  topics: SyncTopic[],
  onSync: (topic?: SyncTopic) => void,
  refreshOnFocus = true
): void {
  const onSyncRef = useRef(onSync);
  const topicsKey = topics.join("|");

  useEffect(() => {
    onSyncRef.current = onSync;
  }, [onSync]);

  useEffect(() => {
    const topicSet = new Set(topicsKey ? (topicsKey.split("|") as SyncTopic[]) : []);
    const unsubscribe = subscribeSync((topic) => {
      if (topicSet.size === 0 || topicSet.has(topic)) {
        onSyncRef.current(topic);
      }
    });

    if (!refreshOnFocus || typeof window === "undefined") {
      return unsubscribe;
    }

    const handleFocus = () => onSyncRef.current();
    const handleVisibility = () => {
      if (typeof document !== "undefined" && document.visibilityState === "visible") {
        onSyncRef.current();
      }
    };

    window.addEventListener("focus", handleFocus);
    document.addEventListener("visibilitychange", handleVisibility);
    return () => {
      unsubscribe();
      window.removeEventListener("focus", handleFocus);
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, [topicsKey, refreshOnFocus]);
}

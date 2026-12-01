"use client";

import { useEffect, useRef, useState } from "react";
import { API_BASE_URL } from "@/lib/api";

export interface StreamEvent {
  execution_id: string;
  event_type: string;
  payload: any;
  timestamp: string;
}

export function useExecutionStream(executionId: string | null) {
  const [events, setEvents] = useState<StreamEvent[]>([]);
  const [status, setStatus] = useState<"idle" | "streaming" | "completed" | "error">("idle");
  const [activeNode, setActiveNode] = useState<string | null>(null);
  const [latestPayload, setLatestPayload] = useState<any>(null);
  const eventSourceRef = useRef<EventSource | null>(null);

  useEffect(() => {
    if (!executionId) {
      setEvents([]);
      setStatus("idle");
      setActiveNode(null);
      setLatestPayload(null);
      return;
    }

    setStatus("streaming");
    const url = `${API_BASE_URL}/api/v1/executions/${executionId}/stream`;
    const es = new EventSource(url);
    eventSourceRef.current = es;

    const eventNames = [
      "EXECUTION_STARTED",
      "NODE_STARTED",
      "COMPLEXITY_ESTIMATED",
      "ROUTE_DECIDED",
      "TOOL_STARTED",
      "TOOL_COMPLETED",
      "MODEL_STARTED",
      "MODEL_COMPLETED",
      "CONFIDENCE_EVALUATED",
      "VERIFICATION_EVALUATED",
      "ESCALATION_TRIGGERED",
      "EXECUTION_COMPLETED",
      "EXECUTION_FAILED",
      "TERMINATED_BUDGET_EXHAUSTED",
    ];

    eventNames.forEach((name) => {
      es.addEventListener(name, (e: MessageEvent) => {
        try {
          const parsed = JSON.parse(e.data);
          setEvents((prev) => [...prev, parsed]);
          setLatestPayload(parsed.payload);

          if (parsed.event_type === "NODE_STARTED" && parsed.payload?.node) {
            setActiveNode(parsed.payload.node);
          } else if (parsed.event_type === "TOOL_STARTED" && parsed.payload?.tool_id) {
            setActiveNode(parsed.payload.tool_id);
          } else if (parsed.event_type === "MODEL_STARTED") {
            setActiveNode("model");
          }

          if (
            name === "EXECUTION_COMPLETED" ||
            name === "EXECUTION_FAILED" ||
            name === "TERMINATED_BUDGET_EXHAUSTED"
          ) {
            setStatus("completed");
            es.close();
          }
        } catch (err) {
          console.error("Error parsing SSE event:", err);
        }
      });
    });

    es.onerror = () => {
      // EventSource can fire error on graceful stream close
      if (status === "streaming") {
        setStatus("completed");
      }
      es.close();
    };

    return () => {
      es.close();
    };
  }, [executionId]);

  return {
    events,
    status,
    activeNode,
    latestPayload,
    isStreaming: status === "streaming",
    isCompleted: status === "completed",
  };
}

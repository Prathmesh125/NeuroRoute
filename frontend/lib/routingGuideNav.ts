export const ROUTING_GUIDE_PATH = "/routing-guide";
export const DEFAULT_RETURN_ROUTE = "/playground";
export const ROUTING_RETURN_KEY = "neuroroute_routing_return_route_v1";

const ROUTE_LABELS: Record<string, string> = {
  "/": "Playground",
  "/playground": "Playground",
  "/dashboard": "Dashboard",
  "/graphs": "Execution Graphs",
  "/analytics": "Analytics",
  "/models-tools": "Models & Tools",
  "/benchmarks": "Benchmarks",
  "/prompts": "Prompt Library",
  "/history": "Execution History",
  "/settings": "Settings",
};

/**
 * Determine whether the active route is the routing methodology guide.
 */
export function isRoutingGuidePath(pathname: string | null | undefined): boolean {
  if (!pathname) return false;
  return pathname === ROUTING_GUIDE_PATH || pathname.startsWith(`${ROUTING_GUIDE_PATH}/`);
}

/**
 * Sanitize candidate return routes so toggle navigation stays local and avoids self-loops.
 */
export function normalizeReturnRoute(route: string | null | undefined): string {
  if (!route) return DEFAULT_RETURN_ROUTE;
  const trimmed = route.trim();
  if (!trimmed.startsWith("/") || trimmed.startsWith("//")) {
    return DEFAULT_RETURN_ROUTE;
  }
  const pathOnly = trimmed.split("?")[0]?.split("#")[0] || "/";
  if (isRoutingGuidePath(pathOnly)) {
    return DEFAULT_RETURN_ROUTE;
  }
  return trimmed;
}

/**
 * Persist the last non-guide route so toggling "How Routing Works" can return cleanly.
 */
export function saveReturnRoute(route: string | null | undefined, storage?: Storage): void {
  if (!route) return;
  const pathOnly = route.split("?")[0]?.split("#")[0] || "";
  if (isRoutingGuidePath(pathOnly)) return;

  const normalized = normalizeReturnRoute(route);
  const store = storage ?? (typeof window !== "undefined" ? window.sessionStorage : undefined);
  if (!store) return;

  try {
    store.setItem(ROUTING_RETURN_KEY, normalized);
  } catch {
    // Ignore storage quota / private-browsing errors
  }
}

/**
 * Read the saved return route without clearing it.
 */
export function peekReturnRoute(storage?: Storage): string {
  const store = storage ?? (typeof window !== "undefined" ? window.sessionStorage : undefined);
  if (!store) return DEFAULT_RETURN_ROUTE;

  try {
    return normalizeReturnRoute(store.getItem(ROUTING_RETURN_KEY));
  } catch {
    return DEFAULT_RETURN_ROUTE;
  }
}

/**
 * Consume and return the saved origin route, falling back to /playground.
 */
export function consumeReturnRoute(storage?: Storage): string {
  const target = peekReturnRoute(storage);
  const store = storage ?? (typeof window !== "undefined" ? window.sessionStorage : undefined);
  if (store) {
    try {
      store.removeItem(ROUTING_RETURN_KEY);
    } catch {
      // Ignore storage errors
    }
  }
  return target;
}

/**
 * Build a readable back-navigation label matching the stored route.
 */
export function getReturnRouteLabel(route: string | null | undefined): string {
  const normalized = normalizeReturnRoute(route);
  const pathOnly = normalized.split("?")[0]?.split("#")[0] || DEFAULT_RETURN_ROUTE;
  const label = ROUTE_LABELS[pathOnly] ?? "Playground";
  return `Back to ${label}`;
}

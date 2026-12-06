export type MobilePrimaryTabId = "playground" | "dashboard" | "graphs" | "analytics" | "more";

export interface MobileNavItem {
  id: Exclude<MobilePrimaryTabId, "more">;
  label: string;
  href: string;
}

export const MOBILE_PRIMARY_TABS: MobileNavItem[] = [
  { id: "playground", label: "Playground", href: "/playground" },
  { id: "dashboard", label: "Dashboard", href: "/dashboard" },
  { id: "graphs", label: "Graphs", href: "/graphs" },
  { id: "analytics", label: "Analytics", href: "/analytics" },
];

/**
 * Resolves which bottom navigation tab should be highlighted for a given pathname.
 * Secondary routes (Models & Tools, Benchmarks, Prompts, History, Settings, Routing Guide)
 * map to "more" so the user sees where they are inside the drawer menu.
 */
export function resolveMobileNavTab(pathname: string | null | undefined): MobilePrimaryTabId {
  if (!pathname || pathname === "/" || pathname.startsWith("/playground")) {
    return "playground";
  }
  if (pathname.startsWith("/dashboard")) {
    return "dashboard";
  }
  if (pathname.startsWith("/graphs")) {
    return "graphs";
  }
  if (pathname.startsWith("/analytics")) {
    return "analytics";
  }
  return "more";
}

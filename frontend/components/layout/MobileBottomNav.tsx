"use client";

import React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  BarChart3,
  LayoutDashboard,
  LayoutGrid,
  Terminal,
  Workflow,
  type LucideIcon,
} from "lucide-react";
import { usePlayground } from "@/context/PlaygroundContext";
import {
  MOBILE_PRIMARY_TABS,
  resolveMobileNavTab,
  type MobilePrimaryTabId,
} from "@/lib/mobileNav";

const TAB_ICONS: Record<Exclude<MobilePrimaryTabId, "more">, LucideIcon> = {
  playground: Terminal,
  dashboard: LayoutDashboard,
  graphs: Workflow,
  analytics: BarChart3,
};

interface MobileBottomNavProps {
  isMoreOpen: boolean;
  onOpenMore: () => void;
}

export function MobileBottomNav({ isMoreOpen, onOpenMore }: MobileBottomNavProps) {
  const pathname = usePathname();
  const { loading: isExecutingInBg } = usePlayground();
  const activeTab = isMoreOpen ? "more" : resolveMobileNavTab(pathname);

  return (
    <nav
      aria-label="Mobile bottom navigation"
      className="lg:hidden fixed bottom-3 inset-x-3 z-40 flex justify-center pointer-events-none pb-[env(safe-area-inset-bottom)]"
    >
      <div className="pointer-events-auto w-full max-w-md rounded-full bg-nr-surface/95 dark:bg-[#16171c]/95 backdrop-blur-xl border border-nr-border dark:border-[#2a2d3a] shadow-[0_10px_30px_rgba(23,22,20,0.12)] dark:shadow-[0_12px_32px_rgba(0,0,0,0.65)] p-1.5 flex items-center justify-between gap-1">
        {MOBILE_PRIMARY_TABS.map((tab) => {
          const Icon = TAB_ICONS[tab.id];
          const isActive = activeTab === tab.id;
          const showRunningDot = tab.id === "playground" && isExecutingInBg && !isActive;

          return (
            <Link
              key={tab.id}
              href={tab.href}
              aria-current={isActive ? "page" : undefined}
              aria-label={tab.label}
              className={`relative flex items-center justify-center gap-1.5 rounded-full transition-all duration-200 whitespace-nowrap ${
                isActive
                  ? "bg-[#ff7a00] text-white px-3.5 py-2 text-xs font-bold shadow-[0_2px_10px_rgba(255,122,0,0.35)]"
                  : "w-10 h-10 text-nr-muted hover:text-nr-ink hover:bg-nr-subtle active:scale-95"
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              {isActive && <span>{tab.label}</span>}
              {showRunningDot && (
                <span
                  aria-hidden="true"
                  className="absolute top-2 right-2 w-2 h-2 rounded-full bg-[#ff7a00] animate-ping"
                />
              )}
            </Link>
          );
        })}

        <button
          type="button"
          onClick={onOpenMore}
          aria-expanded={isMoreOpen}
          aria-label="Open full navigation menu"
          className={`flex items-center justify-center gap-1.5 rounded-full transition-all duration-200 whitespace-nowrap cursor-pointer ${
            activeTab === "more"
              ? "bg-[#ff7a00] text-white px-3.5 py-2 text-xs font-bold shadow-[0_2px_10px_rgba(255,122,0,0.35)]"
              : "w-10 h-10 text-nr-muted hover:text-nr-ink hover:bg-nr-subtle active:scale-95"
          }`}
        >
          <LayoutGrid className="w-4 h-4 shrink-0" />
          {activeTab === "more" && <span>More</span>}
        </button>
      </div>
    </nav>
  );
}

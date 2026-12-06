"use client";

import React, { useEffect } from "react";
import Image from "next/image";
import { Info, Menu, Moon, Sun } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useTheme } from "@/context/ThemeContext";
import { BackendStatusPill } from "@/components/layout/BackendStatusPill";
import {
  ROUTING_GUIDE_PATH,
  consumeReturnRoute,
  isRoutingGuidePath,
  saveReturnRoute,
} from "@/lib/routingGuideNav";

export function Header({ onMenuClick }: { onMenuClick?: () => void }) {
  const { isDark, mounted, toggleTheme } = useTheme();
  const pathname = usePathname();
  const router = useRouter();
  const isGuideOpen = isRoutingGuidePath(pathname);

  useEffect(() => {
    if (!pathname || isRoutingGuidePath(pathname)) return;
    const search = typeof window !== "undefined" ? window.location.search : "";
    saveReturnRoute(`${pathname}${search}`);
  }, [pathname]);

  const handleToggleRoutingGuide = () => {
    if (isGuideOpen) {
      const returnTo = consumeReturnRoute();
      router.push(returnTo);
      return;
    }

    const search = typeof window !== "undefined" ? window.location.search : "";
    if (pathname) {
      saveReturnRoute(`${pathname}${search}`);
    }
    router.push(ROUTING_GUIDE_PATH);
  };

  return (
    <header className="h-14 sm:h-20 bg-white/90 dark:bg-[#101115]/90 backdrop-blur-md border-b border-nr-subtle px-3 sm:px-6 lg:px-8 flex items-center justify-between sticky top-0 z-30 select-none transition-colors duration-200">
      {/* Left: Mobile Menu + Mobile Logo */}
      <div className="flex items-center gap-2 sm:gap-3 min-w-0">
        <button
          onClick={onMenuClick}
          className="lg:hidden p-1.5 sm:p-2 rounded-xl text-nr-muted hover:text-nr-ink hover:bg-nr-subtle transition-colors"
          aria-label="Open navigation menu"
        >
          <Menu className="w-5 h-5" />
        </button>

        <Link href="/playground" className="lg:hidden flex items-center shrink-0">
          <Image
            src="/logo.png"
            alt="NeuroRoute Logo"
            width={26}
            height={24}
            className="w-6 h-6 sm:w-7 sm:h-7 object-contain drop-shadow-[0_2px_8px_rgba(255,122,0,0.4)]"
          />
        </Link>
      </div>

      {/* Right: Backend Status + How Routing Works Toggle + Theme Toggle + User Profile Pill */}
      <div className="flex items-center gap-1.5 sm:gap-3.5 shrink-0">
        <BackendStatusPill />
        <button
          type="button"
          onClick={handleToggleRoutingGuide}
          aria-pressed={isGuideOpen}
          aria-label={
            isGuideOpen
              ? "Close How Routing Works and return to previous page"
              : "Open How Routing Works guide"
          }
          title={
            isGuideOpen
              ? "Click to close How Routing Works and return"
              : "Understand how NeuroRoute scores queries, chooses models, and verifies outputs"
          }
          className={`h-8 w-8 sm:h-9 sm:w-auto sm:px-3.5 rounded-full border inline-flex items-center justify-center sm:gap-2 text-xs font-semibold shadow-sm transition-all cursor-pointer shrink-0 ${
            isGuideOpen
              ? "bg-[#ff7a00]/12 dark:bg-[#ff7a00]/15 border-[#ff7a00]/65 text-nr-ink"
              : "bg-nr-surface hover:bg-nr-subtle border-nr-border hover:border-[#ff7a00]/60 text-nr-secondary hover:text-nr-ink"
          }`}
        >
          <Info className="w-3.5 h-3.5 text-[#ff7a00] shrink-0" />
          <span className="hidden sm:inline whitespace-nowrap">How Routing Works</span>
          {isGuideOpen && (
            <span
              aria-hidden="true"
              className="hidden sm:inline-block w-1.5 h-1.5 rounded-full bg-[#ff7a00] shadow-[0_0_6px_#ff7a00] shrink-0"
            />
          )}
        </button>

        <button
          type="button"
          onClick={toggleTheme}
          aria-label={isDark ? "Switch to light mode" : "Switch to dark mode"}
          title={isDark ? "Switch to light mode" : "Switch to dark mode"}
          className="w-8 h-8 sm:w-9 sm:h-9 rounded-full bg-nr-surface border border-nr-border hover:border-[#ff7a00]/60 text-nr-secondary hover:text-nr-ink flex items-center justify-center shadow-sm transition-all cursor-pointer shrink-0"
        >
          {mounted ? (
            isDark ? (
              <Sun className="w-4 h-4 text-[#ffb800]" />
            ) : (
              <Moon className="w-4 h-4 text-[#4a4740]" />
            )
          ) : (
            <Moon className="w-4 h-4 text-[#4a4740]" />
          )}
        </button>

        <div className="flex items-center gap-3">
          <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-full bg-gradient-to-tr from-[#ff6b00] to-[#ffb800] p-[2px] flex-shrink-0 shadow-md">
            <div className="w-full h-full rounded-full bg-nr-surface flex items-center justify-center p-1.5 overflow-hidden">
              <Image
                src="/logo.png"
                alt="NeuroRoute Logo"
                width={24}
                height={24}
                className="w-full h-full object-contain drop-shadow-[0_1px_4px_rgba(255,122,0,0.5)]"
              />
            </div>
          </div>
          <div className="hidden sm:block text-left">
            <div className="text-xs font-bold text-nr-ink tracking-wide leading-tight">
              NeuroRoute
            </div>
            <div className="text-[11px] text-nr-muted font-medium leading-tight">
              Admin Console
            </div>
          </div>
        </div>
      </div>
    </header>
  );
}

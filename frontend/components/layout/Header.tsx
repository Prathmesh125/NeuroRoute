"use client";

import React from "react";
import Image from "next/image";
import { Menu, Moon, Sun } from "lucide-react";
import Link from "next/link";
import { useTheme } from "@/context/ThemeContext";

export function Header({ onMenuClick }: { onMenuClick?: () => void }) {
  const { isDark, mounted, toggleTheme } = useTheme();

  return (
    <header className="h-20 bg-white/90 dark:bg-[#101115]/90 backdrop-blur-md border-b border-nr-subtle px-6 lg:px-8 flex items-center justify-between sticky top-0 z-30 select-none transition-colors duration-200">
      {/* Left: Mobile Menu + Mobile Logo */}
      <div className="flex items-center gap-3">
        <button
          onClick={onMenuClick}
          className="lg:hidden p-2 rounded-xl text-nr-muted hover:text-nr-ink hover:bg-nr-subtle transition-colors"
          aria-label="Open navigation menu"
        >
          <Menu className="w-5 h-5" />
        </button>

        <Link href="/playground" className="lg:hidden flex items-center shrink-0">
          <Image
            src="/logo.png"
            alt="NeuroRoute Logo"
            width={28}
            height={26}
            className="w-7 h-7 object-contain drop-shadow-[0_2px_8px_rgba(255,122,0,0.4)]"
          />
        </Link>
      </div>

      {/* Right: Theme Toggle + User Profile Pill */}
      <div className="flex items-center gap-3.5">
        <button
          type="button"
          onClick={toggleTheme}
          aria-label={isDark ? "Switch to light mode" : "Switch to dark mode"}
          title={isDark ? "Switch to light mode" : "Switch to dark mode"}
          className="w-9 h-9 rounded-full bg-nr-surface border border-nr-border hover:border-[#ff7a00]/60 text-nr-secondary hover:text-nr-ink flex items-center justify-center shadow-sm transition-all cursor-pointer"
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
          <div className="w-9 h-9 rounded-full bg-gradient-to-tr from-[#ff6b00] to-[#ffb800] p-[2px] flex-shrink-0 shadow-md">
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

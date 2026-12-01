"use client";

import React from "react";
import Image from "next/image";
import { Menu } from "lucide-react";
import Link from "next/link";

export function Header({ onMenuClick }: { onMenuClick?: () => void }) {
  return (
    <header className="h-20 bg-[#101115]/90 backdrop-blur-md border-b border-[#1e2026] px-6 lg:px-8 flex items-center justify-between sticky top-0 z-30 select-none">
      {/* Left: Mobile Menu + Mobile Logo */}
      <div className="flex items-center gap-3">
        <button
          onClick={onMenuClick}
          className="lg:hidden p-2 rounded-xl text-[#8b909a] hover:text-white hover:bg-[#181920] transition-colors"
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

      {/* Right: User Profile Pill */}
      <div className="flex items-center">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-full bg-gradient-to-tr from-[#ff6b00] to-[#ffb800] p-[2px] flex-shrink-0 shadow-md">
            <div className="w-full h-full rounded-full bg-[#14151a] flex items-center justify-center p-1.5 overflow-hidden">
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
            <div className="text-xs font-bold text-white tracking-wide leading-tight">
              NeuroRoute
            </div>
            <div className="text-[11px] text-[#8b909a] font-medium leading-tight">
              Admin Console
            </div>
          </div>
        </div>
      </div>
    </header>
  );
}

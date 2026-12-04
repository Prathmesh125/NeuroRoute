"use client";

import React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard,
  Terminal,
  Workflow,
  Cpu,
  BarChart3,
  Zap,
  History,
  Settings,
  BookOpen,
} from "lucide-react";
import { Logo } from "@/components/brand/Logo";
import { usePlayground } from "@/context/PlaygroundContext";

const navItems = [
  { label: "Playground", href: "/playground", icon: Terminal },
  { label: "Dashboard", href: "/dashboard", icon: LayoutDashboard },
  { label: "Execution Graphs", href: "/graphs", icon: Workflow },
  { label: "Analytics", href: "/analytics", icon: BarChart3 },
  { label: "Models & Tools", href: "/models-tools", icon: Cpu },
  { label: "Benchmarks", href: "/benchmarks", icon: Zap },
  { label: "Prompt Library", href: "/prompts", icon: BookOpen },
  { label: "Execution History", href: "/history", icon: History },
  { label: "Settings", href: "/settings", icon: Settings },
];

export function Sidebar({ onClose }: { onClose?: () => void }) {
  const pathname = usePathname();
  const { loading: isExecutingInBg } = usePlayground();

  return (
    <aside className="w-64 h-screen bg-nr-surface border-r border-nr-subtle flex flex-col justify-between py-6 px-4 select-none fixed left-0 top-0 z-40 transition-colors duration-200">
      {/* Top: Brand Logo */}
      <div className="px-2">
        <Link href="/playground" className="block focus:outline-none" onClick={onClose}>
          <Logo size="md" />
        </Link>
        <div className="mt-2 text-[11px] font-medium text-nr-muted tracking-wider uppercase px-1">
          Adaptive Inference Engine
        </div>
      </div>

      {/* Center: Navigation Links */}
      <nav className="mt-8 flex-1 space-y-1.5 overflow-y-auto pr-1">
        {navItems.map((item) => {
          const Icon = item.icon;
          const isActive =
            item.href === "/playground"
              ? pathname === "/playground" || pathname === "/"
              : pathname === item.href;

          return (
            <Link
              key={item.href}
              href={item.href}
              onClick={onClose}
              className={`flex items-center gap-3.5 px-3.5 py-3 rounded-2xl text-sm font-semibold transition-all duration-200 group ${
                isActive
                  ? "bg-nr-subtle dark:bg-[#181920] text-nr-ink shadow-sm dark:shadow-inner border border-nr-border dark:border-[#262833]"
                  : "text-nr-muted hover:text-nr-ink hover:bg-nr-canvas dark:hover:bg-[#14151a]"
              }`}
            >
              <div
                className={`p-1.5 rounded-xl transition-colors ${
                  isActive
                    ? "bg-[#ff7a00]/15 text-[#ff7a00]"
                    : "text-nr-muted group-hover:text-nr-accent"
                }`}
              >
                <Icon className="w-4 h-4" />
              </div>
              <span className="tracking-wide">{item.label}</span>
              {item.href === "/playground" && isExecutingInBg ? (
                <span className="ml-auto text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#ff7a00]/15 text-nr-accent border border-[#ff7a00]/40 animate-pulse">
                  Running
                </span>
              ) : (
                isActive && (
                  <div className="ml-auto w-1.5 h-1.5 rounded-full bg-[#ff7a00] shadow-[0_0_8px_#ff7a00]" />
                )
              )}
            </Link>
          );
        })}
      </nav>
    </aside>
  );
}

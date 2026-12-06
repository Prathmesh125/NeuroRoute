"use client";

import React, { useState } from "react";
import { Sidebar } from "./Sidebar";
import { Header } from "./Header";
import { MobileBottomNav } from "./MobileBottomNav";
import { PlaygroundProvider } from "@/context/PlaygroundContext";

export function AppShell({ children }: { children: React.ReactNode }) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  return (
    <PlaygroundProvider>
      <div className="min-h-screen bg-nr-canvas text-nr-body flex overflow-x-hidden antialiased transition-colors duration-200">
      {/* Desktop Fixed Sidebar */}
      <div className="hidden lg:block w-64 flex-shrink-0">
        <Sidebar />
      </div>

      {/* Mobile Drawer Backdrop */}
      {mobileMenuOpen && (
        <div
          className="lg:hidden fixed inset-0 bg-black/45 dark:bg-black/75 z-40 backdrop-blur-sm transition-opacity"
          onClick={() => setMobileMenuOpen(false)}
        />
      )}

      {/* Mobile Drawer Sidebar */}
      <div
        className={`lg:hidden fixed inset-y-0 left-0 w-64 z-50 transform transition-transform duration-300 ease-in-out ${
          mobileMenuOpen ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <Sidebar onClose={() => setMobileMenuOpen(false)} />
      </div>

      {/* Main Body Area */}
      <div className="flex-1 flex flex-col min-w-0">
        <Header onMenuClick={() => setMobileMenuOpen(true)} />
        <main className="flex-1 px-3.5 pt-4 pb-24 sm:p-6 sm:pb-24 lg:p-8 bg-nr-canvas overflow-y-auto transition-colors duration-200">
          <div className="max-w-7xl mx-auto space-y-5 sm:space-y-8">
            {children}
          </div>
        </main>
        <MobileBottomNav
          isMoreOpen={mobileMenuOpen}
          onOpenMore={() => setMobileMenuOpen(true)}
        />
      </div>
    </div>
    </PlaygroundProvider>
  );
}

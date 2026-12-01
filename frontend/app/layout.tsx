import type { Metadata } from "next";
import "@xyflow/react/dist/style.css";
import "./globals.css";
import { AppShell } from "@/components/layout/AppShell";

export const metadata: Metadata = {
  title: "NeuroRoute AI — Adaptive AI Inference Architecture",
  description: "Self-Optimizing AI Inference Architecture. Intelligence That Knows How to Think.",
  icons: {
    icon: "/logo.png",
    shortcut: "/logo.png",
    apple: "/logo.png",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="dark">
      <body className="min-h-screen bg-[#0b0c0e] text-[#f4f5f8] antialiased selection:bg-[#ff7a00]/30 selection:text-[#ff9e00]">
        <AppShell>{children}</AppShell>
      </body>
    </html>
  );
}

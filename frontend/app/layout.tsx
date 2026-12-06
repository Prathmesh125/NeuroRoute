import type { Metadata, Viewport } from "next";
import "@xyflow/react/dist/style.css";
import "./globals.css";
import { AppShell } from "@/components/layout/AppShell";
import { ThemeProvider } from "@/context/ThemeContext";

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export const metadata: Metadata = {
  title: "NeuroRoute AI — Adaptive AI Inference Architecture",
  description: "Self-Optimizing AI Inference Architecture. Intelligence That Knows How to Think.",
  icons: {
    icon: "/logo.png",
    shortcut: "/logo.png",
    apple: "/logo.png",
  },
};

const THEME_INIT_SCRIPT = `(function(){try{var t=localStorage.getItem('neuroroute_theme_v1');var r=document.documentElement;if(t==='dark'){r.classList.add('dark');r.dataset.theme='dark';r.style.colorScheme='dark';}else{r.classList.remove('dark');r.dataset.theme='light';r.style.colorScheme='light';}}catch(e){var r=document.documentElement;r.classList.remove('dark');r.dataset.theme='light';r.style.colorScheme='light';}})();`;

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" data-theme="light" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body className="min-h-screen bg-nr-canvas text-nr-body antialiased selection:bg-[#ff7a00]/30 selection:text-[#ff7a00] dark:selection:text-[#ff9e00] transition-colors duration-200">
        <ThemeProvider>
          <AppShell>{children}</AppShell>
        </ThemeProvider>
      </body>
    </html>
  );
}

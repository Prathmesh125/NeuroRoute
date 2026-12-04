import type { Config } from "tailwindcss";

const config: Config = {
  darkMode: ["class"],
  content: [
    "./app/**/*.{js,ts,jsx,tsx,mdx}",
    "./components/**/*.{js,ts,jsx,tsx,mdx}",
    "./context/**/*.{js,ts,jsx,tsx,mdx}",
    "./hooks/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        // NeuroRoute Official Brand Palette (Warm Amber-Orange Gradient)
        brand: {
          50: "#fff7ed",
          100: "#ffedd5",
          200: "#fed7aa",
          300: "#fdba74",
          400: "#fb923c",
          500: "#ff7a00", // Vivid Logo Tangerine
          600: "#ea580c",
          700: "#c2410c",
          800: "#9a3412",
          900: "#7c2d12",
          orange: "#ff5e00",
          amber: "#ff9900",
          gold: "#ffb800",
          sparkle: "#ffc837",
        },
        // Quantro-Inspired Container Shell & Card Architecture
        shell: {
          DEFAULT: "#0b0c0e", // Deep Obsidian Shell
          sidebar: "#101114", // Luxury Dark Sidebar
          header: "#101114",
          canvas: "#0e0f12",  // Modern Dark Canvas
          card: "#16171c",    // Card Background
          hero: "#131417",    // Quantro Signature Black Hero Card
          border: "#1e2026",  // Subtle Border
          borderHover: "#2d3039",
          muted: "#8b909a",
        },
        // Semantic Adaptive Theme Tokens (CSS Variable-backed Light & Dark)
        nr: {
          canvas: "var(--bg-canvas)",
          surface: "var(--bg-surface)",
          hero: "var(--bg-hero)",
          header: "var(--bg-header)",
          subtle: "var(--bg-subtle)",
          elevated: "var(--bg-elevated)",
          user: "var(--bg-user-bubble)",
          code: "var(--bg-code)",
          border: "var(--border-default)",
          subtleBorder: "var(--border-subtle)",
          strongBorder: "var(--border-strong)",
          ink: "var(--text-primary)",
          body: "var(--text-body)",
          secondary: "var(--text-secondary)",
          muted: "var(--text-muted)",
          faint: "var(--text-faint)",
          accent: "var(--accent-text)",
          accentSoft: "var(--accent-soft)",
        },
        // Component Tokens
        background: "var(--bg-canvas)",
        foreground: "var(--text-body)",
        card: {
          DEFAULT: "#16171c",
          foreground: "#f4f5f8",
          hero: "#131417",
          muted: "#101114",
        },
        primary: {
          DEFAULT: "#ff7a00", // Radiant Logo Orange
          foreground: "#ffffff",
          hover: "#e56a00",
        },
        secondary: {
          DEFAULT: "#ffb800", // Warm Golden Amber
          foreground: "#0b0c0e",
        },
        muted: {
          DEFAULT: "#1e2026",
          foreground: "#9498a3",
        },
        accent: {
          DEFAULT: "#261d15", // Warm Tinted Dark Accent
          foreground: "#ff9900",
        },
        border: "#1e2026",
        input: "#181920",
        ring: "#ff7a00",
        // Semantic Indicators
        status: {
          completed: "#10b981",
          running: "#ff7a00",
          escalated: "#a855f7",
          failed: "#ef4444",
          skipped: "#64748b",
        },
      },
      borderRadius: {
        "2xl": "16px",
        "3xl": "22px",
        "4xl": "28px",
      },
      boxShadow: {
        "brand-glow": "0 0 25px -5px rgba(255, 122, 0, 0.25)",
        "card-soft": "0 8px 30px -4px rgba(0, 0, 0, 0.4)",
        "hero-card": "0 12px 35px -5px rgba(0, 0, 0, 0.6)",
      },
      fontFamily: {
        sans: ["system-ui", "-apple-system", "BlinkMacSystemFont", "Segoe UI", "Roboto", "sans-serif"],
        mono: ["ui-monospace", "SFMono-Regular", "Menlo", "Monaco", "Consolas", "monospace"],
      },
    },
  },
  plugins: [],
};

export default config;

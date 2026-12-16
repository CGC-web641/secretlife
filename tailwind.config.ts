import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}", "./features/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        ink: "#111111",
        // DEFAULT is the brand coral (hearts, bars, accents). "deep" is used for text and for badges with white text (passes WCAG AA).
        blush: { DEFAULT: "#E8505B", soft: "#FBE9EA", deep: "#B8323E" },
        sage: { DEFAULT: "#7FA86A", soft: "#EEF4EA", deep: "#4A7239" }, // DEFAULT is the brand sage; "deep" is for text (WCAG AA on white, cream and sage-soft)
        cream: "#F7F4F0",
        stone: { 450: "#6B6661" }, // eyebrow text, 4.5:1+ on white and cream
      },
      fontFamily: {
        // Montserrat everywhere. `serif` maps to it too, so no stray Georgia/Times can appear.
        sans: ["var(--font-montserrat)", "system-ui", "sans-serif"],
        serif: ["var(--font-montserrat)", "system-ui", "sans-serif"],
      },
      letterSpacing: { widest2: "0.25em" },
    },
  },
  plugins: [],
};
export default config;

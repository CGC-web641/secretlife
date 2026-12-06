import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        ink: "#111111",
        blush: { DEFAULT: "#E8505B", soft: "#FBE9EA", deep: "#C93C48" },
        sage: { DEFAULT: "#7FA86A", soft: "#EEF4EA", deep: "#5E8A4C" },
        cream: "#F7F4F0",
        stone: { 450: "#8C8782" },
      },
      fontFamily: {
        sans: ["var(--font-jost)", "system-ui", "sans-serif"],
        deco: ["var(--font-poiret)", "var(--font-jost)", "sans-serif"],
        serif: ["var(--font-cormorant)", "Georgia", "serif"],
      },
      letterSpacing: { widest2: "0.25em" },
    },
  },
  plugins: [],
};
export default config;

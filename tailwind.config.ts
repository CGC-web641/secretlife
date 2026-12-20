import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}", "./features/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        // Storefront palette (homepage refresh, ADR 0028). Text pairs pass WCAG AA:
        // ink, stone and burgundy on ivory or paper; ivory, paper and brass on ink.
        ivory: "#F6F1EA", // page background
        paper: "#FBF8F4", // header, cards, panels and fields
        ink: "#1E1B19",
        stone: { DEFAULT: "#6B625B", 450: "#6B625B" }, // secondary text
        burgundy: "#7A2B36", // eyebrows, offers, errors
        brass: "#A8875A", // hairline accents; as text only on ink
        line: "#E2D8CC", // borders
        sand: "#EAE1D6", // empty picture slots
        whatsapp: "#25D366", // WhatsApp's own green: the chat button only
        // Admin panel accents and status colours.
        blush: { DEFAULT: "#E8505B", soft: "#FBE9EA", deep: "#B8323E" },
        sage: { DEFAULT: "#7FA86A", soft: "#EEF4EA", deep: "#4A7239" }, // "deep" is for text
        cream: "#F7F4F0",
      },
      borderColor: { DEFAULT: "#E2D8CC" },
      fontFamily: {
        // The only two typefaces: Montserrat for text, Cormorant Garamond for headings and names.
        sans: ["var(--font-montserrat)", "system-ui", "sans-serif"],
        serif: ["var(--font-cormorant)", "Georgia", "serif"],
      },
      // The home banners' active dot: the ring fills for 6 seconds, then the next slide shows.
      keyframes: { "slide-progress": { from: { strokeDashoffset: "1" }, to: { strokeDashoffset: "0" } }, "popup-in": { from: { opacity: "0", transform: "translateY(12px)" } } },
      animation: { "slide-progress": "slide-progress 6s linear forwards", "popup-in": "popup-in 300ms ease-out" },
      letterSpacing: { widest2: "0.25em" },
    },
  },
  plugins: [],
};
export default config;

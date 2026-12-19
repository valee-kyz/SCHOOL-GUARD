/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        navy: {
          950: "#050d1f",
          900: "#081633",
          800: "#0d2147",
          700: "#132e63",
          600: "#1b3d82",
          500: "#2a55a8",
          300: "#9fb4dd",
          200: "#c7d4ee",
          100: "#e6edf9",
          50: "#f3f6fc",
        },
        gold: {
          300: "#ffe08a",
          400: "#f7c948",
          500: "#e0a800",
          600: "#b8860b",
          700: "#8a6508",
        },
      },
      fontFamily: {
        sans: ["Inter", "Segoe UI", "system-ui", "-apple-system", "sans-serif"],
      },
      boxShadow: {
        card: "0 1px 2px rgba(5, 13, 31, 0.06), 0 8px 24px rgba(5, 13, 31, 0.08)",
      },
    },
  },
  plugins: [],
};

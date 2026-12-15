import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./app/**/*.{js,ts,jsx,tsx,mdx}",
    "./components/**/*.{js,ts,jsx,tsx,mdx}"
  ],
  theme: {
    extend: {
      colors: {
        ink: "#172033",
        muted: "#667085",
        brand: "#4F46E5",
        canvas: "#F6F7FB"
      },
      boxShadow: {
        soft: "0 12px 35px rgba(16, 24, 40, 0.06)"
      }
    }
  },
  plugins: []
};

export default config;

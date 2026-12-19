/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        base: "#0B0D10",
        panel: "#12151B",
        panel2: "#171B23",
        panel3: "#1D2230",
        hairline: "rgba(255,255,255,0.07)",
        hairlineStrong: "rgba(255,255,255,0.12)",
        lemon: {
          DEFAULT: "#F5D547",
          soft: "#FBE58A",
          deep: "#D9B21F",
        },
      },
      fontFamily: {
        sans: [
          '"Inter Variable"',
          "Inter",
          "system-ui",
          "-apple-system",
          '"Segoe UI"',
          "sans-serif",
        ],
        mono: [
          '"JetBrains Mono Variable"',
          '"JetBrains Mono"',
          "ui-monospace",
          "Consolas",
          "monospace",
        ],
      },
      boxShadow: {
        panel: "0 1px 0 rgba(255,255,255,0.04) inset, 0 24px 60px -24px rgba(0,0,0,0.8)",
        glow: "0 0 0 1px rgba(245,213,71,0.35), 0 0 32px -6px rgba(245,213,71,0.35)",
        drawer: "-32px 0 80px -20px rgba(0,0,0,0.75)",
        popover: "0 20px 50px -12px rgba(0,0,0,0.85), 0 0 0 1px rgba(255,255,255,0.08)",
      },
      backgroundImage: {
        "radial-top":
          "radial-gradient(120% 70% at 50% -10%, rgba(245,213,71,0.10) 0%, rgba(120,130,160,0.06) 32%, rgba(11,13,16,0) 62%)",
        "radial-hero":
          "radial-gradient(80% 60% at 50% 0%, rgba(245,213,71,0.16) 0%, rgba(90,110,160,0.08) 40%, rgba(11,13,16,0) 72%)",
      },
    },
  },
  plugins: [],
};

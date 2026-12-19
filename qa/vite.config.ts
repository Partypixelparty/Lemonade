import { fileURLToPath, URL } from "node:url";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Visual QA harness: renders the real app in a normal browser with the Tauri
// IPC surface replaced by deterministic mock data. Not part of the release.
export default defineConfig({
  plugins: [react()],
  root: fileURLToPath(new URL("..", import.meta.url)),
  resolve: {
    alias: {
      "@tauri-apps/api/core": fileURLToPath(new URL("./mock-core.ts", import.meta.url)),
      "@tauri-apps/api/event": fileURLToPath(new URL("./mock-event.ts", import.meta.url)),
      "@tauri-apps/api/window": fileURLToPath(new URL("./mock-window.ts", import.meta.url)),
    },
  },
  server: { port: 5275, strictPort: true, host: true },
  clearScreen: false,
});

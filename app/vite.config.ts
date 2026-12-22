import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { settingsIndexPlugin } from "./settings-index.ts";

// Tauri serves the built files; the dev server is only for `tauri dev`.
export default defineConfig({
  plugins: [settingsIndexPlugin(process.env.VITE_FLAVOUR === "store"), react(), tailwindcss()],
  clearScreen: false,
  server: { port: 1420, strictPort: true },
  build: { target: "es2022", outDir: "dist", emptyOutDir: true, sourcemap: false },
});

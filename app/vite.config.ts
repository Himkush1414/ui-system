import { readFileSync } from "node:fs";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { settingsIndexPlugin } from "./settings-index.ts";

// "Made by ...": the owner's name is in the app, not in the public repository.
// One line in `.maker` beside README.md (git-ignored); without it, the publisher.
const maker = (() => {
  try {
    return readFileSync(new URL("../.maker", import.meta.url), "utf8").trim().slice(0, 60);
  } catch {
    return "";
  }
})();

// Tauri serves the built files; the dev server is only for `tauri dev`.
export default defineConfig({
  plugins: [settingsIndexPlugin(process.env.VITE_FLAVOUR === "store"), react(), tailwindcss()],
  define: { "import.meta.env.VITE_MAKER": JSON.stringify(maker || "Himkush1414") },
  clearScreen: false,
  server: { port: 1420, strictPort: true },
  build: { target: "es2022", outDir: "dist", emptyOutDir: true, sourcemap: false },
});

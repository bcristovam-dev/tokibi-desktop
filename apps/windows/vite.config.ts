import { defineConfig } from "vite";

/** Mantém o renderer do Tokibi Desktop compatível com Tauri e preview local. */
export default defineConfig({
  clearScreen: false,
  root: "frontend",
  base: "./",
  server: {
    host: "127.0.0.1",
    port: 1420,
    strictPort: true,
  },
  build: {
    outDir: "../dist",
    emptyOutDir: true,
  },
});

import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import wasm from "vite-plugin-wasm";

export default defineConfig({
  plugins: [react(), tailwindcss(), wasm()],

  worker: {
    format: "es",
    plugins: () => [wasm()],
  },

  optimizeDeps: {
    exclude: ["terrain-wasm"],
  },

  build: {
    target: "esnext", // enables top-level await natively
  },

  // Vite 5+ supports top-level await natively with this:
  esbuild: {
    supported: {
      "top-level-await": true,
    },
  },
});

import { defineConfig } from "vite";
import { svelte } from "@sveltejs/vite-plugin-svelte";

/** `npm run build:owner`: the real look of a panel, for the owner's page of the gallery's server, which serves `gallery/public`. */
export default defineConfig({
  plugins: [svelte()],
  publicDir: "owner-public",
  build: {
    outDir: "../gallery/public/look",
    emptyOutDir: true,
    assetsInlineLimit: 0,
    rollupOptions: {
      input: "src/owner.ts",
      output: { entryFileNames: "panel.js", inlineDynamicImports: true, assetFileNames: (file) => (file.names.some((name) => name.endsWith(".css")) ? "panel.css" : "[name][extname]") }
    }
  },
  base: "/look/"
});

import { defineConfig } from "vite";
import { svelte } from "@sveltejs/vite-plugin-svelte";

/** `npm run build:owner`: the real look of a panel, for the owner's page of the gallery's server, which serves `gallery/public`. */
export default defineConfig({
  plugins: [
    svelte(),
    {
      // Only the app makes ships in 3D: the owner's page has no use for the reader of their models.
      name: "without-ship-models",
      generateBundle(_, bundle) {
        for (const file of Object.keys(bundle)) if (/shapeWorker|draco/.test(file)) delete bundle[file];
      }
    }
  ],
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

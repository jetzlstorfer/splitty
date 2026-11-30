import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { VitePWA } from "vite-plugin-pwa";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { RECEIPT_ASSET_PATH, RECEIPT_CACHE, ortFiles } from "./src/receiptAssets";

const ocrFiles = ortFiles.map((name) => ({
  url: `${RECEIPT_ASSET_PATH}/${name}`,
  source: resolve("node_modules/onnxruntime-web/dist", name),
  contentType: name.endsWith(".wasm") ? "application/wasm" : "text/javascript"
}));

export default defineConfig({
  optimizeDeps: { include: ["@paddleocr/paddleocr-js", "@techstark/opencv-js", "onnxruntime-web"] },
  resolve: { alias: [{
    find: /^onnxruntime-web$/,
    replacement: resolve("node_modules/onnxruntime-web/dist/ort.wasm.min.mjs")
  }] },
  worker: {
    format: "es",
    rolldownOptions: { output: {
      codeSplitting: false,
      entryFileNames: `${RECEIPT_ASSET_PATH.slice(1)}/[name]-[hash].js`,
      assetFileNames: `${RECEIPT_ASSET_PATH.slice(1)}/[name]-[hash][extname]`
    } }
  },
  plugins: [
    react(),
    {
      name: "local-receipt-assets",
      generateBundle() {
        for (const file of ocrFiles) {
          this.emitFile({ type: "asset", fileName: file.url.slice(1), source: readFileSync(file.source) });
        }
      },
      configureServer(server) {
        server.middlewares.use((request, response, next) => {
          const file = ocrFiles.find((candidate) => candidate.url === request.url);
          if (!file) return next();
          response.setHeader("Content-Type", file.contentType);
          response.end(readFileSync(file.source));
        });
      }
    },
    VitePWA({
      registerType: "prompt",
      includeAssets: ["icon.svg"],
      integration: {
        beforeBuildServiceWorker(options) {
          // The plugin adds the web manifest after Workbox's manifest transforms.
          options.workbox.additionalManifestEntries = options.workbox.additionalManifestEntries?.filter(
            (entry) => (typeof entry === "string" ? entry : entry.url) !== options.manifestFilename
          );
        }
      },
      manifest: {
        name: "Splitty - Gemeinsame Ausgaben",
        short_name: "Splitty",
        description: "Gemeinsame Ausgaben einfach teilen. Nur für zwei.",
        lang: "de",
        display: "standalone",
        start_url: "/",
        scope: "/",
        theme_color: "#1c2524",
        background_color: "#1c2524",
        icons: [
          { src: "/icon.svg", sizes: "any", type: "image/svg+xml", purpose: "any" },
          { src: "/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
          { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any maskable" }
        ]
      },
      workbox: {
        globPatterns: ["**/*.{js,css,html,svg,png,woff2}"],
        globIgnores: ["**/receipt-ocr-*/**"],
        navigateFallbackDenylist: [/^\/api(?:\/|$)/, /^\/receipt-ocr-/],
        cleanupOutdatedCaches: true,
        runtimeCaching: [{
          urlPattern: ({ url }) => url.origin === self.location.origin && url.pathname.startsWith("/receipt-ocr-v2/"),
          handler: "CacheFirst",
          options: { cacheName: RECEIPT_CACHE, matchOptions: { ignoreVary: true }, cacheableResponse: { statuses: [200] } }
        }]
      }
    })
  ],
  server: {
    proxy: { "/api": { target: "http://127.0.0.1:7071", changeOrigin: false } }
  }
});

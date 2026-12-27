import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";

function appServiceWorker() {
  return {
    name: "curriculum-routine-service-worker",
    apply: "build",
    generateBundle(_options, bundle) {
      const assets = Object.keys(bundle).filter((file) =>
        /^(index\.html|privacy\.html|manifest\.webmanifest|icon\.svg|assets\/.+\.(js|css))$/.test(file),
      );
      const revision = createHash("sha256").update(assets.join("\n")).digest("hex").slice(0, 10);
      const template = readFileSync(new URL("./build/sw-template.js", import.meta.url), "utf8");
      const source = template
        .replace("__CACHE_NAME__", `curriculum-routine-craft-v2-${revision}`)
        .replace(
          "__PRECACHE_URLS__",
          JSON.stringify([
            "/",
            "/manifest.webmanifest",
            "/icon.svg",
            "/privacy.html",
            "/terms.html",
            ...assets.map((file) => `/${file}`),
          ]),
        );

      this.emitFile({ type: "asset", fileName: "sw.js", source });
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), appServiceWorker()],
  build: {
    outDir: "dist",
    emptyOutDir: true,
    sourcemap: false,
  },
  server: {
    proxy: {
      "/api": "http://127.0.0.1:8000",
      "/health": "http://127.0.0.1:8000",
    },
  },
  test: {
    environment: "jsdom",
    clearMocks: true,
    restoreMocks: true,
  },
});

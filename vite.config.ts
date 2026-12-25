import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
export default defineConfig(({ command, isPreview }) => ({
  base: command === "build" || isPreview ? "/tanzraum-choreographer/" : "/",
  server: { host: "127.0.0.1", port: 8173, strictPort: true },
  // Same-origin preview avoids Vary: Origin mismatches between offline
  // installation requests and the browser's subsequent module requests.
  preview: { host: "127.0.0.1", port: 4173, cors: false },
  plugins: [
    react(),
    {
      name: "offline-shell",
      apply: "build",
      enforce: "post",
      generateBundle(_, bundle) {
        const worker = readFileSync("worker.js", "utf8");
        const files = Object.keys(bundle).filter((f) => !f.endsWith(".map"));
        const staticFiles = [
          "manifest.webmanifest",
          "assets/icon-180.png",
          "assets/icon-192.png",
          "assets/icon-512.png",
          "assets/inter.woff2",
        ];
        const hash = createHash("sha256").update(worker);
        for (const entry of Object.values(bundle))
          hash.update(entry.type === "chunk" ? entry.code : entry.source);
        for (const file of staticFiles)
          hash.update(readFileSync("public/" + file));
        this.emitFile({
          type: "asset",
          fileName: "sw.js",
          source: worker
            .replace("__VERSION__", hash.digest("hex"))
            .replace(
              "__SHELL__",
              JSON.stringify(["./", ...files, ...staticFiles]),
            ),
        });
      },
    },
  ],
}));

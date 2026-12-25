import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";

/** Identifies the built commit. Its date, not today's, keeps builds repeatable. */
function buildInfo() {
  const git = (...args: string[]) =>
    execFileSync("git", ["--no-optional-locks", ...args], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
  try {
    // Git's own short form varies in length between full and shallow clones.
    const [sha, date] = git("log", "-1", "--format=%H %cs").split(" ");
    // A plus sign marks builds with changes that aren't committed.
    const changed = git(
      ...["status", "--porcelain", "--", "src", "public", "index.html"],
      ...["worker.js", "vite.config.ts", "package.json", "package-lock.json"],
    );
    return { id: sha.slice(0, 7) + (changed ? "+" : ""), date };
  } catch {
    return { id: "local", date: null };
  }
}
export default defineConfig(({ command, isPreview }) => ({
  base: command === "build" || isPreview ? "/tanzraum-choreographer/" : "/",
  server: { host: "127.0.0.1", port: 8173, strictPort: true },
  // Same-origin preview avoids Vary: Origin mismatches between offline
  // installation requests and the browser's subsequent module requests.
  preview: { host: "127.0.0.1", port: 4173, cors: false },
  define: { __BUILD__: JSON.stringify(buildInfo()) },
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

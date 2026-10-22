import { microHost } from "@island-chain/vite-plugin";
import { defineConfig } from "vite";
import { upstreamBatch02EntryFixture } from "../../tests/browser/server/upstream-batch02-entry-fixture";
import { upstreamBatch03EntryFixture } from "../../tests/browser/server/upstream-batch03-entry-fixture";

export default defineConfig({
  plugins: [microHost({ offlineCache: true }), upstreamBatch02EntryFixture(), upstreamBatch03EntryFixture()],
  build: {
    rolldownOptions: {
      input: {
        benchmark: new URL("./benchmark.html", import.meta.url).pathname,
        "benchmark-baseline-bootstrap": new URL(
          "./src/benchmark-baseline-bootstrap.ts",
          import.meta.url,
        ).pathname,
        main: new URL("./index.html", import.meta.url).pathname,
      },
      output: {
        entryFileNames(chunk) {
          return chunk.name === "benchmark-baseline-bootstrap"
            ? "assets/benchmark-baseline-bootstrap.js"
            : "assets/[name]-[hash].js";
        },
      },
    },
  },
  optimizeDeps: {
    exclude: [
      "@island-chain/runtime",
      "@island-chain/runtime-core",
      "@island-chain/compat-api",
      "@island-chain/contracts",
      "@island-chain/dom-surface",
      "@island-chain/dom-bridge",
      "@island-chain/entry-resolver",
      "@island-chain/realm-host",
    ],
  },
  server: {
    host: "127.0.0.1",
    cors: true,
  },
});

import { defineConfig } from "vite";

export default defineConfig({
  build: {
    target: "es2022",
    sourcemap: true,
    lib: {
      entry: { index: "src/index.ts", runtime: "src/runtime.ts" }, formats: ["es", "cjs"],
      fileName: (format, name) => `${name}.${format === "es" ? "js" : "cjs"}`,
    },
    rolldownOptions: { external: ["umi", "@umijs/bundler-utils", /^node:/, /^@island-chain\//] },
  },
});

import { defineConfig } from "vite";
export default defineConfig({ build: { target: "es2022", sourcemap: true, lib: { entry: "src/index.ts", formats: ["es"], fileName: () => "index.js" }, rolldownOptions: { external: ["webpack", "@island-chain/contracts", "node:crypto", "node:fs/promises", "node:module"] } } });

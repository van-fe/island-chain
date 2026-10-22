import { defineConfig } from "vite";
import { semverResolution } from "./build/semver-resolution";

export default defineConfig({
  plugins: [semverResolution()],
  build: {
    target: "es2022",
    sourcemap: true,
    lib: { entry: "src/index.ts", formats: ["es"], fileName: () => "index.js" },
    rolldownOptions: { external: [/^@island-chain\//] },
  },
});

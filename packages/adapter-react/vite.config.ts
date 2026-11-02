import { defineConfig } from "vite";

export default defineConfig({
  build: {
    target: "es2022",
    sourcemap: true,
    lib: {
      entry: { index: "src/index.ts", legacy: "src/legacy.ts", renderer: "src/renderer.ts" },
      formats: ["es"],
      fileName: (_format, entryName) => `${entryName}.js`,
    },
    rolldownOptions: {
      external: ["react", "react-dom", "react-dom/client", "@island-chain/contracts"],
    },
  },
});

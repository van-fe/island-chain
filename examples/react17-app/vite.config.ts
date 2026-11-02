import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  base: "./",
  plugins: [react()],
  resolve: { dedupe: ["react", "react-dom"] },
  build: {
    manifest: true,
    rolldownOptions: {
      input: {
        index: new URL("./index.html", import.meta.url).pathname,
        micro: new URL("./micro.html", import.meta.url).pathname,
        lifecycle: new URL("./src/lifecycle.tsx", import.meta.url).pathname,
      },
      preserveEntrySignatures: "exports-only",
      output: { entryFileNames: "assets/[name].js" },
    },
  },
  server: { host: "127.0.0.1", cors: true },
});

import { defineConfig } from "vite";
import { microHost } from "@island-chain/vite-plugin";

export default defineConfig({
  plugins: [microHost()],
  optimizeDeps: {
    exclude: ["@island-chain/runtime"],
  },
  server: {
    host: "127.0.0.1",
  },
});

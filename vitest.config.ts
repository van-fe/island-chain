import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: {
      "@island-chain/deployment-diagnostics": new URL(
        "./packages/deployment-diagnostics/src/index.ts",
        import.meta.url,
      ).pathname,
      "@island-chain/migration-tools": new URL(
        "./packages/migration-tools/src/index.ts",
        import.meta.url,
      ).pathname,
      "@island-chain/shared-resolver": new URL(
        "./packages/shared-resolver/src/index.ts",
        import.meta.url,
      ).pathname,
      "@island-chain/storage": new URL(
        "./packages/storage/src/index.ts",
        import.meta.url,
      ).pathname,
    },
  },
  test: {
    include: ["packages/**/src/**/*.test.ts"],
    environment: "node",
    coverage: {
      reporter: ["text", "html"],
    },
  },
});

import { describe, expect, it } from "vitest";
import { resolve } from "node:path";
import { applicationBuildConfiguration } from "./build-configuration";

describe("application build configuration", () => {
  it.each(["5.4.21", "6.4.1", "7.3.1"])("uses Rollup configuration for Vite %s", (version) => {
    const configured = applicationBuildConfiguration({}, "src/lifecycle.ts", version);
    expect(configured.build?.rollupOptions).toEqual({
      input: { index: resolve("index.html"), "micro-entry": resolve("src/lifecycle.ts") },
      preserveEntrySignatures: "exports-only",
    });
    expect(configured.build?.rolldownOptions).toBeUndefined();
  });

  it("resolves injected HTML and lifecycle inputs from the application root instead of the caller's cwd", () => {
    const root = resolve(".artifacts/consumer/source-auto");
    const configured = applicationBuildConfiguration({ root }, "src/lifecycle.ts", "5.0.0");
    expect(configured.build?.rollupOptions?.input).toEqual({
      index: resolve(root, "index.html"), "micro-entry": resolve(root, "src/lifecycle.ts"),
    });
  });

  it("preserves explicit Rollup inputs and stricter lifecycle signatures", () => {
    const configured = applicationBuildConfiguration({
      build: { rollupOptions: { input: { custom: "src/custom.ts" }, preserveEntrySignatures: "strict" } },
    }, "src/lifecycle.ts", "7.3.1");
    expect(configured.build?.rollupOptions).toEqual({ preserveEntrySignatures: "strict" });
  });

  it("recognizes Vite 8's top-level input without injecting a competing index.html", () => {
    const configured = applicationBuildConfiguration({ input: { app: "src/lifecycle.ts" } }, "src/lifecycle.ts", "8.2.2");
    expect(configured.build?.rolldownOptions).toEqual({ preserveEntrySignatures: "exports-only" });
    expect(configured.build?.rollupOptions).toBeUndefined();
  });

  it("recognizes the deprecated Rollup alias in Vite 8 without replacing its input", () => {
    const configured = applicationBuildConfiguration({
      build: { rollupOptions: { input: "src/lifecycle.ts", preserveEntrySignatures: "strict" } },
    }, "src/lifecycle.ts", "8.2.2");
    expect(configured.build?.rolldownOptions).toEqual({ preserveEntrySignatures: "strict" });
  });

  it.each(["5.4.21", "8.2.2"])("keeps library entry ownership and strict signatures in Vite %s", (version) => {
    const configured = applicationBuildConfiguration({ build: { lib: { entry: "src/lifecycle.ts", formats: ["es"] } } }, "src/lifecycle.ts", version);
    const bundler = Number.parseInt(version, 10) < 8 ? configured.build?.rollupOptions : configured.build?.rolldownOptions;
    expect(bundler).toEqual({ preserveEntrySignatures: "strict" });
  });

  it("rejects an explicit option that would strip the lifecycle contract", () => {
    expect(() => applicationBuildConfiguration({
      build: { rollupOptions: { preserveEntrySignatures: false } },
    }, "src/lifecycle.ts", "6.4.1")).toThrow("build.rollupOptions.preserveEntrySignatures");
  });
});

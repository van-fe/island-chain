import { createHash } from "node:crypto";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { build } from "vite";
import { microApplication } from "./micro-application-plugin";

const directories: string[] = [];

afterEach(async () => {
  await Promise.all(directories.splice(0).map((directory) =>
    rm(directory, { recursive: true, force: true })
  ));
});

describe("microApplication", () => {
  it.each([false, true, "hidden", "inline"] as const)("preserves exports and final-byte integrity (sourcemap=%s)", async (sourcemap) => {
    const root = await mkdtemp(join(tmpdir(), "micro-frame-application-plugin-"));
    directories.push(root);
    const lifecycle = join(root, "lifecycle.js");
    await writeFile(join(root, "index.html"), "<!doctype html><main>host</main>", "utf8");
    await writeFile(
      lifecycle,
      "export function mount() { return 'mounted'; } export function unmount() {}",
      "utf8",
    );

    await build({
      root,
      logLevel: "silent",
      build: { outDir: "dist", sourcemap },
      plugins: [microApplication({ name: "test-application", entry: lifecycle })],
    });

    const manifest = JSON.parse(
      await readFile(join(root, "dist/micro-frame-manifest.json"), "utf8"),
    ) as { entry: string; chunks: Array<{ file: string; integrity: string }> };
    for (const chunk of manifest.chunks) {
      expect(chunk.integrity).toBe(`sha384-${createHash("sha384").update(await readFile(join(root, "dist", chunk.file))).digest("base64")}`);
    }
    const output = await import(`${pathToFileURL(join(root, "dist", manifest.entry)).href}?test`);
    expect(output.mount()).toBe("mounted");
    expect(output.unmount).toBeTypeOf("function");
  });

  it("supports native ESM library entries without requiring index.html", async () => {
    const root = await mkdtemp(join(tmpdir(), "micro-frame-library-plugin-"));
    directories.push(root);
    const lifecycle = join(root, "lifecycle.js");
    await writeFile(lifecycle, "import './shared.css'; export function mount() { return 'library'; } export function unmount() {}", "utf8");
    await writeFile(join(root, "shared.css"), ".shared { color: red; }", "utf8");
    await build({
      root,
      logLevel: "silent",
      build: { lib: { entry: lifecycle, formats: ["es"], fileName: "application" } },
      plugins: [microApplication({ name: "library-application", entry: lifecycle })],
    });
    const manifest = JSON.parse(await readFile(join(root, "dist/micro-frame-manifest.json"), "utf8")) as {
      entry: string; assets: Array<{ file: string; integrity: string }>; styles: Array<{ file: string; integrity: string }>;
    };
    const output = await import(`${pathToFileURL(join(root, "dist", manifest.entry)).href}?library`);
    expect(output.mount()).toBe("library");
    const css = manifest.assets.find((asset) => asset.file.endsWith(".css"));
    expect(css).toBeDefined();
    expect(css!.integrity).toBe(`sha384-${createHash("sha384").update(await readFile(join(root, "dist", css!.file))).digest("base64")}`);
    expect(manifest.styles).toEqual([css]);
  });

  it("preserves custom entries, output naming and strict export signatures", async () => {
    const root = await mkdtemp(join(tmpdir(), "micro-frame-custom-plugin-"));
    directories.push(root);
    const lifecycle = join(root, "lifecycle.js");
    await writeFile(lifecycle, "export function mount() { return 'custom'; } export function unmount() {}", "utf8");
    await build({
      root,
      logLevel: "silent",
      build: { rolldownOptions: { input: { orders: lifecycle }, preserveEntrySignatures: "strict", output: { entryFileNames: "custom/[name].mjs" } } },
      plugins: [microApplication({ name: "custom-application", entry: lifecycle })],
    });
    const manifest = JSON.parse(await readFile(join(root, "dist/micro-frame-manifest.json"), "utf8")) as { entry: string };
    expect(manifest.entry).toBe("custom/orders.mjs");
    const output = await import(`${pathToFileURL(join(root, "dist", manifest.entry)).href}?custom`);
    expect(output.mount()).toBe("custom");
    expect(output.unmount).toBeTypeOf("function");
  });

  it("matches a dot-relative lifecycle entry against the resolved application root", async () => {
    const root = await mkdtemp(join(tmpdir(), "micro-frame-relative-entry-"));
    directories.push(root);
    await writeFile(join(root, "index.html"), "<!doctype html><main>host</main>");
    await writeFile(join(root, "lifecycle.js"), "export function mount() { return 'relative'; } export function unmount() {}");
    await build({ root, logLevel: "silent", plugins: [microApplication({ name: "relative-entry", entry: "./lifecycle.js" })] });
    const manifest = JSON.parse(await readFile(join(root, "dist/micro-frame-manifest.json"), "utf8")) as { entry: string };
    const output = await import(`${pathToFileURL(join(root, "dist", manifest.entry)).href}?relative`);
    expect(output.mount()).toBe("relative");
    expect(output.unmount).toBeTypeOf("function");
  });

  it("distinguishes initially imported shared CSS from CSS belonging only to a lazy chunk", async () => {
    const root = await mkdtemp(join(tmpdir(), "micro-frame-initial-css-"));
    directories.push(root);
    const lifecycle = join(root, "lifecycle.js");
    await writeFile(join(root, "index.html"), "<!doctype html><main>host</main>");
    await writeFile(lifecycle, "import { label } from './shared.js'; import './entry.css'; export function mount() { return label; } export function load() { return import('./lazy.js'); }");
    await writeFile(join(root, "shared.js"), "import './shared.css'; export const label = 'shared';");
    await writeFile(join(root, "lazy.js"), "import { label } from './shared.js'; import './lazy.css'; export default label;");
    await writeFile(join(root, "shared.css"), ".shared-initial { color: red; }");
    await writeFile(join(root, "entry.css"), ".entry-initial { color: blue; }");
    await writeFile(join(root, "lazy.css"), ".lazy-only { color: green; }");
    await build({ root, logLevel: "silent", plugins: [microApplication({ name: "styled-application", entry: lifecycle })] });
    const manifest = JSON.parse(await readFile(join(root, "dist/micro-frame-manifest.json"), "utf8")) as {
      assets: Array<{ file: string; integrity: string }>; styles: Array<{ file: string; integrity: string }>;
    };
    expect(manifest.styles.length).toBeGreaterThan(0);
    const initial = (await Promise.all(manifest.styles.map((style) => readFile(join(root, "dist", style.file), "utf8")))).join("\n");
    const all = (await Promise.all(manifest.assets.filter((asset) => asset.file.endsWith(".css")).map((asset) => readFile(join(root, "dist", asset.file), "utf8")))).join("\n");
    expect(initial).toContain("shared-initial");
    expect(initial).toContain("entry-initial");
    expect(initial).not.toContain("lazy-only");
    expect(all).toContain("lazy-only");
    for (const style of manifest.styles) expect(style).toEqual(manifest.assets.find((asset) => asset.file === style.file));
  });
});

import { createHash } from "node:crypto";
import { expect, it } from "vitest";
import { applicationManifest } from "./application-manifest";
import type { WebpackAssetSource, WebpackChunk, WebpackCompilation } from "./webpack-ports";

it("marks only ordered initial styles for native entry loading while retaining lazy CSS integrity", () => {
  const content: Record<string, string> = {
    "entry.mjs": "export function mount() {}",
    "lazy.mjs": "export const ready = true;",
    "reset.css": "* { box-sizing: border-box }",
    "entry.css": ".root { color: blue }",
    "lazy.css": ".lazy { color: red }",
  };
  const assets = Object.fromEntries(Object.entries(content).map(([name, value]) => [name, {
    source: () => value, size: () => Buffer.byteLength(value),
  } satisfies WebpackAssetSource]));
  const lazy: WebpackChunk = { files: ["lazy.mjs", "lazy.css"] };
  const entry: WebpackChunk = { files: ["entry.mjs", "entry.css"], getAllAsyncChunks: () => [lazy] };
  const compilation: WebpackCompilation = {
    assets, chunks: [entry, lazy], entrypoints: new Map(), hooks: {}, fileDependencies: new Set(),
  };
  const manifest = applicationManifest(compilation, { name: "styles" }, "entry.mjs", "manifest.json", ["reset.css", "entry.css"]);
  expect(manifest.styles?.map((style) => style.file)).toEqual(["reset.css", "entry.css"]);
  expect(manifest.styles?.some((style) => style.file === "lazy.css")).toBe(false);
  expect(manifest.assets.map((asset) => asset.file)).toEqual(["entry.css", "lazy.css", "reset.css"]);
  expect(manifest.chunks.find((chunk) => chunk.entry)?.dynamicImports).toEqual(["lazy.mjs"]);
  for (const style of manifest.styles ?? []) {
    expect(style.integrity).toBe(`sha384-${createHash("sha384").update(content[style.file]!).digest("base64")}`);
  }
});

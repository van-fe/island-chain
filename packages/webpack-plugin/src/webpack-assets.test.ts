import { createHash } from "node:crypto";
import { expect, it } from "vitest";
import { assetBytes } from "./webpack-assets";
import { resourceIntegrity } from "./application-manifest";
import type { WebpackAssetSource, WebpackCompilation } from "./webpack-ports";

function compilationWith(source: WebpackAssetSource): WebpackCompilation {
  return { assets: {}, hooks: {}, chunks: [], entrypoints: new Map(), fileDependencies: new Set(), getAsset: (name) => ({ name, source }) };
}

it("hashes Webpack 4 ArrayBuffer assets as their exact binary bytes", () => {
  const expected = Buffer.from([0, 255, 65, 128, 10]);
  const content = new Uint8Array(expected).buffer;
  const compilation = compilationWith({ source: () => content, size: () => content.byteLength });
  expect(assetBytes(compilation, "binary.svg")).toEqual(expected);
  expect(resourceIntegrity(compilation, "binary.svg")).toBe(`sha384-${createHash("sha384").update(expected).digest("base64")}`);
});

it("keeps only the source view's byte range when its backing buffer contains other data", () => {
  const content = new Uint8Array([255, 65, 66, 128]).subarray(1, 3);
  const compilation = compilationWith({ source: () => content, size: () => content.byteLength });
  expect(assetBytes(compilation, "part.bin")).toEqual(Buffer.from("AB"));
  expect(resourceIntegrity(compilation, "part.bin")).toBe(`sha384-${createHash("sha384").update("AB").digest("base64")}`);
});

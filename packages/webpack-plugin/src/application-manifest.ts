import { createHash } from "node:crypto";
import type { ApplicationResourceManifest, SharedDependencyRequirements } from "@island-chain/contracts";
import { assetBytes, assetNames } from "./webpack-assets";
import { asynchronousChunks, initialChunks, javascriptFiles } from "./chunk-graph";
import type { WebpackCompilation } from "./webpack-ports";

export function resourceIntegrity(compilation: WebpackCompilation, file: string): string {
  return `sha384-${createHash("sha384").update(assetBytes(compilation, file)).digest("base64")}`;
}

export function applicationManifest(
  compilation: WebpackCompilation,
  options: { name: string; sharedDependencies?: SharedDependencyRequirements },
  entry: string,
  manifestFile: string,
  initialStyles: readonly string[],
): ApplicationResourceManifest {
  const chunks = [...compilation.chunks];
  const chunkFiles = new Set(javascriptFiles(chunks));
  return {
    schemaVersion: 2, application: options.name, entry,
    chunks: chunks.flatMap((chunk) => javascriptFiles([chunk]).map((file) => ({
      file, entry: file === entry, integrity: resourceIntegrity(compilation, file),
      imports: javascriptFiles(initialChunks(chunk)).filter((name) => name !== file).sort(),
      dynamicImports: javascriptFiles(asynchronousChunks(chunk)).sort(),
    }))).sort((a, b) => a.file.localeCompare(b.file)),
    assets: assetNames(compilation).filter((name) => name !== manifestFile && !chunkFiles.has(name))
      .map((file) => ({ file, integrity: resourceIntegrity(compilation, file) })).sort((a, b) => a.file.localeCompare(b.file)),
    sharedDependencies: options.sharedDependencies,
    styles: initialStyles.map((file) => ({ file, integrity: resourceIntegrity(compilation, file) })),
  };
}

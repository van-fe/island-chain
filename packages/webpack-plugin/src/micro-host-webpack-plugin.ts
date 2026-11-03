import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import type { WebpackCompiler } from "./webpack-ports";
import { emitAsset, tapAssets } from "./webpack-assets";

export interface MicroHostWebpackOptions {
  readonly bootstrapFile?: string;
  readonly realmDocumentFile?: string;
}
/** Emits an external bootstrap module; pass its public URL to createRuntime({ bootstrapUrl }). */
export class MicroHostWebpackPlugin {
  constructor(private readonly options: MicroHostWebpackOptions = {}) {}
  apply(compiler: WebpackCompiler): void {
    tapAssets(compiler, "MicroHostWebpackPlugin", "additional", async (compilation) => {
      emitAsset(compiler, compilation, this.options.realmDocumentFile ?? "__micro_frame__/realm.html",
        '<!doctype html><html><head><meta charset="utf-8"><title>IslandChain Realm</title></head><body></body></html>',
      );
      const file = createRequire(import.meta.url).resolve("@island-chain/realm-host/realm-bootstrap");
      const filename = this.options.bootstrapFile ?? "realm-bootstrap.js";
      compilation.fileDependencies.add(file);
      compilation.fileDependencies.add(`${file}.map`);
      // Preserve the prebuilt native module, including its top-level await.
      emitAsset(compiler, compilation, filename, await readFile(file), { minimized: true, javascriptModule: true });
      const mapFilename = filename.replace(/[^/]+$/, "realm-bootstrap.js.map");
      emitAsset(compiler, compilation, mapFilename, await readFile(`${file}.map`));
    });
  }
}

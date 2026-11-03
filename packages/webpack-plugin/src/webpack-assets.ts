import type { WebpackAssetSource, WebpackCompilation, WebpackCompiler } from "./webpack-ports";

/** Webpack 4's emit hook only needs this webpack-sources-compatible immutable asset contract. */
class EmittedSource implements WebpackAssetSource {
  private readonly bytes: Buffer;
  constructor(content: string | Buffer) { this.bytes = Buffer.isBuffer(content) ? content : Buffer.from(content); }
  source(): Buffer { return this.bytes; }
  buffer(): Buffer { return this.bytes; }
  size(): number { return this.bytes.byteLength; }
  map(): null { return null; }
  sourceAndMap(): { source: Buffer; map: null } { return { source: this.bytes, map: null }; }
  updateHash(hash: { update(content: Buffer): unknown }): void { hash.update(this.bytes); }
}

export function tapAssets(
  compiler: WebpackCompiler,
  name: string,
  phase: "additional" | "report",
  action: (compilation: WebpackCompilation) => void | Promise<void>,
): void {
  const legacyCompilations = new WeakSet<WebpackCompilation>();
  compiler.hooks.thisCompilation.tap(name, (compilation) => {
    const hook = compilation.hooks.processAssets;
    if (hook) {
      // compiler.webpack was added after Webpack 5.0. Read the actual
      // compilation's public stage constants instead of another installed peer.
      const constructor: unknown = Reflect.get(compilation, "constructor");
      const key = phase === "report" ? "PROCESS_ASSETS_STAGE_REPORT" : "PROCESS_ASSETS_STAGE_ADDITIONAL";
      const stage: unknown = typeof constructor === "function" ? Reflect.get(constructor, key) : undefined;
      if (typeof stage !== "number") throw new Error("The installed Webpack compilation does not expose its asset-processing stages.");
      hook.tapPromise({ name, stage }, async () => { await action(compilation); });
    } else legacyCompilations.add(compilation);
  });
  // Webpack 4 has no processAssets. Emit after its optimizers so the native
  // external bootstrap is never parsed/minified as part of a classic bundle.
  compiler.hooks.emit.tapPromise({ name, stage: phase === "report" ? 10_000 : 0 }, async (compilation) => {
    if (legacyCompilations.has(compilation)) await action(compilation);
  });
}

export function assetBytes(compilation: WebpackCompilation, name: string): Buffer {
  const source = compilation.getAsset?.(name)?.source ?? compilation.assets[name];
  if (!source) throw new Error(`Webpack did not emit resource ${name}.`);
  const buffer = source.buffer?.();
  if (buffer) return buffer;
  const content = source.source();
  if (typeof content === "string") return Buffer.from(content);
  if (ArrayBuffer.isView(content)) return Buffer.from(content.buffer, content.byteOffset, content.byteLength);
  return Buffer.from(content);
}

export function assetNames(compilation: WebpackCompilation): string[] {
  return compilation.getAssets?.().map((asset) => asset.name) ?? Object.keys(compilation.assets);
}

export function emitAsset(
  compiler: WebpackCompiler,
  compilation: WebpackCompilation,
  name: string,
  content: string | Buffer,
  info?: { minimized?: boolean; javascriptModule?: boolean },
): void {
  const source = compiler.webpack ? new compiler.webpack.sources.RawSource(content) : new EmittedSource(content);
  if (compilation.emitAsset) compilation.emitAsset(name, source, info);
  else compilation.assets[name] = source;
}

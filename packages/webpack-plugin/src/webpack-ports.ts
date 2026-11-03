/** The public compiler operations shared by Webpack 4 and 5; no concrete compiler singleton is imported. */
export interface WebpackAssetSource {
  source(): string | Uint8Array | ArrayBuffer;
  buffer?(): Buffer;
  size(): number;
}

interface TapOptions { name: string; stage?: number }
interface SyncHook<Argument> { tap(name: string, callback: (argument: Argument) => void): unknown }
interface AsyncHook<Argument> { tapPromise(options: string | TapOptions, callback: (argument: Argument) => Promise<void>): unknown }

export interface WebpackChunkGroup {
  readonly chunks: Iterable<WebpackChunk>;
  readonly childrenIterable?: Iterable<WebpackChunkGroup>;
  isInitial?(): boolean;
}

export interface WebpackChunk {
  readonly files: Iterable<string>;
  readonly groupsIterable?: Iterable<WebpackChunkGroup>;
  getAllInitialChunks?(): Iterable<WebpackChunk>;
  getAllAsyncChunks?(): Iterable<WebpackChunk>;
  hasEntryModule?(): boolean;
}

export interface WebpackEntrypoint extends WebpackChunkGroup {
  getEntrypointChunk?(): WebpackChunk;
  getFiles?(): string[];
}

export interface WebpackCompilation {
  readonly errors?: readonly unknown[];
  readonly hooks: { readonly processAssets?: AsyncHook<unknown>; readonly childCompiler?: SyncHook<WebpackCompiler> };
  readonly assets: Record<string, WebpackAssetSource>;
  readonly chunks: Iterable<WebpackChunk>;
  readonly entrypoints: ReadonlyMap<string, WebpackEntrypoint>;
  readonly fileDependencies: { add(file: string): unknown };
  getAsset?(name: string): { readonly name: string; readonly source: WebpackAssetSource } | undefined;
  getAssets?(): Array<{ readonly name: string; readonly source: WebpackAssetSource }>;
  emitAsset?(name: string, source: WebpackAssetSource, info?: object): void;
}

export interface WebpackCompiler {
  readonly options: {
    readonly output?: {
      module?: boolean;
      iife?: boolean;
      readonly library?: unknown;
      readonly libraryTarget?: string;
      readonly publicPath?: unknown;
    };
  };
  readonly hooks: {
    readonly thisCompilation: SyncHook<WebpackCompilation>;
    readonly emit: AsyncHook<WebpackCompilation>;
    readonly beforeCompile?: SyncHook<unknown>;
  };
  readonly webpack?: {
    readonly Compilation: {
      readonly PROCESS_ASSETS_STAGE_ADDITIONAL: number;
      readonly PROCESS_ASSETS_STAGE_REPORT: number;
    };
    readonly sources: { readonly RawSource: new (content: string | Buffer) => WebpackAssetSource };
  };
}

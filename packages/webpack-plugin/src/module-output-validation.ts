import { initSync, parse } from "es-module-lexer";
import { assetBytes } from "./webpack-assets";
import type { WebpackCompilation } from "./webpack-ports";

export class UnsupportedWebpackModuleOutputError extends Error {
  readonly code = "MICRO_WEBPACK_MODULE_EXPORTS_UNSUPPORTED";
  constructor(entry: string, cause?: unknown) {
    super(`[MICRO_WEBPACK_MODULE_EXPORTS_UNSUPPORTED] ${entry} has no native ESM lifecycle exports. Use format: 'classic' with a browser-global library and HTML Entry, or a compiler that implements native module libraries.`, { cause });
    this.name = "UnsupportedWebpackModuleOutputError";
  }
}

/** Validate emitted exports rather than trusting a compiler's experimental output-module flag. */
export function assertNativeLifecycleExports(compilation: WebpackCompilation, entry: string): void {
  initSync();
  let names: Set<string>;
  try { names = new Set(parse(assetBytes(compilation, entry).toString("utf8"), entry)[1].map((item) => item.n)); }
  catch (error) { throw new UnsupportedWebpackModuleOutputError(entry, error); }
  if (!names.has("default") && !(names.has("mount") && names.has("unmount"))) {
    throw new UnsupportedWebpackModuleOutputError(entry);
  }
}

import { posix } from "node:path";
import type { WebpackCompiler, WebpackEntrypoint } from "./webpack-ports";
import { entrypointFiles } from "./chunk-graph";

function libraryName(value: unknown): string | undefined {
  if (typeof value === "string") return value;
  if (Array.isArray(value) && value.every((part) => typeof part === "string")) return value.join(".");
  if (value && typeof value === "object" && "root" in value) return libraryName(value.root);
  return undefined;
}

export function assertClassicLibrary(compiler: WebpackCompiler, globalName: string | undefined): void {
  if (!globalName?.trim()) throw new Error("Classic micro applications require an explicit globalName.");
  const output = compiler.options.output;
  if (output?.module) throw new Error("Classic HTML Entry output requires output.module to be false.");
  const library = output?.library;
  const namedLibrary = library && typeof library === "object" && !Array.isArray(library) && "name" in library ? library.name : library;
  const type = library && typeof library === "object" && "type" in library ? library.type : output?.libraryTarget ?? "var";
  if (!["var", "window", "self", "this", "umd", "assign", "assign-properties"].includes(String(type)) || libraryName(namedLibrary) !== globalName) {
    throw new Error("Classic micro applications require a browser-global output.library matching globalName (for example library: globalName, libraryTarget: 'var').");
  }
}

function attribute(value: string): string {
  return value.replaceAll("&", "&amp;").replaceAll('"', "&quot;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}

export function classicHtml(
  compiler: WebpackCompiler,
  entrypoint: WebpackEntrypoint,
  htmlFile: string,
  integrity: (file: string) => string,
): string {
  const publicPath = compiler.options.output?.publicPath;
  if (publicPath !== undefined && typeof publicPath !== "string") throw new Error("Generated classic HTML requires a string output.publicPath.");
  const url = (file: string) => attribute(publicPath && publicPath !== "auto" ? `${publicPath}${file}` : posix.relative(posix.dirname(htmlFile), file));
  const files = entrypointFiles(entrypoint);
  const styles = files.filter((file) => /\.css$/.test(file)).map((file) => `<link rel="stylesheet" href="${url(file)}" integrity="${integrity(file)}" crossorigin="anonymous">`).join("");
  const scripts = files.filter((file) => /\.[cm]?js$/.test(file)).map((file) => `<script defer src="${url(file)}" integrity="${integrity(file)}" crossorigin="anonymous"></script>`).join("");
  return `<!doctype html><html><head><meta charset="utf-8">${styles}</head><body>${scripts}</body></html>`;
}

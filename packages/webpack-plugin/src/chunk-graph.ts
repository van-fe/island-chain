import type { WebpackChunk, WebpackChunkGroup, WebpackCompilation, WebpackEntrypoint } from "./webpack-ports";

export const javascriptFiles = (chunks: Iterable<WebpackChunk>): string[] => [...new Set(
  [...chunks].flatMap((chunk) => [...chunk.files].filter((file) => /\.[cm]?js$/.test(file))),
)];

export function entrypointOf(compilation: WebpackCompilation, entryName: string): WebpackEntrypoint {
  const entrypoint = compilation.entrypoints.get(entryName);
  if (!entrypoint) throw new Error(`Micro application entrypoint ${entryName} was not emitted.`);
  return entrypoint;
}

export function entryFile(entrypoint: WebpackEntrypoint): string {
  const chunks = [...entrypoint.chunks];
  const entry = entrypoint.getEntrypointChunk?.() ?? chunks.find((chunk) => chunk.hasEntryModule?.()) ?? chunks.at(-1);
  const file = entry && javascriptFiles([entry])[0];
  if (!file) throw new Error("Micro application entry has no JavaScript output.");
  return file;
}

export function entrypointFiles(entrypoint: WebpackEntrypoint): string[] {
  return [...new Set(entrypoint.getFiles?.() ?? [...entrypoint.chunks].flatMap((chunk) => [...chunk.files]))];
}

export function initialChunks(chunk: WebpackChunk): Iterable<WebpackChunk> {
  if (chunk.getAllInitialChunks) return chunk.getAllInitialChunks();
  return new Set([...chunk.groupsIterable ?? []].filter((group) => group.isInitial?.()).flatMap((group) => [...group.chunks]));
}

export function asynchronousChunks(chunk: WebpackChunk): Iterable<WebpackChunk> {
  if (chunk.getAllAsyncChunks) return chunk.getAllAsyncChunks();
  const pending = [...chunk.groupsIterable ?? []].flatMap((group) => [...group.childrenIterable ?? []]);
  const visited = new Set<WebpackChunkGroup>();
  const chunks = new Set<WebpackChunk>();
  for (const group of pending) {
    if (visited.has(group)) continue;
    visited.add(group);
    for (const child of group.chunks) chunks.add(child);
    pending.push(...group.childrenIterable ?? []);
  }
  return chunks;
}

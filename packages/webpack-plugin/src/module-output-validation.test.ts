import { expect, it } from "vitest";
import { assertNativeLifecycleExports, UnsupportedWebpackModuleOutputError } from "./module-output-validation";
import type { WebpackCompilation } from "./webpack-ports";

function compilation(source: string): WebpackCompilation {
  return { assets: { "entry.mjs": { source: () => source, size: () => source.length } }, hooks: {}, chunks: [], entrypoints: new Map(), fileDependencies: new Set() };
}

it("accepts real native named/default lifecycle exports", () => {
  expect(() => assertNativeLifecycleExports(compilation("function m() {} function u() {} export { m as mount, u as unmount };"), "entry.mjs")).not.toThrow();
  expect(() => assertNativeLifecycleExports(compilation("export default { mount() {}, unmount() {} };"), "entry.mjs")).not.toThrow();
});

it.each([
  "var app = { mount() {}, unmount() {} };",
  "const text = 'export function mount() {}'; import('./lazy.js');",
  "// export { mount, unmount }\nexport const unrelated = true;",
])("rejects a non-lifecycle or classic artifact instead of labelling it a native module: %s", (source) => {
  expect(() => assertNativeLifecycleExports(compilation(source), "entry.mjs")).toThrow(UnsupportedWebpackModuleOutputError);
  expect(() => assertNativeLifecycleExports(compilation(source), "entry.mjs")).toThrow("format: 'classic'");
});

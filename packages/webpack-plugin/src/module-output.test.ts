import webpack from "webpack";
import { expect, it } from "vitest";
import { MicroApplicationWebpackPlugin } from "./micro-application-webpack-plugin";
import { normalizeCommonJsChild } from "./child-output";
import type { WebpackCompiler } from "./webpack-ports";

it.each([undefined, false, true])("preserves the native parent IIFE choice %s", async (iife) => {
  const compiler = webpack({
    mode: "none", experiments: { outputModule: true },
    output: { module: true, library: { type: "module" }, ...(iife === undefined ? {} : { iife }) },
    plugins: [new MicroApplicationWebpackPlugin({ name: "module-options" })],
  });
  try { expect(compiler.options.output.iife).toBe(iife ?? false); }
  finally { await new Promise<void>((resolve, reject) => compiler.close((error) => { if (error) reject(error); else resolve(); })); }
});

it("separates a declared CommonJS child from inherited native-module output defaults", () => {
  const output = { module: true, iife: false, library: { type: "commonjs2" } };
  normalizeCommonJsChild({ options: { output } } as WebpackCompiler);
  expect(output).toEqual({ module: false, iife: true, library: { type: "commonjs2" } });
  const native = { module: true, iife: false, library: { type: "module" } };
  normalizeCommonJsChild({ options: { output: native } } as WebpackCompiler);
  expect(native).toEqual({ module: true, iife: false, library: { type: "module" } });
});

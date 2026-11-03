import type { WebpackCompiler } from "./webpack-ports";

/** A CommonJS child must not inherit the native parent module's output wrapper defaults. */
export function normalizeCommonJsChild(compiler: WebpackCompiler): void {
  const output = compiler.options.output;
  if (!output?.module) return;
  const library = output.library;
  const type = library && typeof library === "object" && "type" in library ? library.type : output.libraryTarget;
  if (["commonjs", "commonjs2", "commonjs-module", "commonjs-static", "node-commonjs"].includes(String(type))) {
    output.module = false;
    output.iife = true;
  }
}

export function configureNativeChildOutputs(compiler: WebpackCompiler): void {
  compiler.hooks.thisCompilation.tap("MicroApplicationWebpackPlugin:child-output", (compilation) => {
    compilation.hooks.childCompiler?.tap("MicroApplicationWebpackPlugin:child-output", (child) => {
      child.hooks.beforeCompile?.tap("MicroApplicationWebpackPlugin:child-output", () => normalizeCommonJsChild(child));
    });
  });
}

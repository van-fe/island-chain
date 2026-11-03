import type { SharedDependencyRequirements } from "@island-chain/contracts";
import { applicationManifest, resourceIntegrity } from "./application-manifest";
import { entryFile, entrypointFiles, entrypointOf } from "./chunk-graph";
import { assertClassicLibrary, classicHtml } from "./classic-html";
import { assetNames, emitAsset, tapAssets } from "./webpack-assets";
import type { WebpackCompiler } from "./webpack-ports";
import { configureNativeChildOutputs } from "./child-output";
import { assertNativeLifecycleExports } from "./module-output-validation";

export interface MicroApplicationWebpackOptions {
  readonly name: string;
  readonly entryName?: string;
  readonly manifestFile?: string;
  readonly sharedDependencies?: SharedDependencyRequirements;
  /** Native ESM is the default. Classic output exposes browser-global lifecycles through an HTML Entry. */
  readonly format?: "module" | "classic";
  readonly globalName?: string;
  /** Generated only for classic output. Disable when an existing HTML plugin owns the entry page. */
  readonly htmlFile?: string | false;
}
export class MicroApplicationWebpackPlugin {
  constructor(private readonly options: MicroApplicationWebpackOptions) {
    if (!options.name.trim()) throw new TypeError("Application name is required.");
  }
  apply(compiler: WebpackCompiler): void {
    const format = this.options.format ?? "module";
    if (format === "classic") assertClassicLibrary(compiler, this.options.globalName);
    else {
      const output = compiler.options.output;
      const library = output?.library;
      if (!output?.module || !library || typeof library !== "object" || !("type" in library) || library.type !== "module") {
        throw new Error("Native ESM micro applications require output.module and output.library.type = module. Enable experiments.outputModule when required by the selected Webpack version. Use format: 'classic' for browser-global HTML Entry output.");
      }
      configureNativeChildOutputs(compiler);
    }
    tapAssets(compiler, "MicroApplicationWebpackPlugin", "report", (compilation) => {
      if (compilation.errors?.length) return;
      const entrypoint = entrypointOf(compilation, this.options.entryName ?? "micro-entry");
      const entry = entryFile(entrypoint);
      if (format === "module") assertNativeLifecycleExports(compilation, entry);
      if (format === "classic" && this.options.htmlFile !== false) {
        const htmlFile = this.options.htmlFile ?? "index.html";
        if (assetNames(compilation).includes(htmlFile)) throw new Error(`Classic HTML ${htmlFile} already exists; set htmlFile: false when another HTML plugin owns it.`);
        emitAsset(compiler, compilation, htmlFile, classicHtml(compiler, entrypoint, htmlFile, (file) => resourceIntegrity(compilation, file)), { minimized: true });
      }
      const manifestFile = this.options.manifestFile ?? "micro-frame-manifest.json";
      const initialStyles = entrypointFiles(entrypoint).filter((file) => /\.css$/.test(file));
      const manifest = applicationManifest(compilation, this.options, entry, manifestFile, initialStyles);
      emitAsset(compiler, compilation, manifestFile, JSON.stringify(manifest, null, 2) + "\n");
    });
  }
}

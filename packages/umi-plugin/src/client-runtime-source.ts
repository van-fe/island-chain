import template from "./client-runtime.ts.tpl?raw";
import bridgeTemplate from "./client-bridge.ts.tpl?raw";

export interface UmiPluginOptions {
  globalName?: string;
  standalone?: boolean;
}

/** Umi resolves the generated history/plugin modules and React renderer at application build time. */
export function createClientRuntimeSource(options: UmiPluginOptions, defaultHistory: unknown): string {
  return template.replace("__STANDALONE_RENDER__", options.standalone ? "return oldRender();" : "return undefined;")
    .replace("__DEFAULT_HISTORY__", JSON.stringify(defaultHistory ?? { type: "browser" }));
}

export function createClientBridgeSource(): string { return bridgeTemplate; }

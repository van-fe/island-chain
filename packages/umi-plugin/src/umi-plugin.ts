import type { IApi } from "umi";
import { createClientBridgeSource, createClientRuntimeSource, type UmiPluginOptions } from "./client-runtime-source";
import { writeRendererFacade } from "./renderer-facade";
import { createUmiPluginSchema } from "./plugin-config";
import { createUmiToolchain } from "./umi-toolchain";

/** Preserves Umi's generated router, models and renderer inside the application's iframe Realm. */
export default function umiPlugin(api: IApi): void {
  const toolchain = createUmiToolchain(api.cwd);
  api.describe({
    key: "islandChain",
    config: {
      schema: createUmiPluginSchema,
    },
    enableBy: api.EnableBy.config,
  });
  api.addRuntimePluginKey(() => ["islandChain"]);
  api.modifyRendererPath((original) => writeRendererFacade(api, original, toolchain));
  api.addRuntimePlugin(() => "../plugin-island-chain/runtime");
  api.addEntryImportsAhead(() => ({ source: "./plugin-island-chain/bridge", specifier: "{ bridge as islandChainBridge }" }));
  api.addEntryCodeAhead(() => `Reflect.set(window, ${JSON.stringify((api.config.islandChain as Partial<UmiPluginOptions>).globalName ?? "islandChainApp")}, islandChainBridge.lifecycle);`);
  api.onGenerateFiles(() => {
    const configured = api.config.islandChain as Partial<UmiPluginOptions>;
    const options = { globalName: configured.globalName ?? "islandChainApp", standalone: configured.standalone ?? false };
    api.writeTmpFile({ noPluginDir: true, path: "plugin-island-chain/runtime.tsx", content: createClientRuntimeSource(options, api.config.history) });
    api.writeTmpFile({ noPluginDir: true, path: "plugin-island-chain/bridge.tsx", content: createClientBridgeSource() });
    api.writeTmpFile({ noPluginDir: true, path: "plugin-island-chain/index.ts", content: "export { getMicroAppProps, useMicroAppProps } from './bridge';" });
  });
}

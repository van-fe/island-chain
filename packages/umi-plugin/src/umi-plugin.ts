import type { IApi } from "umi";
import { createClientBridgeSource, createClientRuntimeSource, type UmiPluginOptions } from "./client-runtime-source";
import { writeRendererFacade } from "./renderer-facade";

/** Preserves Umi's generated router, models and renderer inside the application's iframe Realm. */
export default function umiPlugin(api: IApi): void {
  api.describe({
    key: "islandChain",
    config: {
      schema: ({ zod }) => zod.object({
        globalName: zod.string().regex(/^[A-Za-z_$][\w$]*$/, "islandChain.globalName must be a simple identifier without dots.").optional(),
        standalone: zod.boolean().optional(),
      }),
    },
    enableBy: api.EnableBy.config,
  });
  api.addRuntimePluginKey(() => ["islandChain"]);
  api.modifyRendererPath((original) => writeRendererFacade(api, original));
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

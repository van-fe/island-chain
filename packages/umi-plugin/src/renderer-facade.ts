import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { IApi } from "umi";
import type { UmiToolchain } from "./umi-toolchain";

/** Wrap only Umi's synchronous renderer call, so no host Document override survives an await. */
export async function writeRendererFacade(api: IApi, original: string, toolchain: UmiToolchain): Promise<string> {
  const index = join(original, "dist/index.js");
  const members = await toolchain.parseExports({ content: await readFile(index, "utf8"), path: index });
  if (!members.includes("renderClient") || !members.includes("__getRoot")) {
    throw new Error(`Umi ${toolchain.version} does not expose the supported renderClient/__getRoot renderer contract.`);
  }
  const prefix = "plugin-island-chain/renderer";
  const write = (path: string, content: string) => api.writeTmpFile({ noPluginDir: true, path: `${prefix}/${path}`, content });
  write("package.json", JSON.stringify({ type: "module", main: "dist/index.js", types: "dist/index.d.ts" }));
  write("dist/index.js", `export { ${members.filter((member) => member !== "renderClient").join(", ")} } from ${JSON.stringify(index)};\nexport { renderClient } from './browser.js';`);
  write("dist/index.d.ts", `export * from ${JSON.stringify(join(original, "dist/index"))};`);
  write("dist/server.js", `export * from ${JSON.stringify(join(original, "dist/server.js"))};`);
  write("dist/browser.js", `import { renderClient as originalRenderClient } from ${JSON.stringify(join(original, "dist/browser.js"))};
import { createRootWithOwnedDocumentListeners } from '@island-chain/umi-plugin/runtime';
import { bridge } from '../../bridge';
export * from ${JSON.stringify(join(original, "dist/browser.js"))};
export function renderClient(options) {
  ${api.config.islandChain?.standalone ? "" : "if (!bridge.canRender()) return undefined;"}
  if (options.components) return originalRenderClient(options);
  const container = options.rootElement || document.getElementById('root');
  const owned = createRootWithOwnedDocumentListeners(container, () => originalRenderClient(options));
  bridge.ownDocumentListeners(owned.release);
  return owned.root;
}`);
  return join(api.paths.absTmpPath, prefix);
}

import assert from "node:assert/strict";
import { mkdir, readFile, realpath, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import ts from "typescript";

/** Type-check the copied public declarations against the consumer's selected builder peer. */
export async function checkConsumerTypes({ root, tool, version }) {
  const directory = resolve(root, "type-consumer");
  await mkdir(directory, { recursive: true });
  const plugin = `@island-chain/${tool}-plugin`;
  const source = tool === "vite" ? `import type { Plugin, UserConfig } from 'vite';
import { microApplication, microHost } from '${plugin}';
const plugins: Plugin[] = [microApplication({ name: 'consumer', entry: 'src/lifecycle.ts' }), microHost()];
const config: UserConfig = { plugins };
void config;
` : `import type { Compiler, Configuration } from 'webpack';
import { MicroApplicationWebpackPlugin, MicroHostWebpackPlugin } from '${plugin}';
const application = new MicroApplicationWebpackPlugin({ name: 'consumer', format: '${version.startsWith("4.") ? "classic" : "module"}' });
const host = new MicroHostWebpackPlugin();
const config: Configuration = { plugins: [application, host] };
function acceptRealCompiler(compiler: Compiler) { application.apply(compiler); host.apply(compiler); }
void config;
void acceptRealCompiler;
`;
  const input = resolve(directory, "consumer.mts");
  await writeFile(input, source);
  const configPath = resolve(directory, "tsconfig.json");
  await writeFile(configPath, JSON.stringify({
    compilerOptions: {
      target: "ES2022", module: "ESNext", moduleResolution: "Bundler",
      // TS 6's DOM URLPattern and the repository's Node 24 declarations conflict.
      // Consumer statements remain strict, including real Compiler -> apply checks.
      lib: ["ES2022", "DOM"], types: ["node"], strict: true, skipLibCheck: true, noEmit: true,
    },
    files: ["consumer.mts"],
  }, null, 2));
  const config = ts.getParsedCommandLineOfConfigFile(configPath, {}, {
    ...ts.sys, onUnRecoverableConfigFileDiagnostic: (diagnostic) => { throw new Error(ts.flattenDiagnosticMessageText(diagnostic.messageText, "\n")); },
  });
  assert.ok(config, "Consumer TypeScript configuration must parse");
  const program = ts.createProgram(config.fileNames, config.options);
  const diagnostics = ts.getPreEmitDiagnostics(program);
  if (diagnostics.length) throw new Error(ts.formatDiagnosticsWithColorAndContext(diagnostics, {
    getCurrentDirectory: () => root, getCanonicalFileName: (file) => file, getNewLine: () => "\n",
  }));
  const peer = ts.resolveModuleName(tool, input, config.options, ts.sys).resolvedModule;
  assert.ok(peer, "The actual builder peer declarations must resolve");
  if (tool === "webpack" && version.startsWith("4.")) {
    const legacy = JSON.parse(await readFile(resolve(root, "node_modules/@types/webpack/package.json"), "utf8"));
    assert.equal(legacy.version, "4.41.40");
    assert.equal(await realpath(peer.resolvedFileName), await realpath(resolve(root, "node_modules/@types/webpack/index.d.ts")));
  } else {
    assert.equal(peer.packageId?.version, version, "Declarations must belong to the selected builder version");
    if (tool === "webpack") assert.ok(program.getSourceFiles().every((file) => !file.fileName.includes("/@types/webpack/")), "Webpack 5 must use its own declarations instead of @types/webpack 4");
  }
  const resolvedPlugin = ts.resolveModuleName(plugin, input, config.options, ts.sys).resolvedModule;
  assert.equal(resolvedPlugin?.resolvedFileName, resolve(root, "node_modules", plugin, "dist/index.d.ts"));
  assert.ok(program.getSourceFiles().every((file) => !file.fileName.includes(`/packages/${tool}-plugin/src/`)), "Consumer must never type-check workspace plugin source");
  return {
    compiler: ts.version, strict: true, skipLibCheck: true, moduleResolution: "Bundler", peer: version, declarations: true,
    declarationLibraryBaseline: "TS6 lib.dom URLPattern conflicts with the pinned @types/node 24.3.0; consumer assignments and compiler arguments are fully checked.",
  };
}

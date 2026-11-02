import assert from "node:assert/strict";
import { cp, mkdir, readFile, realpath, rm, symlink, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const root = fileURLToPath(new URL("../", import.meta.url));
const output = resolve(root, ".artifacts/react-consumers");
const consumers = [
  { major: 17, example: "react17-app", react: "17.0.2", reactTypes: "17.0.93", domTypes: "17.0.26", legacy: true },
  { major: 18, example: "react18-app", react: "18.3.1", reactTypes: "18.3.27", domTypes: "18.3.7", legacy: false },
  { major: 19, example: "react-app", react: "19.2.8", reactTypes: "19.2.18", domTypes: "19.2.5", legacy: false },
];

// Copy the packaged surface instead of symlinking workspace packages: TypeScript must
// resolve framework peers from this consumer, never the adapter's development dependencies.
await rm(output, { recursive: true, force: true });
for (const consumer of consumers) {
  const directory = resolve(output, `react${consumer.major}`);
  const modules = resolve(directory, "node_modules");
  const example = resolve(root, "examples", consumer.example);
  await mkdir(modules, { recursive: true });
  await writeFile(resolve(directory, "package.json"), JSON.stringify({ private: true, type: "module" }));
  for (const name of ["adapter-react", "contracts"]) {
    const source = resolve(root, "packages", name);
    const destination = resolve(modules, "@island-chain", name);
    await mkdir(destination, { recursive: true });
    await cp(resolve(source, "package.json"), resolve(destination, "package.json"));
    await cp(resolve(source, "dist"), resolve(destination, "dist"), { recursive: true });
  }
  for (const [name, expected] of [
    ["react", consumer.react], ["react-dom", consumer.react],
    ["@types/react", consumer.reactTypes], ["@types/react-dom", consumer.domTypes],
  ]) {
    const source = resolve(example, "node_modules", name);
    const manifest = JSON.parse(await readFile(resolve(source, "package.json"), "utf8"));
    assert.equal(manifest.version, expected, `${consumer.example} ${name} must use its pinned consumer version`);
    const destination = resolve(modules, name);
    await mkdir(dirname(destination), { recursive: true });
    await symlink(await realpath(source), destination, "dir");
  }

  const adapterImport = consumer.legacy ? "@island-chain/adapter-react/legacy" : "@island-chain/adapter-react";
  const factory = consumer.legacy ? "createLegacyReactLifecycle" : "createReactLifecycle";
  const source = `import { createElement, useState } from "react";
import { ${factory} } from "${adapterImport}";
import { createRootWithOwnedDocumentListeners } from "@island-chain/adapter-react/renderer";
import type { AppLifecycle } from "@island-chain/contracts";

interface Props { title: string }
function App({ title }: Props) {
  const [count, setCount] = useState(0);
  return <button onClick={() => setCount(count + 1)}>{title}: {count}</button>;
}
const lifecycle: AppLifecycle<Props> = ${factory}<Props>({
  render: (props) => createElement(App, props),
  ${consumer.legacy ? "" : `rootOptions: { identifierPrefix: "consumer-${consumer.major}", onRecoverableError: (error) => { void error; } },
  hydrationOptions: { identifierPrefix: "consumer-${consumer.major}", onUncaughtError: (error, info) => { void error; void info.componentStack; } },`}
});
void lifecycle;
const owned = createRootWithOwnedDocumentListeners(document.createElement("div"), () => ({ ready: true }));
owned.root.ready satisfies boolean;
owned.release();
`;
  const input = resolve(directory, "consumer.tsx");
  await writeFile(input, source);
  const configPath = resolve(directory, "tsconfig.json");
  await writeFile(configPath, JSON.stringify({
    compilerOptions: {
      target: "ES2022", module: "ESNext", moduleResolution: "Bundler",
      lib: ["ES2022", "DOM", "DOM.Iterable"], jsx: "react-jsx",
      strict: true, skipLibCheck: false, noEmit: true,
      types: ["react", "react-dom"], typeRoots: ["./node_modules/@types"],
    },
    files: ["consumer.tsx"],
  }, null, 2));
  const config = ts.getParsedCommandLineOfConfigFile(configPath, {}, {
    ...ts.sys, onUnRecoverableConfigFileDiagnostic: (diagnostic) => { throw new Error(ts.flattenDiagnosticMessageText(diagnostic.messageText, "\n")); },
  });
  assert.ok(config, "Consumer configuration must parse");
  const program = ts.createProgram(config.fileNames, config.options);
  const diagnostics = ts.getPreEmitDiagnostics(program);
  if (diagnostics.length) {
    throw new Error(ts.formatDiagnosticsWithColorAndContext(diagnostics, {
      getCurrentDirectory: () => directory, getCanonicalFileName: (file) => file, getNewLine: () => "\n",
    }));
  }
  const reactResolution = ts.resolveModuleName("react", input, config.options, ts.sys).resolvedModule;
  assert.ok(reactResolution, "Consumer React types must resolve");
  assert.equal(await realpath(reactResolution.resolvedFileName), await realpath(resolve(modules, "@types/react/index.d.ts")));
  const adapterResolution = ts.resolveModuleName(adapterImport, input, config.options, ts.sys).resolvedModule;
  assert.equal(adapterResolution?.resolvedFileName, resolve(modules, "@island-chain/adapter-react/dist", consumer.legacy ? "legacy.d.ts" : "index.d.ts"));
  assert.ok(program.getSourceFiles().every((file) => !file.fileName.includes("/packages/adapter-react/src/")), "Consumer must never compile workspace adapter source");
  if (consumer.legacy) {
    assert.ok(program.getSourceFiles().every((file) => !file.fileName.includes("react-dom/client")), "React 17 legacy types must not load react-dom/client");
    const requireConsumer = createRequire(resolve(directory, "package.json"));
    assert.throws(() => requireConsumer.resolve("react-dom/client"), { code: "MODULE_NOT_FOUND" });
  }
  process.stdout.write(`React ${consumer.react} consumer declarations passed (@types/react ${consumer.reactTypes}, skipLibCheck=false).\n`);
}

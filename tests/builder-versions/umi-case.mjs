import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { dirname, isAbsolute, join, resolve } from "node:path";
import { promisify } from "node:util";

const execute = promisify(execFile);

/** Build the selected consumer's real Umi toolchain without changing its dependencies. */
export async function runUmiCase({ root, version, id, nodeExecutable = process.execPath }) {
  assert.ok(isAbsolute(root), "Umi consumer root must be absolute.");
  assert.match(id, /^[A-Za-z0-9][A-Za-z0-9._-]*$/, "Builder case id must be one URL segment.");
  const manifest = JSON.parse(await readFile(join(root, "package.json"), "utf8"));
  assert.ok(!manifest.workspaces, "Builder cases must use an isolated consumer, not the source workspace.");
  const consumer = createRequire(join(root, "package.json"));
  const umiManifest = consumer.resolve("umi/package.json");
  const umiPackage = JSON.parse(await readFile(umiManifest, "utf8"));
  assert.equal(umiPackage.version, version, "The Umi CLI must match the requested real peer.");
  const umiRequire = createRequire(umiManifest);
  const webpack = umiRequire("@umijs/bundler-webpack/compiled/webpack");
  assert.equal(typeof webpack.version, "string", "The Umi build must expose its actual Webpack version.");
  const cli = typeof umiPackage.bin === "string" ? umiPackage.bin : umiPackage.bin?.umi;
  assert.equal(typeof cli, "string", "The selected Umi peer must provide its own CLI.");
  const publicPath = `/${id}/dist/app/`;
  const childEnvironment = {
    ...process.env,
    ...(isAbsolute(nodeExecutable) ? { PATH: `${dirname(nodeExecutable)}${process.platform === "win32" ? ";" : ":"}${process.env.PATH ?? ""}` } : {}),
    NODE_ENV: "production", UMI_TELEMETRY: "none", CI: "1", FORCE_COLOR: "0",
  };
  const nodeProbe = await execute(nodeExecutable, ["-p", "process.version"], {
    cwd: root, env: childEnvironment, timeout: 10_000, maxBuffer: 64 * 1024,
  });
  const nodeVersion = nodeProbe.stdout.trim();
  assert.match(nodeVersion, /^v\d+\.\d+\.\d+/, "The Umi CLI child must report its actual Node version.");

  const files = {
    ".umirc.ts": `export default {
  plugins: ['@island-chain/umi-plugin'],
  islandChain: { globalName: 'BuilderApplication', standalone: false },
  mfsu: false,
  hash: true,
  publicPath: ${JSON.stringify(publicPath)},
  outputPath: 'dist/app',
  routes: [
    { path: '/', component: '@/pages/home' },
    { path: '/details', component: '@/pages/details' },
  ],
};
`,
    "src/app.tsx": `import { useState, type ReactNode } from 'react';
import { history, useMicroAppProps } from 'umi';
import './global.less';

Reflect.set(window, '__builderRealm', ${JSON.stringify(id)});

function BuilderShell({ children }: { children: ReactNode }) {
  const props = useMicroAppProps();
  const [count, setCount] = useState(0);
  return <main data-builder-root className="builder-root">
    <h1 data-builder-title>{String(props?.title ?? 'Builder application')}</h1>
    <button onClick={() => setCount((previous) => previous + 1)}>Count: {count}</button>
    <button onClick={() => history.push('/details')}>Load lazy</button>
    {children}
  </main>;
}

export function rootContainer(container: ReactNode) {
  return <BuilderShell>{container}</BuilderShell>;
}
`,
    "src/global.less": ".builder-root { color: rgb(20, 80, 120); padding: 16px; }\n",
    "src/pages/home.tsx": "export default function Home() { return <p>Home ready</p>; }\n",
    "src/pages/details.tsx": `import './details.less';
export default function Details() {
  return <div data-builder-lazy className="builder-lazy">Lazy ready</div>;
}
`,
    "src/pages/details.less": ".builder-lazy { background-color: rgb(12, 34, 56); padding: 12px; }\n",
    "src/typings.d.ts": 'declare module "*.less";\n',
  };
  for (const [file, content] of Object.entries(files)) {
    const path = join(root, file);
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, content);
  }

  const { stdout, stderr } = await execute(nodeExecutable, [resolve(dirname(umiManifest), cli), "build"], {
    cwd: root,
    env: childEnvironment,
    timeout: 180_000,
    maxBuffer: 8 * 1024 * 1024,
  });
  const assets = await readdir(join(root, "dist/app"));
  assert.ok(assets.includes("index.html"), "The real Umi build must emit its HTML Entry.");
  assert.ok(assets.some((file) => file.endsWith(".js")), "The real Umi build must emit JavaScript.");
  assert.ok(assets.some((file) => file.endsWith(".css")), "The real Umi build must compile Less to CSS.");

  return {
    apps: [{
      id,
      tool: "umi",
      version,
      variant: "html",
      host: "/shared-host/",
      entry: { type: "html", url: publicPath, globalName: "BuilderApplication" },
      props: { base: "/", history: { type: "memory", initialEntries: ["/"] } },
    }],
    evidence: {
      tool: "umi",
      version: umiPackage.version,
      webpackVersion: webpack.version,
      nodeVersion,
      runnerNodeVersion: process.version,
      publicPath,
      assets: assets.filter((file) => /\.(?:js|css|html)$/.test(file)).sort(),
      buildLog: `${stdout}${stderr}`,
    },
  };
}

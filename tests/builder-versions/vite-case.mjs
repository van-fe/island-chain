import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdir, readFile, readdir, realpath, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { build, createServer, version as installedVersion } from "vite";
import { microApplication, microHost } from "@island-chain/vite-plugin";
import { checkConsumerTypes } from "./check-consumer-types.mjs";

async function sourceFiles(directory, files) {
  await mkdir(directory, { recursive: true });
  for (const [file, source] of Object.entries(files)) await writeFile(resolve(directory, file), source);
}

function applicationSources(marker, standalone) {
  const files = {
    "lifecycle.js": `import './shared.css';
import asset from './badge.svg';
window.__builderRealm = ${JSON.stringify(marker)};
let root;
let count = 0;
export function mount(props) {
  count = 0;
  root = document.createElement('article');
  root.className = 'builder-root';
  root.setAttribute('data-builder-root', '');
  root.innerHTML = '<h1 data-builder-title></h1><button data-builder-count>Count: 0</button><button data-builder-load>Load lazy</button><p class="builder-lazy" data-builder-lazy></p><img data-builder-asset alt="Builder asset">';
  root.querySelector('[data-builder-title]').textContent = String(props.title ?? 'Builder application');
  root.querySelector('[data-builder-asset]').src = asset;
  const counter = root.querySelector('[data-builder-count]');
  counter.addEventListener('click', () => { count += 1; counter.textContent = 'Count: ' + count; });
  const currentRoot = root;
  root.querySelector('[data-builder-load]').addEventListener('click', async () => {
    const lazy = await import('./lazy.js');
    if (currentRoot.isConnected) lazy.show(currentRoot.querySelector('[data-builder-lazy]'));
  });
  props.container.append(root);
}
export function update(props) {
  if (root) root.querySelector('[data-builder-title]').textContent = String(props.title ?? 'Builder application');
}
export function unmount() { root?.remove(); root = undefined; }
`,
    "lazy.js": "import './shared.css'; import './lazy.css'; export function show(element) { element.textContent = 'Lazy ready'; }\n",
    "shared.css": ".builder-root { color: rgb(20,80,120); padding: 16px; border: 2px solid currentColor; } .builder-root img { display: block; width: 36px; height: 36px; }\n",
    "lazy.css": ".builder-lazy { background-color: rgb(12,34,56); color: white; min-height: 24px; }\n",
    "badge.svg": '<svg xmlns="http://www.w3.org/2000/svg" width="36" height="36" viewBox="0 0 36 36"><rect width="36" height="36" rx="4" fill="rgb(20,80,120)"/><path d="m8 18 7 7 13-15" fill="none" stroke="white" stroke-width="3"/></svg>',
  };
  if (standalone) {
    files["index.html"] = '<!doctype html><html><head><meta charset="utf-8"></head><body><main id="standalone"></main><script type="module" src="./standalone.js"></script></body></html>';
    files["standalone.js"] = "import { mount } from './lifecycle.js'; mount({ container: document.querySelector('#standalone'), title: 'Standalone builder application' });\n";
  }
  return files;
}

async function verifyManifest(directory, result, variant, sourcemap) {
  const manifest = JSON.parse(await readFile(resolve(directory, "micro-frame-manifest.json"), "utf8"));
  assert.equal(manifest.schemaVersion, 2);
  assert.ok(manifest.entry, `${variant}: lifecycle entry must be emitted`);
  const resources = [...manifest.chunks, ...manifest.assets];
  const files = new Set(resources.map((resource) => resource.file));
  const code = [];
  for (const resource of resources) {
    const bytes = await readFile(resolve(directory, resource.file));
    assert.equal(resource.integrity, `sha384-${createHash("sha384").update(bytes).digest("base64")}`, `${variant}: final-byte integrity for ${resource.file}`);
  }
  for (const chunk of manifest.chunks) {
    code.push(await readFile(resolve(directory, chunk.file), "utf8"));
    for (const dependency of [...chunk.imports, ...chunk.dynamicImports]) {
      assert.ok(files.has(dependency), `${variant}: missing graph resource ${dependency}`);
    }
  }
  const outputs = (Array.isArray(result) ? result : [result]).flatMap((bundle) => bundle.output ?? []);
  const entry = outputs.find((output) => output.type === "chunk" && output.fileName === manifest.entry);
  assert.ok(entry, `${variant}: entry must exist in the real bundler output`);
  for (const lifecycle of ["mount", "update", "unmount"]) assert.ok(entry.exports.includes(lifecycle), `${variant}: missing ${lifecycle} export`);
  assert.ok(manifest.chunks.some((chunk) => chunk.dynamicImports.length > 0), `${variant}: dynamic import graph must survive`);
  const css = manifest.assets.filter((asset) => asset.file.endsWith(".css")).map((asset) => asset.file);
  assert.ok(css.length > 0, `${variant}: shared and lazy CSS must be emitted`);
  const cssSource = (await Promise.all(css.map((file) => readFile(resolve(directory, file), "utf8")))).join("\n");
  assert.match(cssSource, /builder-root/);
  assert.match(cssSource, /builder-lazy/);
  const styles = manifest.styles ?? [];
  assert.ok(styles.length > 0, `${variant}: extracted initial CSS must be declared for native ESM loading`);
  for (const style of styles) assert.deepEqual(style, manifest.assets.find((asset) => asset.file === style.file));
  const initialCss = (await Promise.all(styles.map((style) => readFile(resolve(directory, style.file), "utf8")))).join("\n");
  assert.match(initialCss, /builder-root/);
  if (variant !== "library") assert.doesNotMatch(initialCss, /builder-lazy/);
  const svg = manifest.assets.filter((asset) => asset.file.endsWith(".svg")).map((asset) => asset.file);
  const inlineSvg = code.some((source) => source.includes("data:image/svg+xml"));
  assert.ok(svg.length || inlineSvg, `${variant}: SVG must be represented by an emitted asset or library inline URL`);
  const maps = (await readdir(directory, { recursive: true })).filter((file) => file.endsWith(".map"));
  if (sourcemap === "inline") assert.ok(code.some((source) => source.includes("sourceMappingURL=data:")));
  else assert.ok(maps.length > 0, `${variant}: external source maps must exist`);
  if (sourcemap === "hidden") assert.ok(code.every((source) => !source.includes("sourceMappingURL=")));
  return { variant, entry: manifest.entry, chunks: manifest.chunks.length, css, styles: styles.map((style) => style.file), svg, inlineSvg, sourcemap, sourceMaps: maps.length, integrity: true, lifecycleExports: true, lazyGraph: true, asset: true };
}

async function verifyDevelopmentBase(root, id, version) {
  const base = `/${id}/development/`;
  const server = await createServer({
    configFile: false, root, base, logLevel: "silent",
    server: { host: "127.0.0.1", port: 0, strictPort: true }, plugins: [microHost()],
  });
  try {
    await server.listen();
    const address = server.httpServer?.address();
    assert.ok(address && typeof address !== "string", "Development server must bind an ephemeral loopback port");
    const url = `http://127.0.0.1:${address.port}${base}__micro_frame__/realm.html?probe=builder`;
    const response = await fetch(url);
    const contentType = response.headers.get("content-type");
    assert.equal(response.status, 200);
    assert.equal(contentType, "text/html; charset=utf-8");
    assert.match(await response.text(), /<title>IslandChain Realm<\/title>/);
    return { version, base, status: response.status, contentType, realmDocument: true };
  } finally { await server.close(); }
}

/** Copied into an isolated consumer so every bare import resolves that case's real peers. */
export async function runViteCase({ root, version, id }) {
  assert.equal(installedVersion, version, "The runner must load its isolated consumer's exact Vite peer");
  const pluginManifestFile = resolve(root, "node_modules/@island-chain/vite-plugin/package.json");
  const pluginManifest = JSON.parse(await readFile(pluginManifestFile, "utf8"));
  const pluginRequire = createRequire(pluginManifestFile);
  const consumerRequire = createRequire(resolve(root, "package.json"));
  assert.equal(await realpath(pluginRequire.resolve("vite/package.json")), await realpath(consumerRequire.resolve("vite/package.json")), "The copied plugin must resolve the consumer's peer instead of its workspace development dependency");
  assert.ok(pluginRequire("semver").satisfies(version, pluginManifest.peerDependencies.vite), `${version} must satisfy the plugin's declared Vite peer range`);
  const types = await checkConsumerTypes({ root, tool: "vite", version });
  const hostBase = `/${id}/dist/host/`;
  const hostRoot = resolve(root, "source-host");
  await sourceFiles(hostRoot, {
    "index.html": '<!doctype html><html><head><meta charset="utf-8"></head><body><main id="builder-host"></main><script type="module" src="./host.js"></script></body></html>',
    "host.js": `import { createRuntime } from '@island-chain/runtime';
const base = new URL(${JSON.stringify(hostBase)}, location.origin);
window.__builderHostVersion = ${JSON.stringify(version)};
window.__builderCreateRuntime = (options = {}) => createRuntime({
  storage: { persistent: false }, ...options,
  bootstrapUrl: new URL('assets/realm-bootstrap.js', base).href,
  realmDocumentUrl: new URL('__micro_frame__/realm.html', base).href,
});
`,
  });
  const hostOutput = resolve(root, "dist/host");
  await build({
    configFile: false, root: hostRoot, base: hostBase, logLevel: "silent",
    build: { target: "es2022", outDir: hostOutput, emptyOutDir: true, sourcemap: true }, plugins: [microHost()],
  });
  assert.match(await readFile(resolve(hostOutput, "__micro_frame__/realm.html"), "utf8"), /IslandChain Realm/);
  assert.ok((await readFile(resolve(hostOutput, "assets/realm-bootstrap.js"))).length > 0);

  const apps = [];
  const variants = [];
  const key = Number.parseInt(version, 10) >= 8 ? "rolldownOptions" : "rollupOptions";
  for (const variant of ["auto", "custom", "library"]) {
    const appId = `${id}-${variant}`;
    const directory = resolve(root, `source-${variant}`);
    await sourceFiles(directory, applicationSources(appId, variant !== "library"));
    const entry = resolve(directory, "lifecycle.js");
    const outDir = resolve(root, "dist", variant);
    const sourcemap = variant === "auto" ? true : variant === "custom" ? "inline" : "hidden";
    const settings = { target: "es2022", outDir, emptyOutDir: true, sourcemap, assetsInlineLimit: 0 };
    if (variant === "custom") {
      settings[key] = {
        input: { shell: resolve(directory, "index.html"), lifecycle: entry }, preserveEntrySignatures: "strict",
        output: { entryFileNames: "entries/[name].mjs", chunkFileNames: "chunks/[name]-[hash].mjs", assetFileNames: "resources/[name]-[hash][extname]" },
      };
    } else if (variant === "library") {
      settings.lib = { entry, formats: ["es"], fileName: "lifecycle" };
    }
    const result = await build({
      configFile: false, root: directory, base: `/${id}/dist/${variant}/`, logLevel: "silent", build: settings,
      plugins: [microApplication({ name: appId, entry })],
    });
    variants.push(await verifyManifest(outDir, result, variant, sourcemap));
    const manifest = JSON.parse(await readFile(resolve(outDir, "micro-frame-manifest.json"), "utf8"));
    apps.push({
      id: appId, tool: "vite", version, variant, host: hostBase,
      entry: { type: "module", url: `/${id}/dist/${variant}/${manifest.entry}`, manifest: { url: `/${id}/dist/${variant}/micro-frame-manifest.json` } },
    });
  }
  const dev = await verifyDevelopmentBase(hostRoot, id, version);
  return { apps, evidence: { id, tool: "vite", version, types, host: { bootstrap: true, realmDocument: true, base: hostBase }, variants, dev } };
}

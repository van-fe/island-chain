import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { access, mkdir, readFile, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { join } from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import webpack from "webpack";
import MiniCssExtractPlugin from "mini-css-extract-plugin";
import { MicroApplicationWebpackPlugin, MicroHostWebpackPlugin, UnsupportedWebpackModuleOutputError } from "@island-chain/webpack-plugin";

const [root, version, id] = process.argv.slice(2);
assert.equal(webpack.version, version);
const require = createRequire(import.meta.url);
const execute = promisify(execFile);
const major = Number(version.split(".")[0]);
const sourceDirectory = join(root, "webpack-source");
await mkdir(sourceDirectory, { recursive: true });
await writeFile(join(sourceDirectory, "initial.css"), ".builder-root { color: rgb(20, 80, 120); padding: 12px; }\n");
await writeFile(join(sourceDirectory, "lazy.css"), ".builder-lazy { background-color: rgb(12, 34, 56); color: white; }\n");
await writeFile(join(sourceDirectory, "probe.svg"), '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="16"><rect width="24" height="16" fill="#145078"/></svg>');
await writeFile(join(sourceDirectory, "lazy.js"), "import './lazy.css';\nexport function ready(element) { element.textContent = 'Lazy ready'; element.className = 'builder-lazy'; }\n");
await writeFile(join(sourceDirectory, "entry.js"), `import './initial.css';
import asset from './probe.svg';
window.__builderRealm = ${JSON.stringify(id)};
var root, title, counter, lazy, count = 0;
export function mount(props) {
  root = document.createElement('article');
  root.className = 'builder-root';
  root.setAttribute('data-builder-root', '');
  title = document.createElement('h1');
  title.setAttribute('data-builder-title', '');
  title.textContent = props.title;
  counter = document.createElement('button');
  counter.setAttribute('data-builder-count', '');
  counter.textContent = 'Count: ' + count;
  counter.onclick = function() { count += 1; counter.textContent = 'Count: ' + count; };
  var load = document.createElement('button');
  load.setAttribute('data-builder-load', '');
  load.textContent = 'Load lazy';
  lazy = document.createElement('p');
  lazy.setAttribute('data-builder-lazy', '');
  load.onclick = function() { var target = lazy; import('./lazy.js').then(function(module) { if (target.isConnected) module.ready(target); }); };
  var image = document.createElement('img');
  image.setAttribute('data-builder-asset', '');
  image.alt = 'Builder asset';
  image.src = asset;
  root.append(title, counter, load, lazy, image);
  props.container.appendChild(root);
}
export function update(props) { title.textContent = props.title; }
export function unmount() {
  if (root) root.remove();
  root = title = counter = lazy = undefined;
  count = 0;
}
`);

async function compile(configuration) {
  const compiler = webpack({ mode: "production", cache: false, devtool: "source-map", ...configuration });
  return new Promise((resolve, reject) => {
    compiler.run((runError, stats) => {
      const done = (closeError) => {
        if (runError || closeError) reject(runError || closeError);
        else if (!stats || stats.hasErrors()) reject(new Error(stats?.toString({ all: false, errors: true }) || "Webpack produced no stats."));
        else resolve(stats);
      };
      if (typeof compiler.close === "function") compiler.close(done);
      else done();
    });
  });
}

async function verifyManifest(directory) {
  const manifest = JSON.parse(await readFile(join(directory, "micro-frame-manifest.json"), "utf8"));
  assert.equal(manifest.schemaVersion, 2);
  assert.ok(manifest.chunks.some((chunk) => chunk.entry && chunk.file === manifest.entry));
  assert.ok(manifest.chunks.some((chunk) => chunk.dynamicImports.length > 0));
  assert.ok(manifest.assets.some((asset) => asset.file.endsWith(".css")), `${directory}: extracted CSS must be emitted`);
  assert.ok(manifest.assets.some((asset) => asset.file.endsWith(".svg")));
  assert.ok(manifest.styles.some((asset) => asset.file === "micro-entry.css"));
  assert.ok(!manifest.styles.some((asset) => asset.file.startsWith("lazy-")));
  const files = new Set(manifest.chunks.map((chunk) => chunk.file));
  for (const chunk of manifest.chunks) {
    for (const dependency of [...chunk.imports, ...chunk.dynamicImports]) assert.ok(files.has(dependency));
  }
  for (const resource of [...manifest.chunks, ...manifest.assets, ...manifest.styles]) {
    const bytes = await readFile(join(directory, resource.file));
    assert.equal(resource.integrity, `sha384-${createHash("sha384").update(bytes).digest("base64")}`);
  }
  return manifest;
}

const hostDirectory = join(root, "dist/host");
const hostBase = `/${id}/dist/host/`;
await writeFile(join(sourceDirectory, "host.js"), `window.__builderHostVersion = ${JSON.stringify(version)};`);
await compile({
  context: root, target: "web", entry: join(sourceDirectory, "host.js"),
  output: { path: hostDirectory, filename: "host.js", publicPath: hostBase, hashFunction: "sha256" },
  optimization: { minimize: false, moduleIds: "named", chunkIds: "named" },
  plugins: [new MicroHostWebpackPlugin()],
});
const bootstrap = await readFile(join(hostDirectory, "realm-bootstrap.js"), "utf8");
assert.ok(bootstrap.includes("await") && bootstrap.includes("__MICRO_FRAME_BOOTSTRAP__"));
const nativeBootstrap = require.resolve("@island-chain/realm-host/realm-bootstrap");
assert.equal(bootstrap, await readFile(nativeBootstrap, "utf8"));
assert.deepEqual(await readFile(join(hostDirectory, "realm-bootstrap.js.map")), await readFile(`${nativeBootstrap}.map`));
assert.equal(JSON.parse(await readFile(join(hostDirectory, "realm-bootstrap.js.map"), "utf8")).version, 3);
await writeFile(join(hostDirectory, "index.html"), `<!doctype html><html><body><script src="${hostBase}host.js"></script><script type="module">
import { createRuntime } from '/runtime/runtime.js';
window.__builderCreateRuntime = (options = {}) => createRuntime({ ...options, bootstrapUrl: new URL('${hostBase}realm-bootstrap.js', location.href).href, realmDocumentUrl: '${hostBase}__micro_frame__/realm.html' });
</script></body></html>`);

const apps = [];
const evidence = [];
let nativeModeRejected;
for (const variant of major >= 5 ? ["classic", "module"] : ["classic"]) {
  const directory = join(root, "dist", variant);
  const base = `/${id}/dist/${variant}/`;
  const moduleOutput = variant === "module";
  let stats;
  try { stats = await compile({
    context: root, target: "web", entry: { "micro-entry": join(sourceDirectory, "entry.js") },
    ...(moduleOutput ? { experiments: { outputModule: true } } : {}),
    output: {
      path: directory, filename: moduleOutput ? "[name].mjs" : "[name].js",
      chunkFilename: moduleOutput ? "lazy-[name].mjs" : "lazy-[name].js",
      publicPath: base, hashFunction: "sha256",
      ...(moduleOutput ? { module: true, library: { type: "module" } } : { library: "BuilderApplication", libraryTarget: "var", globalObject: "window" }),
    },
    optimization: { minimize: false, moduleIds: "named", chunkIds: "named" },
    module: { rules: [
      { test: /\.css$/, use: [MiniCssExtractPlugin.loader, { loader: require.resolve("css-loader"), options: { sourceMap: true } }] },
      { test: /\.svg$/, use: [{ loader: require.resolve("file-loader"), options: { name: "assets/probe.[ext]", esModule: false } }] },
    ] },
    plugins: [
      new MiniCssExtractPlugin({ filename: "[name].css", chunkFilename: "lazy-[name].css" }),
      new MicroApplicationWebpackPlugin({ name: `${id}-${variant}`, format: variant, ...(moduleOutput ? {} : { globalName: "BuilderApplication" }) }),
    ],
  }); } catch (error) {
    const failure = error?.error ?? error;
    if (!moduleOutput || version !== "5.0.0" || !(failure instanceof UnsupportedWebpackModuleOutputError)) throw error;
    assert.equal(failure.code, "MICRO_WEBPACK_MODULE_EXPORTS_UNSUPPORTED");
    await assert.rejects(access(join(directory, "micro-frame-manifest.json")));
    nativeModeRejected = { version, type: failure.name, code: failure.code, manifestEmitted: false, message: failure.message };
    continue;
  }
  assert.ok(!(moduleOutput && version === "5.0.0"), "Webpack 5.0.0 must reject its unimplemented native module-library mode.");
  const manifest = await verifyManifest(directory);
  if (moduleOutput) for (const chunk of manifest.chunks) await execute(process.execPath, ["--check", join(directory, chunk.file)]);
  apps.push({ id, tool: "webpack", version, variant, host: hostBase, asset: true,
    entry: moduleOutput ? { type: "module", url: `${base}${manifest.entry}`, manifest: { url: `${base}micro-frame-manifest.json` } }
      : { type: "html", url: `${base}index.html`, globalName: "BuilderApplication" },
  });
  evidence.push({ version, variant, chunks: manifest.chunks.length, assets: manifest.assets.length, integrity: "verified", ...(major >= 5 ? { outputIife: stats.compilation.outputOptions.iife } : {}) });
}
console.log(JSON.stringify({ apps, evidence: { hostBootstrapNative: true, variants: evidence, ...(nativeModeRejected ? { nativeModeRejected } : {}) } }));

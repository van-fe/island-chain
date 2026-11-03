# Builder version compatibility

Vite, Webpack, and Umi entries use the same Runtime, iframe Realm, and ShadowRoot. Build plugins adapt compiler interfaces, resource graphs, and lifecycle exports; they do not create another runtime or rewrite application scripts for host execution.
The framework workspace continues to build its packages with pinned Vite **8.2.2**. The matrix below covers consumer applications.

These compatibility extensions are current workspace source changes and have not been published to npm. Previously published `0.1.0` artifacts do not automatically contain them.

## Versions and entry formats

`tests/builder-versions/versions.json` defines 17 isolated consumers:

| Builder | Matrix versions | Application output |
| --- | --- | --- |
| Vite 5 | 5.0.0, 5.4.21 | Automatic entry, custom entry, library ESM |
| Vite 6 | 6.0.0, 6.4.5 | Same |
| Vite 7 | 7.0.0, 7.3.7 | Same |
| Vite 8 | 8.0.0, 8.2.2, 8.3.5 | Same; 8.2.2 remains the workspace baseline |
| Webpack 4 | 4.47.0 | Classic HTML Entry |
| Early Webpack 5 | 5.0.0 | Classic HTML Entry; native module-library mode explicitly rejected |
| Webpack 5 | 5.110.3, 5.112.2 | Classic HTML Entry and native ESM Entry |
| Early Umi 4 | 4.0.50 | Umi production HTML; isolated Node 18 CLI |
| Intermediate Umi 4 | 4.3.0 | Same |
| Current Umi 4 line | 4.7.25, 4.7.29 | Umi production HTML; current Node 24 CLI |

The complete November 3, 2026 run verified these 17 real versions and 37 runnable application variants: **111/111** across Chromium, Firefox, and WebKit. Checks include prop updates with preserved counter state, initial CSS, actual lazy CSS/images, Realm/ShadowRoot isolation, remounting, and destruction. Webpack 5.0.0's native-output rejection is recorded separately, outside the successful application count.

Older-builder compatibility does not expand browser support or alter upstream maintenance policies. Umi 3 is outside this matrix.

## Vite 5–8

`microApplication()` selects the actual Vite compiler interface: `build.rollupOptions` for Vite 5–7 and `build.rolldownOptions` for Vite 8. It preserves developer-supplied `strict` or `exports-only` entry signatures and rejects `preserveEntrySignatures: false` when lifecycle exports would be removed.

Each Vite version builds three application configurations, for 27 variants:

| Configuration | Coverage |
| --- | --- |
| Automatic `auto` | Standalone HTML and lifecycle entry, default output paths, external sourcemaps |
| Custom `custom` | Explicit multiple inputs, `.mjs`, separate chunk/asset directories, inline sourcemaps |
| Library | Direct `build.lib.entry` without `index.html`, preserved ESM exports, hidden sourcemaps |

Build checks cover final-byte SHA-384, static/dynamic dependencies, CSS, and image resources. Host builds check the native bootstrap, same-origin empty Realm document, deployment subpaths, and development requests with query parameters. When library mode merges CSS, that merged output is initial CSS; separately split lazy styles are not activated early. See the [Vite plugin](./vite-plugin) configuration.

## Webpack classic and native ESM

`MicroHostWebpackPlugin` emits the same native Realm bootstrap and empty document for Webpack 4/5 hosts. Applications choose an explicit output protocol.

### Classic HTML Entry

Webpack 4 and Webpack 5 can retain browser-global libraries and JSONP lazy loading:

```js
import { MicroApplicationWebpackPlugin } from "@island-chain/webpack-plugin";

export default {
  entry: { "micro-entry": "./src/lifecycle.js" },
  output: {
    library: "OrdersApplication",
    libraryTarget: "var",
    publicPath: "https://apps.example.com/orders/",
  },
  plugins: [new MicroApplicationWebpackPlugin({
    name: "orders",
    format: "classic",
    globalName: "OrdersApplication",
  })],
};
```

The plugin generates `index.html` with initial styles, scripts, and SRI. The host uses an HTML Entry and matching `globalName` to discover lifecycle exports. Set `htmlFile: false` when another HTML plugin owns the page; entry, HTML, and manifest filenames are configurable. The global library remains inside its application iframe, and actual Webpack output manages JSONP chunks.

### Native ESM Entry

The default `format: "module"` requires real importable lifecycle exports. This example targets Webpack 5 versions that require the experimental switch:

```js
import { MicroApplicationWebpackPlugin } from "@island-chain/webpack-plugin";

export default {
  entry: { "micro-entry": "./src/lifecycle.js" },
  experiments: { outputModule: true },
  output: { module: true, library: { type: "module" } },
  plugins: [new MicroApplicationWebpackPlugin({ name: "orders" })],
};
```

The need for `experiments.outputModule` depends on the actual compiler version. Newer declarations remove that switch; configure `output.module` and `output.library.type` directly. The plugin validates actual output capability without requiring a removed option.

Webpack 5.0.0's early module-library path does not implement the required exports. Setting an experimental flag is insufficient. The plugin checks the actual output and rejects it with `MICRO_WEBPACK_MODULE_EXPORTS_UNSUPPORTED` when neither `mount`/`unmount` nor a default lifecycle export exists, without emitting a misleading successful manifest.
Use classic output on that version. The matrix records the native-mode rejection as a capability limit, not a successful ESM application. Versions 5.110.3 and 5.112.2 build classic and native variants with real lazy CSS and images.

Some early Webpack releases still call MD4 on newer Node/OpenSSL versions. Only the affected build subprocess retries with `--openssl-legacy-provider` after that upstream error; evidence records its process flags. Global `NODE_OPTIONS` and Runtime behavior are unchanged. Angular-specific ESM configuration remains in [Angular and Webpack](./angular-webpack).

## Actual Umi 4 toolchain differences

The native plugin's lower bound is **4.0.50**, which has the root and render-commit APIs required for mount waiting and cleanup. Earlier versions are outside this support scope.

| Difference | Adaptation |
| --- | --- |
| Early Joi and later Zod | Validate the same configuration with each application's real schema namespace |
| Old loaders ignore conditional exports | CJS `main` alongside modern ESM `exports.import` |
| Dependency hoisting | Resolve the parser through the consumer's `umi → preset → bundler-utils` |
| Export parser formats | Normalize string lists and later export records; verify actual renderer APIs |
| Old CLI Node dependencies | Only Umi 4.0.50/4.3.0 CLI subprocesses use Node 18.20.8 |

Older Umi dependencies call removed `process.binding('http_parser')` APIs on Node 24 before the framework plugin runs. Tests execute those CLIs in separate older Node processes and record both CLI and parent-runner versions. They do not add a binding polyfill or lower the project's Node baseline.
Set `BUILDER_NODE18` to a Node 18 executable, or use the detected existing fnm 18.20.8 path. CI captures Node 18's path before restoring Node 24 for the main project.

The Umi version matrix uses the same React 17 application to exercise prop updates, component state, memory routing, lazy pages, and Less. React 17/18/19 adapters have separate validation; that does not establish every Umi minor × React major combination. See [Offer stack and Umi 4](./offer-stack) for its business-stack and private-component boundaries.

## Initial CSS and integrity

Build plugins record ordered initial CSS and SHA-384 in optional schema v2 manifest `styles`. Runtime inserts those links into the application's ShadowRoot and waits for the browser result before entry-module execution. Resource errors, browser-reported SRI errors, and cancellation reject loading, followed by normal lifecycle cleanup.
The complete `assets` graph still contains lazy CSS. Resource prefetching is separate from stylesheet activation; the actual bundler's lazy-loading path continues to manage lazy styles. Native ESM applications do not need manual corrective links. HTML Entry retains its HTML stylesheet semantics.
The wait covers newly installed stylesheets. Previously loaded SSR-like stylesheets and complete images do not make module loading wait for past resource events; this contract passed in all three engines.

CSS integrity uses native `<link integrity>` loading, without an additional Runtime download/hash pass. Firefox has been observed reusing an already cached stylesheet at the same URL despite different integrity metadata. This native cache boundary remains; the framework does not hide it through URL rewrites. Negative SRI contracts use a distinct resource URL to establish native first-load rejection, rather than independent revalidation of cached content.

## Running and evidence

The final November 3, 2026 source gates passed **275 unit tests, 522 three-engine Browser Mode contracts, and 111 builder-matrix cases**. The matrix passed again against the final Runtime artifact, and **429/429 existing application E2E cases** passed against that artifact without failures or retries. Separate React 17/18/19 consumers also passed strict declaration checks with `skipLibCheck: false`.

The same run passed **13/13** Vite/Webpack type consumers with TypeScript 6.0.3, `moduleResolution: "Bundler"`, `strict: true`, and the project's `skipLibCheck: true` baseline. These checks compile copied public declarations, actual-peer plugin/config assignments, and real Webpack `Compiler → apply()` arguments. Webpack 4 uses `@types/webpack` 4.41.40; Webpack 5 uses its own declarations.

The retained declaration-library baseline is the conflict between TS 6's DOM `URLPattern` and pinned `@types/node` 24.3.0. This result does not establish complete internal rechecking of every dependency declaration library.

```bash
# Build all isolated consumers without launching browsers
bun run test:builders:prepare

# Build and execute the three-engine headless matrix
bun run test:builders
```

Select the older Node executable or a subset:

```bash
BUILDER_NODE18=/absolute/path/to/node18 bun run test:builders
BUILDER_CASES=vite bun run test:builders
BUILDER_CASES=vite-8-baseline,umi bun run test:builders
```

Umi uses a shared host. On the first subset run without Vite rows, include `vite-8-baseline` or prepare the full matrix first. Consumers copy actual framework dist files and link locked real peers, preventing a workspace plugin from silently using its development version. Browser configuration fixes `headless: true`, verifies the Sentry network guard before loading applications, and blocks Service Workers.

| Evidence path | Content |
| --- | --- |
| `.artifacts/builder-versions/matrix.json` | Actual versions, peer isolation, application entries, and hosts |
| `.artifacts/builder-versions/*/evidence.json` | Build outputs, integrity checks, actual compiler/Node versions, known rejections |
| `.artifacts/builder-versions/browser-results.json` | This run's three-engine results |
| `test-results/builders/` | Failure traces and browser evidence |

Build checks do not replace browser acceptance. This matrix does not replace full business-system, SSO, live-backend, or physical-device acceptance.

# Release readiness and external acceptance

IslandChain packages use the `@island-chain` scope. Internal tarball preparation, GitHub Pages deployment, and npm publication workflows exist. Documentation is live and the current Runtime size gate passes. All 30 npm packages at `0.1.0` are published, with anonymous public-registry checks confirming every version, latest tag, and tarball integrity.
The GitHub repository is now [`van-fe/island-chain`](https://github.com/van-fe/island-chain). Current documentation and metadata for future release versions use this address.
The original `0.1.0` publication batch retains its frozen tarballs and repository metadata; GitHub redirects the former repository address to the new repository.
The React/Umi and multi-version builder changes dated November 3, 2026 are current workspace source changes and have not been published to npm. Existing `0.1.0` artifacts do not include them; use workspace packages or local tarballs for validation.
The `@island-chain/cli` package retains its existing `micro-frame` executable for script compatibility.

## Automatic documentation deployment

Set repository Pages source to GitHub Actions. docs.yml runs on default-branch pushes or manual default-branch dispatch; other branches do not overwrite production. Pages base-path output configures project subpaths/custom domains, while development uses `/`.

The [English documentation](https://van-fe.github.io/island-chain/en/) and [Chinese documentation](https://van-fe.github.io/island-chain/) deploy together. docs:build:site also builds the host and Vanilla/React/Vue 3/Vue 2 applications into playground. Both language demo pages embed that same deployment. Browser tests verify loading, language/market updates, overlays, isolation, and disposal before artifact upload, with proven telemetry interception and blocked Service Workers. An optional MICRO_FRAME_DEMO_URL repository variable selects a separately deployed demo.

See [GitHub Pages custom workflows](https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages).

## npm publication

npm.yml publishes library packages after a GitHub Release is published, or runs manually with dry-run enabled by default. Leave the tag empty to validate the selected branch at its current version; actual publication requires an existing matching version tag. Root, documentation, and examples are never published. Public scoped staging packages omit private; source workspaces retain it. Ordinary pushes deploy docs only.

1. Create or join the `island-chain` npm organization and confirm that the publishing account has permission to publish `@island-chain/*`. Renaming repository packages does not register a scope or grant access. The repository uses MIT and includes LICENSE; confirm release metadata/version policy.
2. For a local first publication, use `npm login --auth-type=web --registry=https://registry.npmjs.org/` to complete browser login and 2FA, then check the account with `npm whoami --registry=https://registry.npmjs.org/`. No token needs to be sent through chat. For GitHub CI, configure the `npm` environment. A first-publication `NPM_TOKEN` must have package/scope Read and write (publish and stage) permission with direct publication allowed and satisfy npm's 2FA policy. Organization management access alone and stage-only tokens cannot run the current `npm publish` workflow. Token-based direct publishing is being deprecated; prefer Trusted Publisher migration. See [npm access tokens](https://docs.npmjs.com/about-access-tokens/). For existing packages, configure Trusted Publisher with owner `van-fe`, repository `island-chain`, workflow `npm.yml`, environment `npm`, and permission to publish directly; then OIDC can replace the token. OIDC requires npm CLI 11.5.1+ and Node 22.14.0+; the workflow uses Node 24. See [npm Trusted Publishing](https://docs.npmjs.com/trusted-publishers/).
3. Align all workspace/root versions and the Bun lockfile, commit, and create a matching tag such as v0.1.0.
4. Run the publication workflow in dry-run mode first, then publish the release or explicitly disable dry-run.

Tags must equal `v` plus the root version. Stable versions use latest, prereleases next. Frozen installation, architecture, types, unit/release-script tests, framework builds, artifacts, and size checks gate publication. The current complete Runtime production consumer artifact passes the 50,000 B size gate; complete the other gates on the same commit and verify registry versions and integrity before confirming publication.

The prepare job checks and packs without publishing credentials. Only the publish job uses the npm environment, NPM_TOKEN/OIDC, the validated commit SHA, and the exact downloaded artifacts. Failed size checks still upload npm-release-diagnostics. The npm-packages artifact and staging manifest record SHA-256. Scripts validate the whole batch before publishing in dependency order. Retries skip only identical published versions; differing content fails. Network/permission failures are not treated as missing packages. Multi-package publishing is not transactional; retry partial failures from the same job/source/artifacts.

The manifest also records `sourceRevision` and `sourceDirty`. Actual publication and post-publication verification require a clean source tree matching the recorded HEAD: commit before rebuilding/packing, then retain that commit and those tarballs throughout publication and verification. A dry-run may inspect uncommitted diagnostic artifacts but does not establish release readiness. After publication succeeds, CI runs the Node command below without authentication to check the public npm registry for all 30 versions, tarball SHA-512 integrity, and the expected `latest` / `next` tag; it needs neither Bun nor installed dependencies. Only a complete match writes `.artifacts/npm/publication-verification.json`, uploaded as the `npm-publication-verification` artifact. A failed run removes any previous receipt and cannot confirm complete publication.

```bash
# After actual publication, keep the original commit and tarballs for verification.
node scripts/verify-npm-publication.mjs
```

```bash
# Local packaging and dry-run only; no publication. The size gate still applies.
bun run release:prepare:npm &&
  RELEASE_TAG=v0.1.0 npm_config_offline=true npm_config_userconfig=/dev/null \
  npm_config_cache="$PWD/.artifacts/npm-cache" node scripts/publish-npm.mjs --dry-run
```

## Local and CI checks

```bash
bun install --frozen-lockfile
bun run verify
bun run benchmark
```

verify runs architecture, types, workspace builds, artifact/size checks, unit/browser/E2E, mobile, production, and installed-tarball template checks. validate.yml runs on push/PR/manual requests; benchmark.yml runs scheduled/manual performance checks; safari.yml requires an unlocked self-hosted Mac with Remote Automation. Historical local runs are not evidence of new remote workflow runs. SW-dependent local tests remain subject to the repository's telemetry restrictions.

## Artifact and size budgets

check:artifacts checks exports, declarations/maps, and executable JS sourcemaps. AST analysis exempts pure re-export modules when Vite emits no executable map.

| Gzip measurement | Budget, bytes | Scope |
| --- | ---: | --- |
| Runtime Core file | 15,000 | Core orchestration with workspace externals |
| Complete Runtime production consumer ESM | 50,000 | Every public export and reachable dependency, summed gzip across all JS chunks; excludes business renderers/adapters and bootstrap |
| Realm bootstrap | 5,000 | Native iframe startup entry |

These are regression budgets, not performance promises. Changes require evidence and reasons, not simply raising limits to pass.

The November 3, 2026 source measurements are **Core 9,145 B, complete Runtime production consumer artifact 49,994 B, and bootstrap 304 B**; all pass their existing limits. For the same source revision, the consumer build preserves all **13 public exports and 14 modules** and asserts an identical complete module graph to the former bundle. It emits executable ESM and sourcemaps, then sums gzip across every written JS chunk, including its `sourceMappingURL`. `.artifacts/runtime-production/manifest.json` records exports, input modules, chunks, and SHA-256. Library packages still externalize workspace dependencies rather than duplicating Runtime Core in each library.

Baseline `7aa531e` measures **60,386 B** in the former ES-library format and **54,122 B** with equivalent complete production minification. The library output preserves whitespace and annotations for a later consumer build; the current gate explicitly emits the fully minified production consumer artifact while retaining the 50,000 B limit. The source comparison is **54,122 → 49,994 B**, saving **4,128 B**; the entire 60,386 → 49,994 B difference must not be attributed to source savings. Reports retain `legacyLibraryRuntimeGzipBytes` for review.

Source changes retain the pinned SemVer parser and matching semantics: import only required public subpaths, reuse parsed Range objects, and remove only class methods unreachable within shared-resolver. Complete upstream-source SHA-256 checks fix the reviewed scope and fail the build for review if upstream source changes. A dedicated scanner rewrites CSS URLs, with the independent former `postcss-value-parser` implementation retained as a test oracle. Across four baseURL categories, 24,000 deterministic nested/malformed inputs produce **96,000 output and exception comparisons**, alongside fixed edge-case fixtures.

Default Runtime still excludes document-write and parse5, enforced through its actual module graph. The historical optional-write split measured Core 9,144 B, Runtime 60,383 B, and bootstrap 304 B; Runtime fell roughly 46% from 112,016 B. Those historical library measurements are not mixed with current production consumer measurements. Optional document-write is **53,243 B** and is recorded separately as `documentWriteGzipBytes`. It downloads only when explicitly enabled; its gzip cannot simply be added to another bundle to infer combined compression. Passing size checks alone does not complete release acceptance.

## Validation records and boundaries

The unpublished November 3, 2026 source passed 275 unit tests, 522 three-engine Browser Mode contracts, and 111 builder-matrix cases (17 versions, 37 variants). The latest contract verifies that previously loaded SSR-like stylesheets and images do not block new module loading in all three engines. All 429 existing application E2E cases passed against the final artifact without failures or retries. The same validation passed 51 Offer public/private-component cases, 6 production SSR/CSP cases, and 6 Angular Vite/Webpack integration cases. All 13 builder type consumers and separate React 17/18/19 declaration consumers passed; see [builder compatibility](./builder-compatibility) for declaration-check settings and limits. These results do not replace the published-batch and remote-CI historical records below.

The October 22, 2026 publication batch is bound to clean source `8b64057`. Frozen installation, architecture and strict types, all-workspace builds, 204 Node unit tests, 507 three-engine Browser Mode tests, 429 full E2E tests, and 17 release-script tests passed. Three-engine tests exercise the exact production Runtime file, all public exports, iframe global/prototype isolation, Shadow DOM styles, update, and destroy. All 30 publication tarballs passed content auditing and offline dry-run. Four framework consumers passed isolated installation, types, builds, and 24 browser scenarios; mobile emulation passed 4, the protected SSR/Hydration/CSP subset 12, and Angular Vite/Webpack integration 6. Browser checks retain five-transport interception, zero extra deliveries to the fake receiver, and blocked Service Workers. Real Safari, offline SW integration, and long benchmarks were not rerun in this release validation.

On October 26, 2026, publication resumed from the original clean source `8b64057` and unchanged tarballs. The 25 identical published versions were skipped, and `runtime`, `server-registry`, `ssr`, `vite-plugin`, and `webpack-plugin` were published successfully. Anonymous public-registry checks now confirm **30/30** versions at `0.1.0`, matching latest tags and original tarball SHA-512. The complete receipt is saved at `.artifacts/npm-retry-20261026/publication-verification.json`. The retry passed all 17 release-script tests and the 30-package offline dry-run; artifacts were neither rebuilt nor modified, and browser acceptance was not rerun. Root `UPDATES.md` and `OPTIMIZATION_LEDGER.md` record validation boundaries; completing npm publication does not resolve the pending Linux CI differences.

Six consumers separated by framework peer dependencies installed all 30 packages anonymously from the public registry. Installed versions, lockfile integrity, ESM entry resolution, and declaration files matched; all five packages published in this retry also imported successfully in Node. Evidence is saved alongside the publication receipt as `consumer-verification.json`.

```bash
bun run release:prepare
bun run test:templates
```

release:prepare builds/checks 30 library tarballs, preserves their private flag, resolves workspace dependencies to the same batch version in staging, and includes dist/source for declaration maps without changing source versions or publishing. Its manifest records SHA-256.

Template acceptance installs the CLI tarball in a temporary consumer, runs the actual executable, generates all four apps using exact versions and a temporary registry, and checks unchanged manifests through installation, typecheck, build, and three-engine dev/production pages (24 scenarios). Only the CLI test consumer uses overrides; generated apps do not.

## External acceptance

Historical batches include a September 7 verify pass with 146 unit, 144 Browser Mode, 123 E2E, 4 mobile, 12 production, 24 templates, and 6 Angular/build-tool scenarios. Later upstream batches expanded coverage but failed size checks and did not rerun every external gate. Read current [status](/en/reference/implementation-status) and raw upstream reports rather than assuming a complete verify pass.

Before general release, complete real iOS/Android touch/keyboard/memory checks, business-specific component plugins, real Safari complex editor/map/WebGL combinations, separate-origin CDN/CSP/CORS/MIME/SRI and rollback acceptance, real weak-network/offline recovery, and at least one sustained 72-hour business pilot with agreed resource/error/performance thresholds.

Basic Angular/Webpack support is implemented. WebViews/Electron, extension-store release, and RSC/Suspense coordination remain separate work.

## Ownership review

DOM Surface exports are separated from creation/hydration; migration diagnostics from script AST scanning; Runtime context, LRU, and cancellable waits from state transitions. AppController and MicroRuntime remain cohesive owners of their respective state machines despite line-count warnings. Splitting solely to shorten files would expose mutable state or duplicate orchestration.

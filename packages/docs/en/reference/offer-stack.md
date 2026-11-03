# Offer stack and Umi 4

The current Offer application uses React 17, Umi 4, Webpack 5, DVA, Ant Design 4, and antd-mobile 5.
`@island-chain/umi-plugin` connects Umi's generated renderer, router, and models to the regular Runtime. Application code executes in its own iframe Realm, while its ShadowRoot owns visible DOM and overlays.
See [builder version compatibility](./builder-compatibility) for other Umi 4 minor versions and their actual build environments. This page retains the current Offer business-stack and component acceptance scope.

The new Umi plugin and React 17/18 adapters are current workspace source changes and have not been published to npm.
Previously published `0.1.0` artifacts retain their original React peer ranges; reinstalling that registry version does not provide these capabilities.
Use a local workspace build or local package artifacts generated from this source until a separate release is made.

## Target versions

These versions were checked against the local Offer installation and compatibility fixtures. Listing a version does not establish acceptance of the entire business application.

| Capability | Version |
| --- | --- |
| React / React DOM | 17.0.2 |
| Umi / Umi plugins | 4.7.25 |
| Ant Design | 4.23.5 |
| antd-mobile | 5.34.0 |
| DVA | 2.4.1 |
| history | 5.3.0 |
| React Router DOM | 6.30.3, with Umi's Router 5 compatibility mode |
| Less | 4.4.2 |
| React Quill | 2.0.0 |
| react-virtualized | 9.22.6 |
| react-custom-scrollbars | 4.2.1 |
| react-portal / react-transition-group | 4.2.2 / 4.4.5 |
| Optional local internal components | `@hg-info/components` 1.3.2-offer.alpha.20 |

Offer uses Webpack 5.112.0; the Umi fixture uses Umi's own Webpack toolchain. React 18.3.1 has a separate native-adapter fixture, and the existing React 19 fixture remains. Non-Umi React 17 applications use the [legacy React adapter](../guide/framework-adapters#react-17).

## Umi build configuration

Keep React and React DOM on matching versions and add the native plugin to the existing Umi configuration:

```ts
import { defineConfig } from "umi";

export default defineConfig({
  plugins: ["@island-chain/umi-plugin", "@umijs/plugins/dist/dva"],
  islandChain: { globalName: "offerApp", standalone: false },
  dva: { immer: {} },
  reactRouter5Compat: true,
  mfsu: false,
  publicPath: "https://apps.example.com/offer/",
});
```

`globalName` defaults to `islandChainApp` for HTML Entry lifecycle discovery and must be a simple JavaScript identifier without dots. `standalone` defaults to `false`, waiting for Runtime mounting. Build a separate standalone output with `standalone: true` to let Umi start normally.

Set `publicPath` to the actual application resource location so Webpack lazy scripts, CSS, and other resources load from the application deployment. Retain existing Less themes, aliases, DVA, model/request plugins, and routes when migrating.

## Lifecycle and business props

Declare native runtime hooks in `src/app.ts`. Implement `bootstrap`, `mount`, `update`, `unmount`, and `dispose` as needed:

```ts
import type { UmiRuntimeHooks } from "@island-chain/umi-plugin/runtime";

export const islandChain: UmiRuntimeHooks = {
  async mount(props) {
    // Initialize integrations. The plugin owns rendering into props.container.
  },
  async unmount() {
    // Release application-owned subscriptions or connections.
  },
};
```

The generated Umi entry exports `getMicroAppProps()` and `useMicroAppProps()`. The hook subscribes to business-prop updates while preserving DVA and component state:

```tsx
import { useMicroAppProps } from "umi";

export default function Heading() {
  const props = useMicroAppProps();
  return <h1>{String(props?.title ?? "Standalone offer")}</h1>;
}
```

The host uses the regular Runtime and an HTML Entry:

```ts
import { createRuntime } from "@island-chain/runtime";

const runtime = createRuntime();
const handle = await runtime.mountApp({
  name: "offer",
  container: document.querySelector<HTMLElement>("#offer-slot")!,
  entry: {
    type: "html",
    url: "https://apps.example.com/offer/",
    globalName: "offerApp",
  },
  props: {
    title: "Offer administration",
    base: "/offer",
    history: { type: "memory", initialEntries: ["/offer/"] },
  },
});

await handle.update({ title: "Updated offer" });
```

`base` is the route prefix at mount time. `history` selects `browser`, `hash`, or `memory`; memory history also accepts `initialEntries` and `initialIndex`. The example gives memory history an explicit initial path, independently of the host URL.

For browser history, the iframe's same-origin initialization document URL must lie under that `base`. Set the Runtime's `realmDocumentUrl` to an empty HTML document served by the same origin at a matching path. The default Realm initialization path does not lie under `/offer`; specifying `base: "/offer"` alone does not make the route match.

The plugin renders into `props.container`, waits for the renderer's commit, and invokes the appropriate React unmount API during teardown. Use `handle.update()` for business props; determine routing mode and prefix when mounting.

## Migrating the existing Offer application

The native plugin replaces the existing slave integration. Migrate old environment checks, runtime resource-path injection, fixed root-container queries, and lifecycle configuration to native plugin hooks, mount props, or explicit build configuration. Keeping both renderer entry paths causes duplicate startup or lifecycle execution; changing the host entry URL alone is insufficient.

Offer also depends on host navigation, storage, global state, authentication, and business APIs. Map these protocols explicitly to host integrations or Runtime capabilities. The fixture does not implement those business systems. This work does not modify the Offer repository or establish that its current output runs unchanged.

## Validation and optional internal components

The public compatibility matrix uses local production outputs without a business backend:

```bash
bun run test:offer-stack
```

It includes React 17 legacy, React 18 native-adapter, and Umi 4 fixtures. The Umi fixture covers DVA, prefixed routing and lazy loading, Ant Design 4 forms and overlays, antd-mobile overlays, prop updates, remounting, and cleanup. React Quill is exercised through actual contenteditable editing and content synchronization. The virtual list scrolls to and selects distant rows; custom scrollbars exercise native scrolling and animation-frame position callbacks. Portal and transition probes check entry, exit, and application-local DOM ownership.

Tests explicitly use headless mode and verify the Sentry blocking proxy against a local fake receiver before loading applications, with Service Workers blocked. Obtain explicit headless-test authorization before running them.

The November 3, 2026 rerun against the final Runtime artifact passed **51/51** cases: 48 public-matrix cases and 3 actual private-component probes. Private coverage remains limited to the four components and Ant Design Form integration described below.

Source validation recorded on November 2, 2026:

| Validation | Result |
| --- | --- |
| Public React 17/18 and Umi/component matrix | 48/48 across Chromium, Firefox, and WebKit; 3 optional private-component cases skipped by default |
| Actual installed internal-component probe | 3/3 across Chromium, Firefox, and WebKit with an explicit Offer root |
| Independent React type consumers | React 17, 18, and 19 passed with `skipLibCheck: false` |
| Unit / package browser contracts / existing application E2E | 228 / 507 / 429 passed |
| Existing React 19 / Vue 3 production hydration | 6/6 |

Umi cases include memory history with the default Realm, browser history with a matching initialization path, lazy Less, forms, Tooltip, Modal, mobile Popup, prop state, Document listener release, and standalone output.

Public installs do not require the internal component package. After the public build, explicitly select an existing local Offer installation:

```bash
OFFER_ADMIN_ROOT=/absolute/path/to/hg-offer-admin bun run test:offer-stack:private
```

The build requires exactly `1.3.2-offer.alpha.20` and keeps a single React / React DOM instance. The probe integrates the actual `InputBigNumber`, `Select`, `Button`, and `HgConfigProvider` with Ant Design Form to check number formatting, editing, dropdown selection, and submitted values. Number editing waits for the raw focused value before selecting all, typing, and pressing Tab with real keyboard events. The 3/3 result covers those four components and Form integration, rather than every export of the internal package. Without the variable, the fixture visibly reports that internal components are unavailable. The repository does not copy proprietary sources, patches, credentials, or local paths.

## Acceptance limits

The matrix establishes the exercised technical paths. It does not replace full Offer, SSO, live API, file-service, or business-permission acceptance. Current three-engine automation does not establish Chrome 87, physical iOS 17, or real macOS Safari acceptance for this change; verify those separately.

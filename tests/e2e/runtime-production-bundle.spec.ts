import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { expect, isolateBrowserProcess, test } from "./browser-process-fixture";

isolateBrowserProcess(import.meta.url);

interface ConsumerManifest {
  outputDirectory: string;
  exports: string[];
  chunks: Array<{ file: string; isEntry: boolean; sha256: string }>;
}

interface ConsumerProbe {
  exports: string[];
  executableExports: boolean;
  ready?: boolean;
  error?: string;
  update(): Promise<void>;
  destroy(): Promise<void>;
}

declare global {
  interface Window { __runtimeProductionProbe__?: ConsumerProbe; }
}

const prefix = "http://127.0.0.1:5173/__runtime-production__/";
const html = `<!doctype html><html><head>
  <style>#host-sentinel { color: rgb(10, 20, 30); }</style>
  </head><body><p id="host-sentinel">Host document</p><div id="slot"></div>
  <script type="module" src="./harness.js"></script></body></html>`;
const application = `
window.__canonicalRealmOnly__ = "application";
Array.prototype.__canonicalRealmOnly__ = "application";
export function mount(props) {
  const style = document.createElement("style");
  style.textContent = "#canonical-app, #host-sentinel { color: rgb(70, 80, 90); }";
  document.head.appendChild(style);
  const element = document.createElement("p");
  element.id = "canonical-app";
  element.textContent = props.title;
  props.container.appendChild(element);
}
export function update(props) {
  document.querySelector("#canonical-app").textContent = props.title;
}
export function unmount(props) { props.container.replaceChildren(); }
`;

test("runs the exact production Runtime artifact with all APIs and native isolation", async ({ page }) => {
  // The automatic network-guard fixture has installed and verified telemetry
  // interception before this local-only route or any page is opened.
  const manifest = JSON.parse(await readFile(
    resolve(".artifacts/runtime-production/manifest.json"), "utf8",
  )) as ConsumerManifest;
  const entry = manifest.chunks.find((chunk) => chunk.isEntry);
  expect(entry).toBeDefined();
  const served = new Set<string>();
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const harness = `
import * as api from ${JSON.stringify(`./${entry!.file}`)};
const probe = window.__runtimeProductionProbe__ = {
  exports: Object.keys(api).sort(),
  executableExports: Object.values(api).every(value => typeof value === "function"),
};
try {
  const runtime = api.createRuntime({
    bootstrapUrl: new URL("./bootstrap.js", import.meta.url).href,
    realmDocumentUrl: new URL("./realm.html", import.meta.url).href,
    storage: { persistent: false }, routing: { mode: "hash" },
  });
  const handle = await runtime.mountApp({
    name: "production-consumer", container: "#slot",
    entry: { type: "module", url: new URL("./application.js", import.meta.url).href },
    props: { title: "Production application" },
  });
  probe.update = () => handle.update({ title: "Updated production application" });
  probe.destroy = () => runtime.destroy();
  probe.ready = true;
} catch (error) { probe.error = String(error?.stack ?? error); }
`;
  await page.route(`${prefix}**`, async (route) => {
    const file = new URL(route.request().url()).pathname.slice(new URL(prefix).pathname.length);
    const chunk = manifest.chunks.find((chunk) => chunk.file === file);
    if (chunk) {
      const body = await readFile(resolve(manifest.outputDirectory, chunk.file));
      expect(createHash("sha256").update(body).digest("hex")).toBe(chunk.sha256);
      served.add(chunk.file);
      await route.fulfill({ contentType: "text/javascript", body });
    } else if (file === "bootstrap.js") {
      await route.fulfill({ contentType: "text/javascript", body: await readFile(
        resolve("packages/realm-host/dist/realm-bootstrap.js"),
      ) });
    } else if (file === "application.js" || file === "harness.js") {
      await route.fulfill({ contentType: "text/javascript", body: file === "harness.js" ? harness : application });
    } else if (file === "index.html" || file === "realm.html") {
      await route.fulfill({ contentType: "text/html", body: file === "index.html" ? html : "<!doctype html><html><head></head><body></body></html>" });
    } else {
      await route.fulfill({ status: 404, body: "Unknown production fixture resource" });
    }
  });
  await page.goto(`${prefix}index.html`);
  await page.waitForFunction(() => window.__runtimeProductionProbe__?.ready
    || window.__runtimeProductionProbe__?.error);
  const result = await page.evaluate(() => {
    const probe = window.__runtimeProductionProbe__!;
    const host = document.querySelector<HTMLElement>("micro-app-host");
    const iframe = host?.querySelector("iframe");
    const frame = iframe?.contentWindow as (Window & typeof globalThis) | undefined;
    const app = host?.shadowRoot?.querySelector("#canonical-app");
    return {
      exports: probe.exports, executableExports: probe.executableExports, error: probe.error,
      actualRealm: Boolean(frame && frame !== window && frame.Array !== Array),
      iframeHidden: iframe?.hidden,
      applicationGlobal: frame && Reflect.get(frame, "__canonicalRealmOnly__"),
      applicationPrototype: frame && Reflect.get(frame.Array.prototype, "__canonicalRealmOnly__"),
      hostGlobal: Reflect.get(window, "__canonicalRealmOnly__"),
      hostPrototype: Reflect.get(Array.prototype, "__canonicalRealmOnly__"),
      documentEscaped: frame?.document.querySelector("#host-sentinel") !== null,
      inShadow: Boolean(app), ownerIsHost: app?.ownerDocument === document,
      text: app?.textContent, applicationColor: app && getComputedStyle(app).color,
      hostColor: getComputedStyle(document.querySelector("#host-sentinel")!).color,
    };
  });
  expect(result).toEqual({
    exports: manifest.exports, executableExports: true, error: undefined,
    actualRealm: true, iframeHidden: true,
    applicationGlobal: "application", applicationPrototype: "application",
    hostGlobal: undefined, hostPrototype: undefined, documentEscaped: false,
    inShadow: true, ownerIsHost: true, text: "Production application",
    applicationColor: "rgb(70, 80, 90)", hostColor: "rgb(10, 20, 30)",
  });
  expect(served.has(entry!.file)).toBe(true);
  await page.evaluate(() => window.__runtimeProductionProbe__!.update());
  await expect(page.locator("micro-app-host #canonical-app")).toHaveText("Updated production application");
  await page.evaluate(() => window.__runtimeProductionProbe__!.destroy());
  await expect(page.locator("micro-app-host, iframe")).toHaveCount(0);
  expect(errors).toEqual([]);
});

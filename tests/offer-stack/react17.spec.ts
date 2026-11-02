import { expect, test, isolateBrowserProcess } from "../e2e/browser-process-fixture";

isolateBrowserProcess(import.meta.url);
type State = {
  runtime: import("@island-chain/runtime").MicroRuntime;
  handle: import("@island-chain/contracts").AppHandle<{ title: string }>;
};
declare global { interface Window { __react17State: State; __react17ServerNode: Element | null } }

for (const type of ["html", "module"] as const) {
  test(`React 17 legacy ${type} supports updates, portals, remounts and cleanup`, async ({ page }) => {
    await page.goto("/benchmark.html");
    await page.waitForFunction(() => Boolean(window.__createMicroFrameBenchmarkRuntime__));
    await page.evaluate(async (type) => {
      const runtime = window.__createMicroFrameBenchmarkRuntime__!({ storage: { persistent: false } });
      const container = document.body.appendChild(document.createElement("section"));
      const entry = type === "html"
        ? { type, url: "http://127.0.0.1:6398/micro.html", globalName: "IslandReact17" }
        : { type, url: "http://127.0.0.1:6398/assets/lifecycle.js" };
      const handle = await runtime.mountApp({ name: "react17", container, entry, props: { title: "React 17 orders" } });
      window.__react17State = { runtime, handle };
    }, type);
    await expect(page.locator("[data-react-version]")).toHaveText("17.0.2");
    await page.getByRole("button", { name: "Count: 0", exact: true }).click();
    await page.evaluate(() => window.__react17State.handle.update({ title: "Updated React 17" }));
    await expect(page.getByRole("heading")).toHaveText("Updated React 17");
    await expect(page.getByRole("button", { name: "Count: 1", exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Open React 17 portal" }).click();
    await expect(page.getByRole("dialog", { name: "React 17 portal" })).toBeVisible();
    expect(await page.evaluate(() => {
      const host = document.querySelector("micro-app-host")!;
      const realm = host.querySelector("iframe")!.contentWindow as Window & typeof globalThis;
      return {
        localPortal: Boolean(host.shadowRoot!.querySelector("[role=dialog]")),
        hostPortal: Boolean(document.querySelector("[role=dialog]")),
        realm: Reflect.get(realm, "__react17Realm"),
        hostRealm: Reflect.get(window, "__react17Realm"),
      };
    })).toEqual({ localPortal: true, hostPortal: false, realm: true, hostRealm: undefined });
    await page.evaluate(async () => { await window.__react17State.handle.unmount(); await window.__react17State.handle.mount(); });
    await expect(page.getByRole("button", { name: "Count: 0", exact: true })).toBeVisible();
    await expect(page.getByRole("dialog", { name: "React 17 portal" })).toHaveCount(0);
    await page.evaluate(() => window.__react17State.runtime.destroy());
    await expect(page.locator("micro-app-host, iframe")).toHaveCount(0);
  });
}

test("React 17 legacy hydration reuses server nodes and preserves state across immediate updates", async ({ page }) => {
  await page.goto("/react17-ssr");
  await page.waitForFunction(() => Boolean(window.__createMicroFrameBenchmarkRuntime__));
  await page.evaluate(async () => {
    window.__react17ServerNode = document.querySelector("micro-app-host")!.shadowRoot!.querySelector("article");
    const runtime = window.__createMicroFrameBenchmarkRuntime__!({ storage: { persistent: false } });
    const handle = await runtime.mountApp({
      name: "react17-hydration", container: document.querySelector<HTMLElement>("#ssr-slot")!,
      entry: { type: "module", url: "http://127.0.0.1:6398/assets/lifecycle.js" },
      hydration: { key: "react17", onMismatch: "error" }, props: { title: "Server React 17" },
    });
    window.__react17State = { runtime, handle };
    await handle.update({ title: "Hydrated React 17" });
  });
  await expect(page.getByRole("heading")).toHaveText("Hydrated React 17");
  expect(await page.evaluate(() => document.querySelector("micro-app-host")!.shadowRoot!.querySelector("article") === window.__react17ServerNode)).toBe(true);
  await page.getByRole("button", { name: "Count: 0", exact: true }).click();
  await page.evaluate(() => window.__react17State.handle.update({ title: "Updated after interaction" }));
  await expect(page.getByRole("heading")).toHaveText("Updated after interaction");
  await expect(page.getByRole("button", { name: "Count: 1", exact: true })).toBeVisible();
  await page.evaluate(() => window.__react17State.runtime.destroy());
  await expect(page.locator("micro-app-host, iframe")).toHaveCount(0);
});

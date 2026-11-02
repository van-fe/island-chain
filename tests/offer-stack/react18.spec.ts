import { expect, test, isolateBrowserProcess } from "../e2e/browser-process-fixture";

isolateBrowserProcess(import.meta.url);
type State = {
  runtime: import("@island-chain/runtime").MicroRuntime;
  handle: import("@island-chain/contracts").AppHandle<{ title: string; fail?: boolean }>;
};
declare global { interface Window { __react18State: State; __react18ServerNode: Element | null } }

for (const type of ["html", "module"] as const) {
  test(`React 18 ${type} supports StrictMode, updates, portals and remount cleanup`, async ({ page }) => {
    await page.goto("/benchmark.html");
    await page.waitForFunction(() => Boolean(window.__createMicroFrameBenchmarkRuntime__));
    await page.evaluate(async (type) => {
      const runtime = window.__createMicroFrameBenchmarkRuntime__!({ storage: { persistent: false } });
      const container = document.body.appendChild(document.createElement("section"));
      const handle = await runtime.mountApp({ name: "react18", container,
        entry: { type, url: `http://127.0.0.1:6397/${type === "html" ? "micro.html" : "assets/lifecycle.js"}` },
        props: { title: "React 18 orders" } });
      window.__react18State = { runtime, handle };
    }, type);
    await expect(page.locator("[data-react-version]")).toHaveText("18.3.1");
    await page.getByRole("button", { name: "Count: 0", exact: true }).click();
    await page.evaluate(() => window.__react18State.handle.update({ title: "Updated React 18" }));
    await expect(page.getByRole("heading")).toHaveText("Updated React 18");
    await expect(page.getByRole("button", { name: "Count: 1", exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Open React 18 portal" }).click();
    await expect(page.getByRole("dialog", { name: "React 18 portal" })).toBeVisible();
    expect(await page.evaluate(() => {
      const host = document.querySelector("micro-app-host")!;
      const realm = host.querySelector("iframe")!.contentWindow as Window & typeof globalThis;
      return { localPortal: Boolean(host.shadowRoot!.querySelector("[role=dialog]")),
        hostPortal: Boolean(document.querySelector("[role=dialog]")),
        realm: Reflect.get(realm, "__react18Realm"), hostRealm: Reflect.get(window, "__react18Realm") };
    })).toEqual({ localPortal: true, hostPortal: false, realm: true, hostRealm: undefined });
    await page.evaluate(async () => { await window.__react18State.handle.unmount(); await window.__react18State.handle.mount(); });
    await expect(page.getByRole("button", { name: "Count: 0", exact: true })).toBeVisible();
    await page.evaluate(() => window.__react18State.runtime.destroy());
    await expect(page.locator("micro-app-host, iframe")).toHaveCount(0);
  });
}

test("React 18 hydration reuses server nodes, updates immediately and preserves interaction state", async ({ page }) => {
  await page.goto("/react18-ssr");
  await page.waitForFunction(() => Boolean(window.__createMicroFrameBenchmarkRuntime__));
  await page.evaluate(async () => {
    window.__react18ServerNode = document.querySelector("micro-app-host")!.shadowRoot!.querySelector("article");
    const runtime = window.__createMicroFrameBenchmarkRuntime__!({ storage: { persistent: false } });
    const handle = await runtime.mountApp({ name: "react18-hydration", container: document.querySelector<HTMLElement>("#ssr-slot")!,
      entry: { type: "module", url: "http://127.0.0.1:6397/assets/lifecycle.js" },
      hydration: { key: "react18", onMismatch: "error" }, props: { title: "Server React 18" } });
    window.__react18State = { runtime, handle };
    await handle.update({ title: "Hydrated React 18" });
  });
  await expect(page.getByRole("heading")).toHaveText("Hydrated React 18");
  expect(await page.evaluate(() => document.querySelector("micro-app-host")!.shadowRoot!.querySelector("article") === window.__react18ServerNode)).toBe(true);
  await page.getByRole("button", { name: "Count: 0", exact: true }).click();
  await expect(page.getByRole("button", { name: "Count: 1", exact: true })).toBeVisible();
  await page.evaluate(() => window.__react18State.runtime.destroy());
  await expect(page.locator("micro-app-host, iframe")).toHaveCount(0);
});

test("React 18 fatal hydration errors reject and release the Realm without waiting for lifecycle timeout", async ({ page }) => {
  await page.goto("/react18-ssr");
  await page.waitForFunction(() => Boolean(window.__createMicroFrameBenchmarkRuntime__));
  const result = await page.evaluate(async () => {
    const runtime = window.__createMicroFrameBenchmarkRuntime__!({ storage: { persistent: false }, timeouts: { lifecycle: 10_000 } });
    const start = performance.now();
    try {
      await runtime.mountApp({ name: "react18-hydration", container: document.querySelector<HTMLElement>("#ssr-slot")!,
        entry: { type: "module", url: "http://127.0.0.1:6397/assets/lifecycle.js" },
        hydration: { key: "react18", onMismatch: "error" }, props: { title: "Server React 18", fail: true } });
      return { message: "unexpected success", elapsed: performance.now() - start };
    } catch (error) { return { message: String(error), elapsed: performance.now() - start }; }
    finally { await runtime.destroy(); }
  });
  expect(result.message).toContain("React 18 hydration rejected");
  expect(result.elapsed).toBeLessThan(8_000);
  await expect(page.locator("micro-app-host, iframe")).toHaveCount(0);
});

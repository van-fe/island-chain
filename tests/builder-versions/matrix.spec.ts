import { readFileSync } from "node:fs";
import type { AppEntry, AppHandle } from "@island-chain/contracts";
import type { MicroRuntime, RuntimeOptions } from "@island-chain/runtime";
import { expect, isolateBrowserProcess, test } from "../e2e/browser-process-fixture";

isolateBrowserProcess(import.meta.url);
interface BuilderApplication {
  id: string;
  tool: string;
  version: string;
  variant: string;
  host: string;
  hostVersion: string;
  entry: Exclude<AppEntry, string>;
  props?: Record<string, unknown>;
}
const matrix = JSON.parse(readFileSync(".artifacts/builder-versions/matrix.json", "utf8")) as { apps: BuilderApplication[] };
declare global {
  interface Window {
    __builderCreateRuntime?: (options?: RuntimeOptions) => MicroRuntime;
    __builderHostVersion?: string;
    __builderMatrixState?: { runtime: MicroRuntime; handle: AppHandle<{ title: string }> };
  }
}

test.afterEach(async ({ page }) => {
  await page.evaluate(async () => { await window.__builderMatrixState?.runtime.destroy(); });
  await expect(page.locator("micro-app-host, iframe")).toHaveCount(0);
});

for (const app of matrix.apps) {
  test(`${app.tool} ${app.version} ${app.variant}: actual artifacts retain lifecycle, styles, lazy assets and isolation`, async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto(app.host);
    await page.waitForFunction(() => typeof window.__builderCreateRuntime === "function");
    expect(await page.evaluate(() => window.__builderHostVersion)).toBe(app.hostVersion);
    await page.evaluate(async (app) => {
      const runtime = window.__builderCreateRuntime!({ storage: { persistent: false } });
      const container = document.body.appendChild(document.createElement("section"));
      const handle = await runtime.mountApp({
        name: `${app.id}-${app.variant}`, container,
        entry: { ...app.entry, url: new URL(app.entry.url, location.href).href },
        props: { ...app.props, title: `Builder ${app.id}` },
      });
      window.__builderMatrixState = { runtime, handle };
    }, app);
    await expect(page.locator("[data-builder-title]")).toHaveText(`Builder ${app.id}`);
    await expect(page.locator("[data-builder-root]")).toHaveCSS("color", "rgb(20, 80, 120)");
    await page.getByRole("button", { name: "Count: 0", exact: true }).click();
    await expect(page.getByRole("button", { name: "Count: 1", exact: true })).toBeVisible();
    await page.evaluate(() => window.__builderMatrixState!.handle.update({ title: "Updated builder" }));
    await expect(page.locator("[data-builder-title]")).toHaveText("Updated builder");
    await expect(page.getByRole("button", { name: "Count: 1", exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Load lazy", exact: true }).click();
    await expect(page.locator("[data-builder-lazy]")).toHaveText("Lazy ready");
    await expect(page.locator("[data-builder-lazy]")).toHaveCSS("background-color", "rgb(12, 34, 56)");
    if (app.tool !== "umi") {
      await expect.poll(() => page.locator("[data-builder-asset]").evaluate((image) => (image as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
    }
    expect(await page.evaluate((id) => {
      const host = document.querySelector("micro-app-host")!;
      const realm = host.querySelector("iframe")!.contentWindow as Window & typeof globalThis;
      return { marker: Reflect.get(realm, "__builderRealm") === id, leakedMarker: Reflect.has(window, "__builderRealm"),
        ownRoot: Boolean(host.shadowRoot!.querySelector("[data-builder-root]")), leakedRoot: Boolean(document.querySelector("[data-builder-root]")) };
    }, app.id)).toEqual({ marker: true, leakedMarker: false, ownRoot: true, leakedRoot: false });
    await page.evaluate(async () => { const state = window.__builderMatrixState!; await state.handle.unmount(); await state.handle.mount(); });
    await expect(page.getByRole("button", { name: "Count: 0", exact: true })).toBeVisible();
    await expect(page.locator("[data-builder-root]")).toHaveCSS("color", "rgb(20, 80, 120)");
    expect(errors).toEqual([]);
  });
}

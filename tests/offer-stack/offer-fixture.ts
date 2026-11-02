import type { Page } from "@playwright/test";
import { expect } from "../e2e/browser-process-fixture";

type LibraryOfferState = {
  runtime: import("@island-chain/runtime").MicroRuntime;
  handle: import("@island-chain/contracts").AppHandle<{ title: string; base: string; history: string }>;
};
declare global { interface Window { __libraryOfferState: LibraryOfferState } }

export async function mountOfferLibraries(page: Page): Promise<void> {
  await page.goto("/benchmark.html");
  await page.waitForFunction(() => Boolean(window.__createMicroFrameBenchmarkRuntime__));
  await page.evaluate(async () => {
    const runtime = window.__createMicroFrameBenchmarkRuntime__!({ storage: { persistent: false }, realmDocumentUrl: "/offer-stack/" });
    const container = document.body.appendChild(document.createElement("section"));
    const handle = await runtime.mountApp({
      name: "offer-stack", container,
      entry: { type: "html", url: "http://127.0.0.1:6396/", globalName: "offerStack" },
      props: { title: "Offer library compatibility", base: "/offer-stack", history: "browser" },
    });
    window.__libraryOfferState = { runtime, handle };
  });
  await expect(page.getByRole("heading", { name: "Offer library compatibility", exact: true })).toBeVisible();
  await expect(page.locator("[data-library-probes]")).toBeVisible();
}

export async function destroyOfferLibraries(page: Page): Promise<void> {
  await page.evaluate(async () => { await window.__libraryOfferState?.runtime.destroy(); });
  await expect(page.locator("micro-app-host, iframe")).toHaveCount(0);
}

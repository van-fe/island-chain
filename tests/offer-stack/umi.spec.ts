import { expect, test, isolateBrowserProcess } from "../e2e/browser-process-fixture";
import type { Page } from "@playwright/test";

isolateBrowserProcess(import.meta.url);
type OfferState = {
  runtime: import("@island-chain/runtime").MicroRuntime;
  handle: import("@island-chain/contracts").AppHandle<{ title: string; base: string; history: string | { type: "memory"; initialEntries: string[] } }>;
};
declare global { interface Window { __offerState: OfferState } }

async function mountOffer(page: Page, historyMode: "browser" | "memory" = "browser") {
  await page.goto("/benchmark.html");
  await page.waitForFunction(() => Boolean(window.__createMicroFrameBenchmarkRuntime__));
  await page.evaluate(async (historyMode) => {
    const runtime = window.__createMicroFrameBenchmarkRuntime__!({ storage: { persistent: false },
      ...(historyMode === "browser" ? { realmDocumentUrl: "/offer-stack/" } : {}) });
    const slot = document.body.appendChild(document.createElement("section"));
    const handle = await runtime.mountApp({ name: "offer-stack", container: slot,
      entry: { type: "html", url: "http://127.0.0.1:6396/", globalName: "offerStack" },
      props: { title: "Offer admin stack", base: "/offer-stack",
        history: historyMode === "browser" ? "browser" : { type: "memory" as const, initialEntries: ["/offer-stack/"] } } });
    window.__offerState = { runtime, handle };
  }, historyMode);
  await expect(page.getByRole("heading", { name: "Offer admin stack", exact: true })).toBeVisible();
}

test.afterEach(async ({ page }) => {
  await page.evaluate(async () => { await window.__offerState?.runtime.destroy(); });
  await expect(page.locator("micro-app-host, iframe")).toHaveCount(0);
});

test("Umi memory history works with the default Runtime Realm and preserves the host URL", async ({ page }) => {
  await mountOffer(page, "memory");
  const hostUrl = page.url();
  await page.getByRole("button", { name: "Open lazy details" }).click();
  await expect(page.getByRole("heading", { name: "Lazy offer details", exact: true })).toBeVisible();
  expect(page.url()).toBe(hostUrl);
});

test("Umi 4 production HTML preserves React 17, DVA, lazy routes, Less and application props", async ({ page }) => {
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  await mountOffer(page);
  const hostUrl = page.url();
  await page.getByRole("button", { name: "DVA count: 0", exact: true }).click();
  await expect(page.getByRole("button", { name: "DVA count: 1", exact: true })).toBeVisible();
  await page.evaluate(() => window.__offerState.handle.update({ title: "Updated offer stack" }));
  await expect(page.getByRole("heading", { name: "Updated offer stack", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "DVA count: 1", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Open lazy details" }).click();
  await expect(page.locator("[data-offer-details]")).toBeVisible();
  expect(await page.locator("[data-offer-details]").evaluate((element) => getComputedStyle(element).borderTopColor)).toBe("rgb(22, 100, 255)");
  expect(page.url()).toBe(hostUrl);
  await page.getByRole("button", { name: "Back to offers" }).click();
  await expect(page.getByRole("button", { name: "DVA count: 1", exact: true })).toBeVisible();
  expect(await page.evaluate(() => {
    const host = document.querySelector("micro-app-host")!;
    const realm = host.querySelector("iframe")!.contentWindow as Window & typeof globalThis;
    return { versions: Reflect.get(realm, "__offerStackRealm"), hostMarker: Reflect.get(window, "__offerStackRealm"),
      localNodes: host.shadowRoot!.querySelector("main") instanceof realm.HTMLElement,
      hostNodes: document.querySelector("[data-offer-stack]"), path: realm.location.pathname };
  })).toEqual({ versions: { react: "17.0.2", umi: "4.7.25" }, hostMarker: undefined, localNodes: true, hostNodes: null, path: "/offer-stack/" });
  await page.evaluate(async () => { await window.__offerState.handle.unmount(); await window.__offerState.handle.mount(); });
  await expect(page.getByRole("button", { name: "DVA count: 0", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "DVA count: 0", exact: true }).click();
  await expect(page.getByRole("button", { name: "DVA count: 1", exact: true })).toBeVisible();
  expect(pageErrors).toEqual([]);
});

test("Ant Design 4 Form, Select, Tooltip, Modal and antd-mobile Popup retain isolated DOM and motion", async ({ page }) => {
  await mountOffer(page);
  await page.getByLabel("Candidate", { exact: true }).fill("Grace");
  await page.locator(".offer-stack-form .ant-select-selector").click();
  await page.locator(".ant-select-item-option").filter({ hasText: "Mobile offer" }).click();
  await page.getByRole("button", { name: "Submit offer form" }).click();
  await expect(page.locator("[data-offer-submitted]")).toHaveText('{"name":"Grace","channel":"mobile"}');
  await page.getByRole("button", { name: "Show offer tooltip" }).hover();
  await expect(page.locator(".ant-tooltip")).toBeVisible();
  await expect(page.locator(".ant-tooltip-inner")).toHaveText("Offer tooltip");
  await page.getByRole("button", { name: "Open offer modal" }).click();
  await expect(page.getByRole("dialog", { name: "Offer modal" })).toBeVisible();
  expect(await page.evaluate(() => {
    const host = document.querySelector("micro-app-host")!;
    const modal = host.shadowRoot!.querySelector(".ant-modal-wrap")!;
    const bounds = modal.getBoundingClientRect();
    return { local: Boolean(modal), leaked: Boolean(document.querySelector(".ant-modal-wrap")),
      coversViewport: bounds.width >= innerWidth - 2 && bounds.height >= innerHeight - 2 };
  })).toEqual({ local: true, leaked: false, coversViewport: true });
  await page.getByRole("button", { name: "OK", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "Offer modal" })).toBeHidden();
  await page.getByRole("button", { name: "Open mobile popup" }).click();
  await expect(page.locator(".adm-popup").getByText("Mobile offer popup", { exact: true })).toBeVisible();
  expect(await page.evaluate(() => Boolean(document.querySelector("micro-app-host")!.shadowRoot!.querySelector(".adm-popup")) && !document.querySelector(".adm-popup"))).toBe(true);
  await page.getByRole("button", { name: "Close mobile popup" }).click();
  await expect(page.locator(".adm-popup")).toBeHidden();
});

test("Umi production standalone build uses its own renderer without a host", async ({ page }) => {
  await page.goto("http://127.0.0.1:6399/");
  await expect(page.getByRole("heading", { name: "Offer stack standalone", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "DVA count: 0", exact: true }).click();
  await expect(page.getByRole("button", { name: "DVA count: 1", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Open lazy details" }).click();
  await expect(page.getByRole("heading", { name: "Lazy offer details", exact: true })).toBeVisible();
});

test("Umi renderer releases host Document delegation listeners on destroy", async ({ page }) => {
  await page.addInitScript(() => {
    if (window !== window.top) return;
    const listeners = new Set<EventListenerOrEventListenerObject>();
    const addDescriptor = Object.getOwnPropertyDescriptor(document, "addEventListener");
    const removeDescriptor = Object.getOwnPropertyDescriptor(document, "removeEventListener");
    const nativeAdd = document.addEventListener;
    const nativeRemove = document.removeEventListener;
    Object.defineProperty(document, "addEventListener", { configurable: true, value(type: string, listener: EventListenerOrEventListenerObject | null, options?: boolean | AddEventListenerOptions) {
      if (type === "selectionchange" && listener) listeners.add(listener);
      nativeAdd.call(document, type, listener!, options);
    } });
    Object.defineProperty(document, "removeEventListener", { configurable: true, value(type: string, listener: EventListenerOrEventListenerObject | null, options?: boolean | EventListenerOptions) {
      if (type === "selectionchange" && listener) listeners.delete(listener);
      nativeRemove.call(document, type, listener!, options);
    } });
    Reflect.set(window, "__offerDocumentProbe", { listeners, restore() {
      if (addDescriptor) Object.defineProperty(document, "addEventListener", addDescriptor);
      else Reflect.deleteProperty(document, "addEventListener");
      if (removeDescriptor) Object.defineProperty(document, "removeEventListener", removeDescriptor);
      else Reflect.deleteProperty(document, "removeEventListener");
    } });
  });
  try {
    await mountOffer(page);
    await page.evaluate(() => window.__offerState.runtime.destroy());
    expect(await page.evaluate(() => Reflect.get(window, "__offerDocumentProbe").listeners.size)).toBe(0);
  } finally {
    await page.evaluate(() => Reflect.get(window, "__offerDocumentProbe")?.restore());
  }
});

test("private components match Offer's installed version and integrate with the real Ant Design Form", async ({ page }) => {
  test.skip(!process.env.OFFER_ADMIN_ROOT, "Set OFFER_ADMIN_ROOT to verify installed private components.");
  await mountOffer(page);
  await expect(page.locator('[data-private-components="1.3.2-offer.alpha.20"]')).toBeVisible();
  const amount = page.getByLabel("Private amount", { exact: true });
  await expect(amount).toHaveValue("1,200.50");
  await amount.click();
  await expect(amount).toHaveValue("1200.5");
  await amount.press("ControlOrMeta+A");
  await amount.pressSequentially("3456.78", { delay: 15 });
  await expect(amount).toHaveValue("3456.78");
  await amount.press("Tab");
  await expect(amount).toHaveValue("3,456.78");
  await page.locator("[data-private-components] .ant-select-selector").click();
  await page.locator(".ant-select-item-option").filter({ hasText: "Mobile offer" }).click();
  await expect(page.locator("[data-private-values]")).toHaveText('{"amount":"3456.78","channel":"mobile"}');
  await page.getByRole("button", { name: "Submit private form" }).click();
  await expect(page.locator("[data-private-submitted]")).toHaveText('{"amount":"3456.78","channel":"mobile"}');
});

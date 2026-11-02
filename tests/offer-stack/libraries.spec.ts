import { expect, test, isolateBrowserProcess } from "../e2e/browser-process-fixture";
import { destroyOfferLibraries, mountOfferLibraries } from "./offer-fixture";

isolateBrowserProcess(import.meta.url);
test.afterEach(async ({ page }) => destroyOfferLibraries(page));

test("React Quill 2 edits actual contenteditable text inside the Offer Realm and ShadowRoot", async ({ page }) => {
  await mountOfferLibraries(page);
  const editor = page.locator("[data-library-probes] .ql-editor");
  await expect(editor).toHaveAttribute("contenteditable", "true");
  await editor.click();
  await editor.press("ControlOrMeta+A");
  await editor.pressSequentially("Offer compatibility edited", { delay: 15 });
  await expect(page.locator("[data-library-editor-text]")).toHaveText("Offer compatibility edited");
  await expect(editor).toHaveText("Offer compatibility edited");
  expect(await page.evaluate(() => {
    const host = document.querySelector("micro-app-host")!;
    return { local: Boolean(host.shadowRoot!.querySelector(".ql-editor")), leaked: Boolean(document.querySelector(".ql-editor")) };
  })).toEqual({ local: true, leaked: false });
});

test("react-virtualized scrolls to distant rows and selects without materializing the full list", async ({ page }) => {
  await mountOfferLibraries(page);
  const list = page.locator("[data-library-virtual-list] .ReactVirtualized__Grid");
  await list.focus();
  await list.press("End");
  await expect.poll(() => list.evaluate((element) => Math.abs(element.scrollHeight - element.clientHeight - element.scrollTop))).toBeLessThanOrEqual(1);
  await expect.poll(() => list.evaluate((element) => element.scrollTop)).toBeGreaterThan(10000);
  const index = await list.evaluate((element) => Math.ceil(element.scrollTop / 36));
  expect(index).toBeGreaterThan(200);
  await page.getByRole("gridcell", { name: `Select virtual row ${index}`, exact: true }).click();
  await expect(page.locator("[data-library-virtual-selected]")).toHaveText(`Selected virtual row ${index}`);
  expect(await page.locator("[data-virtual-row]").count()).toBeLessThan(30);
  expect(await page.evaluate(() => document.querySelector("[data-virtual-row]"))).toBeNull();
});

test("react-custom-scrollbars processes native scrolling and animation-frame position updates", async ({ page }) => {
  await mountOfferLibraries(page);
  const view = page.locator("[data-library-scroll-view]");
  await view.hover();
  await page.mouse.wheel(0, 640);
  await expect.poll(() => view.evaluate((element) => {
    const output = element.closest("section")!.querySelector("[data-library-scroll-top]");
    return { scrolled: element.scrollTop > 0, matches: Number(output?.textContent) === Math.round(element.scrollTop) };
  })).toEqual({ scrolled: true, matches: true });
  expect(await page.evaluate(() => Boolean(document.querySelector("[data-library-scroll-view]")))).toBe(false);
});

test("react-portal and react-transition-group preserve entry and exit lifecycle inside the application", async ({ page }) => {
  await mountOfferLibraries(page);
  await page.getByRole("button", { name: "Open library portal", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Offer library portal", exact: true });
  await expect(dialog).toBeVisible();
  await expect(page.locator("[data-library-transition-phases]")).toHaveText("entering,entered");
  expect(await page.evaluate(() => {
    const host = document.querySelector("micro-app-host")!;
    return { local: Boolean(host.shadowRoot!.querySelector(".offer-library-portal")), leaked: Boolean(document.querySelector(".offer-library-portal")) };
  })).toEqual({ local: true, leaked: false });
  await page.getByRole("button", { name: "Close library portal", exact: true }).click();
  await expect(page.locator("[data-library-transition-phases]")).toHaveText("entering,entered,exiting,exited");
  await expect(dialog).toHaveCount(0);
});

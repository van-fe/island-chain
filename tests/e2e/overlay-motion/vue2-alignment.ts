import type { Page } from "@playwright/test";
import { expect, test } from "../browser-process-fixture";

export async function checkVue2Alignment({ page }: { page: Page }) {
  await page.goto("/");
  await expect(page.locator("#runtime-status")).toHaveText("mounted 4 applications");

  const motion = await page.evaluate(async () => {
    const shadow = document.querySelector('micro-app-host[data-micro-app="vue2-console"]')!.shadowRoot!;
    await document.fonts.ready;
    const samples: { at: number; top: number; entering: boolean }[] = [];
    const startedAt = performance.now();
    const sample = () => {
      const wrapper = shadow.querySelector<HTMLElement>(".el-dialog__wrapper");
      if (!wrapper?.getClientRects().length) return;
      const entering = wrapper.classList.contains("dialog-fade-enter-active");
      samples.push({ at: performance.now() - startedAt, top: wrapper.getBoundingClientRect().top, entering });
      return entering;
    };

    // A busy renderer can deliver its first rAF after the entire 300 ms animation.
    // Record the first visible enter state as soon as Vue updates the wrapper.
    const observer = new MutationObserver(() => {
      if (sample()) observer.disconnect();
    });
    observer.observe(shadow, { subtree: true, childList: true, attributes: true, attributeFilter: ["class", "style"] });
    shadow.querySelector<HTMLButtonElement>("[data-open-overlay='vue2']")!.click();

    // Require both 450 ms of observation and eleven visible host frames.
    let frames = 0;
    try {
      while (performance.now() - startedAt < 5_000) {
        await new Promise(requestAnimationFrame);
        const entering = sample();
        if (entering === undefined) continue;
        frames++;
        if (performance.now() - startedAt >= 450 && frames > 10 && !entering) return { samples, frames };
      }
      throw new Error(`Vue 2 dialog did not settle: ${JSON.stringify(samples)}`);
    } finally {
      observer.disconnect();
    }
  });

  await test.info().attach("vue2-dialog-frames", {
    body: JSON.stringify(motion),
    contentType: "application/json",
  });
  const { samples, frames } = motion;
  expect(samples.some(({ entering, top }) => entering && top < 0)).toBe(true);
  const frameDeltas = samples.slice(1).map(({ top }, index) => top - samples[index]!.top);
  expect(frames).toBeGreaterThan(10);
  expect(Math.min(...frameDeltas)).toBeGreaterThanOrEqual(-2);
  expect(samples.at(-1)!.top).toBeCloseTo(0, 0);
}

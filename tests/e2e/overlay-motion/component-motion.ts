import type { Page } from "@playwright/test";
import { expect, test } from "../browser-process-fixture";

export async function checkComponentMotion({ page }: { page: Page }) {
  test.setTimeout(60_000);
  await page.goto("/");
  await expect(page.locator("#runtime-status")).toHaveText("mounted 4 applications");

  const vueTokens = await page.evaluate(() => {
    const host = document.querySelector<HTMLElement>(
      'micro-app-host[data-micro-app="vue-profile"]',
    )!;
    const app = host.shadowRoot!.querySelector<HTMLElement>(".customer-app")!;
    const compatibilityStyle = host.shadowRoot!.querySelector<HTMLTemplateElement>(
      "[data-micro-document-tokens]",
    );
    return {
      duration: getComputedStyle(app).getPropertyValue("--el-transition-duration").trim(),
      fastDuration: getComputedStyle(app).getPropertyValue("--el-transition-duration-fast").trim(),
      hasCompatibilityRule: compatibilityStyle?.textContent?.includes("--el-transition-duration:.3s") ?? false,
    };
  });
  expect(vueTokens).toEqual({
    duration: ".3s",
    fastDuration: ".2s",
    hasCompatibilityRule: true,
  });

  await page.evaluate(() => {
    for (const name of ["react-dashboard", "vue-profile", "vue2-console"]) {
      const host = document.querySelector<HTMLElement>(`micro-app-host[data-micro-app="${name}"]`)!;
      host.dataset.motionEvents = "";
      host.dataset.motionTimeline = "[]";
      for (const eventName of [
        "animationstart",
        "animationend",
        "animationcancel",
        "transitionstart",
        "transitionend",
        "transitioncancel",
      ]) {
        host.shadowRoot!.addEventListener(eventName, (event) => {
          const motionEvent = event as AnimationEvent & TransitionEvent;
          host.dataset.motionEvents += [
            event.type,
            motionEvent.animationName || motionEvent.propertyName || "unknown",
          ].join(":") + "|";
          const timeline = JSON.parse(host.dataset.motionTimeline ?? "[]") as Array<Record<string, unknown>>;
          timeline.push({
            type: event.type,
            name: motionEvent.animationName || motionEvent.propertyName || "unknown",
            at: performance.now(),
          });
          host.dataset.motionTimeline = JSON.stringify(timeline);
        }, true);
      }
    }
  });

  await page.locator("[data-open-overlay='react']").click();
  await expect(page.locator(".ant-modal-wrap")).toBeVisible();
  await expect(page.locator('micro-app-host[data-micro-app="react-dashboard"]')).toHaveAttribute(
    "data-micro-global-overlay",
    "",
  );
  await page.locator(".ant-modal-close").click();
  await expect.poll(() => page.evaluate(() =>
    document.querySelector<HTMLElement>('micro-app-host[data-micro-app="react-dashboard"]')
      ?.dataset.motionEvents ?? "",
  )).toContain("antZoomOut");
  await expect.poll(() => page.evaluate(() => {
    const shadow = document.querySelector<HTMLElement>(
      'micro-app-host[data-micro-app="react-dashboard"]',
    )!.shadowRoot!;
    return [...shadow.querySelectorAll<HTMLElement>(".ant-modal-mask,.ant-modal-wrap")].flatMap((element) => {
      const style = getComputedStyle(element);
      if (style.display === "none" || style.visibility === "hidden" || style.pointerEvents === "none") return [];
      return [{
        className: element.className,
        animationName: style.animationName,
        animationDuration: style.animationDuration,
        opacity: style.opacity,
        pointerEvents: style.pointerEvents,
      }];
    });
  })).toEqual([]);
  await expect(page.locator('micro-app-host[data-micro-app="react-dashboard"]')).not.toHaveAttribute(
    "data-micro-global-overlay",
    "",
  );

  await page.locator("[data-open-overlay='vue3-dialog']").click();
  await expect.poll(() => page.evaluate(() =>
    document.querySelector<HTMLElement>('micro-app-host[data-micro-app="vue-profile"]')
      ?.dataset.motionEvents ?? "",
  )).toContain("animationstart:modal-fade-in");
  await expect.poll(() => page.evaluate(() =>
    document.querySelector<HTMLElement>('micro-app-host[data-micro-app="vue-profile"]')
      ?.dataset.motionEvents ?? "",
  )).toMatch(/animation(?:end|cancel):modal-fade-in/);
  const vueDialogMotion = await page.evaluate(() => {
    const host = document.querySelector<HTMLElement>('micro-app-host[data-micro-app="vue-profile"]')!;
    const timeline = JSON.parse(host.dataset.motionTimeline ?? "[]") as Array<{
      type: string;
      name: string;
      at: number;
    }>;
    const start = timeline.find((event) =>
      event.type === "animationstart" && event.name === "modal-fade-in"
    );
    const terminal = timeline.find((event) =>
      (event.type === "animationend" || event.type === "animationcancel")
        && event.name === "modal-fade-in"
    );
    return {
      duration: start && terminal ? terminal.at - start.at : 0,
      terminal: terminal?.type,
    };
  });
  const expectedVueDurationMs = vueTokens.duration.endsWith("ms")
    ? Number.parseFloat(vueTokens.duration)
    : Number.parseFloat(vueTokens.duration) * 1_000;
  expect(vueDialogMotion.duration).toBeGreaterThanOrEqual(expectedVueDurationMs - 50);
  expect(vueDialogMotion.terminal).toMatch(/^animation(?:end|cancel)$/);
  // Vue can finish its transition bookkeeping after the native animation event.
  const vueOverlay = page.locator('micro-app-host[data-micro-app="vue-profile"] .vue-scoped-overlay.el-modal-dialog');
  await expect(vueOverlay).not.toHaveClass(/\bdialog-fade-enter-/);
  await expect(vueOverlay).toBeVisible();
  const vueDialogLayout = await page.evaluate(() => {
    const host = document.querySelector<HTMLElement>('micro-app-host[data-micro-app="vue-profile"]')!;
    const dialog = host.shadowRoot!.querySelector<HTMLElement>("[role='dialog']");
    const globalRoot = host.shadowRoot!.querySelector<HTMLElement>("[data-micro-global-overlay-root]");
    const ancestors: Array<Record<string, unknown>> = [];
    let candidate: HTMLElement | null = dialog;
    while (candidate) {
      const style = getComputedStyle(candidate);
      const rect = candidate.getBoundingClientRect();
      ancestors.push({
        className: candidate.className,
        position: style.position,
        display: style.display,
        opacity: style.opacity,
        left: Math.round(rect.left),
        top: Math.round(rect.top),
        right: Math.round(rect.right),
        bottom: Math.round(rect.bottom),
      });
      candidate = candidate.parentElement;
    }
    const globalRect = globalRoot?.getBoundingClientRect();
    return {
      elevated: host.hasAttribute("data-micro-global-overlay"),
      globalRoot: globalRect ? {
        left: Math.round(globalRect.left),
        top: Math.round(globalRect.top),
        right: Math.round(globalRect.right),
        bottom: Math.round(globalRect.bottom),
      } : null,
      viewport: { width: window.innerWidth, height: window.innerHeight },
      ancestors,
    };
  });
  expect(vueDialogLayout, JSON.stringify(vueDialogLayout.ancestors, null, 2)).toMatchObject({
    elevated: true,
    globalRoot: {
      left: 0,
      top: 0,
      right: vueDialogLayout.viewport.width,
      bottom: vueDialogLayout.viewport.height,
    },
  });
  await page.locator(".vue-scoped-overlay .el-dialog__headerbtn").click();
  await expect.poll(() => page.evaluate(() => {
    const shadow = document.querySelector<HTMLElement>(
      'micro-app-host[data-micro-app="vue-profile"]',
    )!.shadowRoot!;
    const dialog = shadow.querySelector<HTMLElement>("[data-overlay-kind='vue3-dialog']");
    const overlay = dialog?.closest<HTMLElement>(".vue-scoped-overlay");
    return !overlay || getComputedStyle(overlay).display === "none";
  })).toBe(true);
  await expect(page.locator('micro-app-host[data-micro-app="vue-profile"]')).not.toHaveAttribute(
    "data-micro-global-overlay",
    "",
  );

  await page.evaluate(() => {
    document.querySelector<HTMLElement>('micro-app-host[data-micro-app="vue-profile"]')!
      .dataset.motionEvents = "";
  });
  await page.locator("[data-open-overlay='vue3-drawer']").click();
  await expect(page.locator('micro-app-host[data-micro-app="vue-profile"]')).toHaveAttribute(
    "data-micro-global-overlay",
    "",
  );
  await expect.poll(() => page.evaluate(() =>
    document.querySelector<HTMLElement>('micro-app-host[data-micro-app="vue-profile"]')
      ?.dataset.motionEvents ?? "",
  )).toContain("transitionstart:transform");
  await expect.poll(() => page.evaluate(() =>
    document.querySelector<HTMLElement>('micro-app-host[data-micro-app="vue-profile"]')
      ?.dataset.motionEvents ?? "",
  )).toContain("transitionend:transform");
  await page.locator(".vue-scoped-overlay .el-drawer__close-btn").click();
  await expect.poll(() => page.evaluate(() => {
    const shadow = document.querySelector<HTMLElement>(
      'micro-app-host[data-micro-app="vue-profile"]',
    )!.shadowRoot!;
    const drawer = shadow.querySelector<HTMLElement>("[data-overlay-kind='vue3-drawer']");
    const overlay = drawer?.closest<HTMLElement>(".vue-scoped-overlay");
    return !overlay || getComputedStyle(overlay).display === "none";
  })).toBe(true);
  await expect(page.locator('micro-app-host[data-micro-app="vue-profile"]')).not.toHaveAttribute(
    "data-micro-global-overlay",
    "",
  );

  await page.locator("[data-open-overlay='vue2']").click();
  await expect(page.locator('micro-app-host[data-micro-app="vue2-console"]')).toHaveAttribute(
    "data-micro-global-overlay",
    "",
  );
  await expect(page.locator(".el-dialog__wrapper [data-overlay-kind='vue2']")).toBeVisible();
  await page.locator(".el-dialog__wrapper .el-dialog__headerbtn").click();
  await expect(page.locator(".el-dialog__wrapper [data-overlay-kind='vue2']")).toBeHidden();
  await expect(page.locator('micro-app-host[data-micro-app="vue2-console"]')).not.toHaveAttribute(
    "data-micro-global-overlay",
    "",
  );

  await page.evaluate(() => {
    const host = document.querySelector<HTMLElement>(
      'micro-app-host[data-micro-app="react-dashboard"]',
    )!;
    const localContainer = document.createElement("div");
    localContainer.style.cssText = "position:relative;width:240px;height:120px";
    const localDialog = document.createElement("div");
    localDialog.setAttribute("role", "dialog");
    localDialog.style.cssText = "position:absolute;inset:0";
    localContainer.append(localDialog);
    host.shadowRoot!.querySelector("#react-root")!.append(localContainer);
  });
  await expect(page.locator('micro-app-host[data-micro-app="react-dashboard"]')).not.toHaveAttribute(
    "data-micro-global-overlay",
    "",
  );

  await page.locator("#refresh-workspace").click();
  await expect(page.locator("#gmv-value")).toHaveText("$1.86M");
}

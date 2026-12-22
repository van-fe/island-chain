import { once } from "node:events";
import { createServer } from "node:http";
import type { Browser, Page } from "@playwright/test";
import { expect, test as guardedTest } from "../../e2e/browser-process-fixture";
import { verifyOfflineGuard } from "./probe";

export const offlineHostOrigin = "http://127.0.0.1:4277";
export const resourceOrigin = "http://127.0.0.1:4275";
const workerUrl = `${offlineHostOrigin}/micro-frame-offline-worker.js`;

// Only this local fixture may exercise the host cache worker. Keep the shared
// test context, its preflight and all other projects on serviceWorkers: "block".
async function withOfflinePage(browser: Browser, run: (page: Page) => Promise<void>) {
  const context = await browser.newContext({
    baseURL: offlineHostOrigin,
    serviceWorkers: "allow",
    proxy: { server: "http://127.0.0.1:4399", bypass: "127.0.0.1" },
  });
  const unexpectedWorkers: string[] = [];
  context.on("serviceworker", (worker) => {
    if (worker.url() !== workerUrl) unexpectedWorkers.push(worker.url());
  });
  try {
    // Module dependencies also need worker-src 'self'. Allow a single
    // registration entry point and prevent child frames from registering.
    await context.addInitScript((workerUrl) => {
      if (!navigator.serviceWorker) return;
      const register = navigator.serviceWorker.register.bind(navigator.serviceWorker);
      navigator.serviceWorker.register = (script, options) => {
        if (window !== top || location.origin !== new URL(workerUrl).origin
          || new URL(script, location.href).href !== workerUrl
          || options?.type !== "module" || options.scope !== "/") {
          return Promise.reject(new DOMException("Unapproved offline worker", "SecurityError"));
        }
        return register(script, options);
      };
    }, workerUrl);
    await context.route("**/*", (route) => {
      const request = route.request();
      const { origin } = new URL(request.url());
      if (request.method() !== "GET" || (origin !== offlineHostOrigin && origin !== resourceOrigin)) {
        return route.abort("blockedbyclient");
      }
      return route.continue();
    });
    await run(await context.newPage());
  } finally {
    await context.close();
    expect(unexpectedWorkers).toEqual([]);
  }
}

export const test = guardedTest.extend<{ offlinePage: Page }>({
  offlinePage: async ({ browser }, use, info) => {
    const deliveries: string[] = [];
    let preflightVerified = false;
    const receiver = createServer((request, response) => {
      deliveries.push(request.method ?? "unknown");
      response.writeHead(200, { "access-control-allow-origin": "*" }).end();
    });
    receiver.listen(0, "127.0.0.1");
    await once(receiver, "listening");
    try {
      const address = receiver.address();
      if (!address || typeof address === "string") throw new Error("No local telemetry receiver");
      const envelope = `http://127.0.0.1:${address.port}/api/1/envelope/`;
      // Probe a blank document with the real built worker. Use a fresh context
      // afterwards so both tests still have to install and activate it themselves.
      await withOfflinePage(browser, (page) => verifyOfflineGuard(page, workerUrl, envelope));
      expect(deliveries).toEqual([]);
      preflightVerified = true;
      await withOfflinePage(browser, use);
    } finally {
      receiver.closeAllConnections();
      await new Promise<void>((resolve) => receiver.close(() => resolve()));
      await info.attach("offline-network-guard", {
        body: JSON.stringify({ workerUrl, preflightVerified, deliveries }),
        contentType: "application/json",
      });
      expect(deliveries).toEqual([]);
    }
  },
});

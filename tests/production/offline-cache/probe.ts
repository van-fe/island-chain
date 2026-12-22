import type { Page } from "@playwright/test";
import { expect } from "../../e2e/browser-process-fixture";

export async function verifyOfflineGuard(page: Page, workerUrl: string, envelope: string) {
  await page.goto("/__offline_probe__.html");
  const result = await page.evaluate(async ({ workerUrl, envelope }) => {
    const container = navigator.serviceWorker;
    const pageBlocked = await fetch(envelope, { method: "POST", body: "probe" }).then(
      () => false, () => true,
    );
    const otherWorkerBlocked = await container.register("/assets/realm-bootstrap.js", { type: "module", scope: "/" }).then(
      () => false, (error: unknown) => error instanceof DOMException && error.name === "SecurityError",
    );
    const registration = await container.register(workerUrl, { type: "module", scope: "/" });
    try {
      const { active } = await container.ready;
      if (!active || active.scriptURL !== workerUrl) throw new Error("Wrong offline worker");
      // Permit the local sink in the cache protocol so this actually reaches
      // fetch() in the worker, outside the page's network interception.
      const command = {
        protocol: "micro-frame:offline-cache:v1",
        requestId: "guard",
        type: "cache-application",
        allowedOrigins: [new URL(envelope).origin],
        application: { name: "guard", version: "probe", resources: [envelope] },
      };
      const channel = new MessageChannel();
      const reply = await new Promise<unknown>((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error("Offline guard timed out")), 10_000);
        channel.port1.onmessage = ({ data }) => {
          clearTimeout(timer);
          resolve(data);
        };
        active.postMessage(command, [channel.port2]);
      }).finally(() => channel.port1.close());
      return { pageBlocked, otherWorkerBlocked, reply };
    } finally {
      await registration.unregister();
    }
  }, { workerUrl, envelope });
  expect(result).toMatchObject({
    pageBlocked: true,
    otherWorkerBlocked: true,
    reply: {
      requestId: "guard",
      ok: false,
      error: { message: expect.stringContaining(`Offline resource fetch failed: ${envelope}`) },
    },
  });
}

import type { AppRequestCredentials } from "@island-chain/contracts";
import { expect, it, vi } from "vitest";
import { resolveEntry } from "./resolve-entry";

interface PolicyCase {
  name: string;
  credentials?: AppRequestCredentials;
  integrity?: string;
  crossOrigin?: string;
}

const cases: PolicyCase[] = [
  { name: "unhashed CSS preserves the omitted native credentials policy" },
  { name: "explicit same-origin credentials use anonymous CORS", credentials: "same-origin", crossOrigin: "anonymous" },
  { name: "explicit include credentials use credentialed CORS", credentials: "include", crossOrigin: "use-credentials" },
  { name: "hashed CSS uses anonymous CORS when credentials are omitted", integrity: "sha384-initial", crossOrigin: "anonymous" },
];

it.each(cases)("resolves native manifest styles: $name", async ({ credentials, integrity, crossOrigin }) => {
  const manifestUrl = "https://cdn.example.com/apps/orders/metadata/resources.json";
  const fetch = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => Response.json({
    schemaVersion: 2, application: "orders",
    chunks: [{ file: "../entry.mjs", imports: [], dynamicImports: [] }],
    assets: [], styles: [{ file: "../styles/initial.css", ...(integrity ? { integrity } : {}) }],
  }));
  const hostWindow = { fetch } as unknown as Window;
  const hostDocument = { defaultView: hostWindow, baseURI: "https://host.example/dashboard/" } as unknown as Document;

  const resolved = await resolveEntry({
    type: "module", url: "https://cdn.example.com/apps/orders/entry.mjs",
    manifest: { url: "./metadata/resources.json" }, ...(credentials ? { credentials } : {}),
  }, hostDocument);

  expect(resolved.type).toBe("module");
  expect(resolved.styles).toHaveLength(1);
  expect(resolved.styles?.[0]?.type).toBe("link");
  expect(resolved.styles?.[0]?.href).toBe("https://cdn.example.com/apps/orders/styles/initial.css");
  expect(resolved.styles?.[0]?.integrity).toBe(integrity);
  expect(resolved.styles?.[0]?.crossOrigin).toBe(crossOrigin);
  expect(fetch).toHaveBeenCalledExactlyOnceWith(manifestUrl, expect.objectContaining({
    credentials: credentials ?? "same-origin", mode: "cors", headers: { Accept: "application/json" },
  }));
});

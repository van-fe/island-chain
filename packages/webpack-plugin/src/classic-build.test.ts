import { createHash } from "node:crypto";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { ApplicationResourceManifest } from "@island-chain/contracts";
import { compileWebpackFixture } from "../../../tests/support/webpack-compiler";
import { MicroApplicationWebpackPlugin } from "./micro-application-webpack-plugin";
import { MicroHostWebpackPlugin } from "./micro-host-webpack-plugin";
import { classicHtml } from "./classic-html";
import type { WebpackCompiler, WebpackEntrypoint } from "./webpack-ports";

describe("classic browser-global Webpack output", () => {
  it("builds ordered HTML and a complete integrity graph without converting classic chunks to ESM", async () => {
    const source = await mkdtemp(join(tmpdir(), "island-classic-webpack-"));
    try {
      const entry = join(source, "entry.js");
      await writeFile(entry, "export function mount() { return import('./lazy.js'); }\nexport function unmount() {}\n");
      await writeFile(join(source, "lazy.js"), "export const message = 'lazy lifecycle';");
      const result = await compileWebpackFixture({
        entry: { "micro-entry": entry }, target: "web",
        optimization: { runtimeChunk: "single", minimize: true },
        output: { filename: "[name].js", chunkFilename: "lazy-[id].js", library: "classicApp", libraryTarget: "var", publicPath: "/apps/" },
        plugins: [new MicroHostWebpackPlugin(), new MicroApplicationWebpackPlugin({ name: "classic-orders", format: "classic", globalName: "classicApp" })],
      });
      try {
        const html = result.assets.get("index.html")!.toString();
        expect(html).not.toContain('type="module"');
        expect([...html.matchAll(/src="([^"]+)"/g)].map((match) => match[1])).toEqual(["/apps/runtime.js", "/apps/micro-entry.js"]);
        expect(html).toContain('crossorigin="anonymous"');
        const manifest = JSON.parse(result.assets.get("micro-frame-manifest.json")!.toString()) as ApplicationResourceManifest;
        expect(manifest).toMatchObject({ schemaVersion: 2, application: "classic-orders", entry: "micro-entry.js" });
        expect(manifest.chunks.find((chunk) => chunk.file === "micro-entry.js")?.imports).toContain("runtime.js");
        expect(manifest.chunks.find((chunk) => chunk.file === "micro-entry.js")?.dynamicImports).toHaveLength(1);
        expect(manifest.assets.some((asset) => asset.file === "index.html")).toBe(true);
        for (const resource of [...manifest.chunks, ...manifest.assets]) {
          expect(resource.integrity).toBe(`sha384-${createHash("sha384").update(result.assets.get(resource.file)!).digest("base64")}`);
        }
        expect(result.assets.get("realm-bootstrap.js")!.toString()).toContain("await");
        expect(result.assets.get("realm-bootstrap.js")!.toString()).toContain("__MICRO_FRAME_BOOTSTRAP__");
        expect(result.assets.get("realm-bootstrap.js.map")).toBeDefined();
      } finally { await result.dispose(); }
    } finally { await rm(source, { recursive: true, force: true }); }
  }, 15_000);

  it("preserves initial CSS/script order, SRI and nested HTML asset paths", () => {
    const files = ["runtime.js", "styles.css", "vendor.js", "entry.js", "entry.js.map"];
    const entrypoint: WebpackEntrypoint = { chunks: [], getFiles: () => files };
    const compiler = { options: { output: { publicPath: "auto" } } } as WebpackCompiler;
    const html = classicHtml(compiler, entrypoint, "pages/index.html", (file) => `sha384-${file}`);
    expect(html).toContain('<link rel="stylesheet" href="../styles.css" integrity="sha384-styles.css" crossorigin="anonymous">');
    expect([...html.matchAll(/src="([^"]+)"/g)].map((match) => match[1])).toEqual(["../runtime.js", "../vendor.js", "../entry.js"]);
    expect(html).not.toContain("entry.js.map");
  });
});

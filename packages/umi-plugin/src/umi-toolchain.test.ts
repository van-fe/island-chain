import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { createUmiToolchain, normalizeModuleExports } from "./umi-toolchain";

const directories: string[] = [];
afterEach(async () => { await Promise.all(directories.splice(0).map((path) => rm(path, { recursive: true, force: true }))); });

async function consumer(version: string, parser: string, moduleType = "commonjs"): Promise<string> {
  const cwd = await mkdtemp(join(tmpdir(), "island-chain-umi-peer-"));
  directories.push(cwd);
  const module = async (folder: string, manifest: object, source?: string) => {
    await mkdir(folder, { recursive: true });
    await writeFile(join(folder, "package.json"), JSON.stringify(manifest));
    if (source) await writeFile(join(folder, "index.js"), source);
  };
  await module(cwd, { private: true });
  const umi = join(cwd, "node_modules/umi");
  await module(umi, { name: "umi", version });
  const preset = join(umi, "node_modules/@umijs/preset-umi");
  await module(preset, { name: "@umijs/preset-umi", version });
  await module(join(preset, "node_modules/@umijs/bundler-utils"), {
    name: "@umijs/bundler-utils", version, main: "index.js", type: moduleType,
  }, parser);
  await module(join(cwd, "node_modules/@umijs/bundler-utils"), {
    name: "@umijs/bundler-utils", version: "99.0.0", main: "index.js",
  }, "throw new Error('The hoisted plugin toolchain must not be loaded.');");
  return cwd;
}

describe("consumer-owned Umi toolchains", () => {
  it.each([
    ["4.0.50", "exports.parseModule = async () => [[], ['renderClient', '__getRoot']];", "commonjs"],
    ["4.3.0", "export const parseModule = () => [[], [{n:'renderClient'}, {n:'__getRoot'}]];", "module"],
    ["4.7.25", "export default {parseModule: () => [[], ['renderClient','__getRoot']]};", "module"],
  ])("loads the %s consumer's parser rather than a hoisted newer plugin dependency", async (version, parser, type) => {
    const toolchain = createUmiToolchain(await consumer(version, parser, type));
    expect(toolchain.version).toBe(version);
    expect(await toolchain.parseExports({ content: "", path: "renderer.js" })).toEqual(["renderClient", "__getRoot"]);
  });

  it.each(["3.5.43", "4.0.49", "4.0.50-beta.1", "5.0.0"])("rejects unsupported Umi %s before renderer generation", async (version) => {
    const cwd = await consumer(version, "exports.parseModule = () => [[], []];");
    expect(() => createUmiToolchain(cwd)).toThrow("stable Umi >=4.0.50 <5");
  });

  it("reports a missing consumer parser instead of falling back to another installed version", async () => {
    const toolchain = createUmiToolchain(await consumer("4.3.0", "exports.unrelated = true;"));
    await expect(toolchain.parseExports({ content: "", path: "renderer.js" })).rejects.toThrow("parseModule contract");
  });

  it("parses renderer exports with the actually installed Umi peer", async () => {
    const toolchain = createUmiToolchain(resolve("examples/offer-stack-app"));
    expect(await toolchain.parseExports({ content: "export const mounted = true; export { mounted as alias };", path: "contract.js" })).toEqual(["mounted", "alias"]);
  });

  it("rejects unknown parser formats and export names before generating source", () => {
    expect(() => normalizeModuleExports({ exports: [] })).toThrow("unsupported module export list");
    expect(() => normalizeModuleExports([[], [{}]])).toThrow("unsupported export name");
    expect(() => normalizeModuleExports([[], ["invalid-name"]])).toThrow("unsupported export name");
  });
});

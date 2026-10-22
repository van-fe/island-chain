import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import Range from "semver/classes/range.js";
import valid from "semver/functions/valid.js";
import maxSatisfying from "semver/ranges/max-satisfying.js";
import validRange from "semver/ranges/valid.js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { build } from "vite";
import { prunePrivateMethods, semverResolution } from "../build/semver-resolution";
import { resolveSharedDependencies as productionResolver } from "../dist/index.js";
import { resolveSharedDependencies as sourceResolver } from "./resolve-shared-dependencies";

const require = createRequire(import.meta.url);
const versions = [
  "0.0.0", "0.0.1-0", "0.0.1-alpha.1", "0.1.0", "1.0.0", "1.2.3",
  "1.2.3+release.7", "v1.2.4", "=1.2.5", "1.3.0-beta.2", "2.0.0-rc.1",
  "2.0.0", "3.4.5", "9007199254740991.0.0", "9007199254740992.0.0",
  "1.2.3-01", "01.2.3", "1.2", "banana", `1.2.3-${"a".repeat(260)}`,
];
const ranges = [
  "*", "", " ", "1", "1.2", "1.x", "1.2.X", "^0.0.1", "^0.1.0", "^1.2.3",
  "~1.2", "~>1.2.3", ">=1.2.3 <2", "1.2 - 2.3", "1.2.3 - 2.0.0",
  "^1.2.3 || >=3.0.0", ">=1.3.0-beta.1 <1.3.0", "<0.0.0-0", ">=2 <1",
  "1.2.3+release.7", "v1.2.3", "=1.2.3", "01.2.3", "banana", "||",
  "9007199254740991.x", "^9007199254740992.0.0", `>=1.2.3-${"a".repeat(260)}`,
];
let seed = 0x14a37b6c;
const random = (limit: number) => {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  return seed % limit;
};
for (let index = 0; index < 200; index++) {
  const version = `${random(6)}.${random(12)}.${random(20)}`;
  versions.push(version + ["", `-beta.${random(5)}`, `+build.${random(5)}`][random(3)]!);
  const upper = `${random(6)}.${random(12)}.${random(20)}`;
  ranges.push([
    `^${version}`, `~${version}`, `${version} - ${upper}`, `>=${version} <${upper}`,
    `${random(6)}.x`, `^${version} || ~${upper}`, `>=${version}-beta.0 <${upper}`,
  ][random(7)]!);
}

function outcome<T>(operation: () => T) {
  try { return { value: operation() }; }
  catch (error) {
    const diagnostic = error as Error & { code?: string; specifier?: string; scope?: string };
    return { error: {
      name: diagnostic.name, message: diagnostic.message, code: diagnostic.code,
      specifier: diagnostic.specifier, scope: diagnostic.scope,
    } };
  }
}

describe("production SemVer resolution closure", () => {
  let directory: string;
  let optimized: { valid: typeof valid; validRange: typeof validRange;
    maxSatisfying: typeof maxSatisfying; Range: typeof Range };
  beforeAll(async () => {
    directory = await mkdtemp(resolve(tmpdir(), "island-chain-semver-"));
    const entry = Object.entries({ valid: "functions/valid", validRange: "ranges/valid",
      maxSatisfying: "ranges/max-satisfying", Range: "classes/range" })
      .map(([name, path]) => `export {default as ${name}} from ${JSON.stringify(require.resolve(`semver/${path}.js`))};`).join("\n");
    const entryFile = resolve(directory, "entry.mjs");
    await writeFile(entryFile, entry);
    const result = await build({ configFile: false, logLevel: "error", plugins: [semverResolution()],
      build: { write: false, target: "es2022", minify: true,
      lib: { entry: entryFile, formats: ["es"] },
      rolldownOptions: { preserveEntrySignatures: "strict", output: { minify: true } },
    } });
    const chunks = (Array.isArray(result) ? result : [result])
      .flatMap((result) => "output" in result ? result.output : [])
      .filter((item) => item.type === "chunk");
    expect(chunks).toHaveLength(1);
    const file = resolve(directory, "semver.mjs");
    await writeFile(file, chunks[0]!.code);
    optimized = await import(/* @vite-ignore */ pathToFileURL(file).href) as typeof optimized;
  });
  afterAll(async () => { if (directory) await rm(directory, { recursive: true, force: true }); });

  it("preserves validation, range parsing and maximum selection against upstream", () => {
    const options = [undefined, true, { includePrerelease: true }, { loose: true, includePrerelease: true }];
    for (const option of options) {
      for (const version of versions) {
        expect(outcome(() => optimized.valid(version, option)), version)
          .toEqual(outcome(() => valid(version, option)));
      }
      for (const range of ranges) {
        expect(outcome(() => optimized.validRange(range, option)), range)
          .toEqual(outcome(() => validRange(range, option)));
        expect(outcome(() => optimized.maxSatisfying(versions, range, option)), range)
          .toEqual(outcome(() => maxSatisfying(versions, range, option)));
        expect(outcome(() => {
          const compiled = new optimized.Range(range, option);
          return { range: compiled.range,
            selected: optimized.maxSatisfying(versions, compiled, option) };
        }), range).toEqual(outcome(() => {
          const compiled = new Range(range, option);
          return { range: compiled.range, selected: maxSatisfying(versions, compiled, option) };
        }));
      }
    }
  });

  it("preserves production resolver selections, scopes and exact typed diagnostics", () => {
    const normalized = [...new Set(versions.map((version) => valid(version)).filter((version) => version !== null))];
    const shared = normalized.map((version, index) => ({ version, url: `./${index}.js` }));
    const base = "https://apps.example.com/root/";
    for (const range of ranges) {
      const requirements = { imports: { shared: range }, scopes: { "./legacy/": { shared: range } } };
      expect(outcome(() => productionResolver(requirements, { shared }, base)), range)
        .toEqual(outcome(() => sourceResolver(requirements, { shared }, base)));
    }
    for (const version of versions) {
      const catalog = { shared: [{ version, url: "./vendor.js" }] };
      expect(outcome(() => productionResolver({ imports: { shared: "*" } }, catalog, base)), version)
        .toEqual(outcome(() => sourceResolver({ imports: { shared: "*" } }, catalog, base)));
    }
  });
});

describe("SemVer build pruning fails closed", () => {
  it("rejects changed upstream source and ignores unrelated packages", async () => {
    const plugin = semverResolution();
    const hook = plugin.transform;
    const transform = (typeof hook === "function" ? hook : hook!.handler) as
      (code: string, id: string) => { code: string; map: { sourcesContent: string[] } } | undefined;
    for (const name of ["semver", "range", "comparator"]) {
      const id = require.resolve(`semver/classes/${name}.js`);
      const code = await readFile(id, "utf8");
      expect(transform(code, id)?.map.sourcesContent).toEqual([code]);
      expect(() => transform(`${code}\n// dependency changed`, id)).toThrow(/changed upstream source/);
    }
    expect(transform("class Other {}", "/other/classes/range.js")).toBeUndefined();
  });

  it("requires every target exactly once and preserves all remaining source offsets", () => {
    expect(() => prunePrivateMethods("class S { first() {} first() {} }", "input.js", ["first", "second"]))
      .toThrow(/Missing or duplicate/);
    expect(() => prunePrivateMethods("class S { first() {} }", "input.js", ["first", "first"]))
      .toThrow(/Missing or duplicate/);
    expect(() => prunePrivateMethods("class S { first() {} }", "input.js", ["first", "second"]))
      .toThrow(/Missing or duplicate/);
    const code = "class S {\r\n  first() { return 1; }\r\n  second() { return 2; }\r\n}";
    const result = prunePrivateMethods(code, "input.js", ["first"]);
    expect(result.code.length).toBe(code.length);
    expect(result.code.indexOf("second")).toBe(code.indexOf("second"));
    expect(result.code.split("\r\n")).toHaveLength(code.split("\r\n").length);
    expect(result.code).not.toContain("first()");
    expect(result.code).toContain("second() { return 2; }");
  });
});

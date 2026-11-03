import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

interface ModuleSource { content: string; path: string }
type ParseModule = (source: ModuleSource) => unknown | Promise<unknown>;

export interface UmiToolchain {
  readonly version: string;
  parseExports(source: ModuleSource): Promise<readonly string[]>;
}

function record(value: unknown): Record<string, unknown> | undefined {
  return value !== null && (typeof value === "object" || typeof value === "function")
    ? value as Record<string, unknown> : undefined;
}

function parserFromNamespace(namespace: unknown): ParseModule {
  const direct = record(namespace);
  const owner = typeof direct?.parseModule === "function" ? direct : record(direct?.default);
  if (typeof owner?.parseModule !== "function") {
    throw new Error("The application's Umi toolchain does not expose the supported parseModule contract.");
  }
  return (source) => (owner.parseModule as ParseModule)(source);
}

/** Old es-module-lexer releases return strings; later releases may return export records. */
export function normalizeModuleExports(parsed: unknown): readonly string[] {
  const exports = Array.isArray(parsed) ? parsed[1] : undefined;
  if (!Array.isArray(exports)) throw new Error("The application's Umi parser returned an unsupported module export list.");
  return [...new Set(exports.map((value: unknown) => {
    const name = typeof value === "string" ? value : record(value)?.n;
    if (typeof name !== "string" || !/^[A-Za-z_$][\w$]*$/.test(name)) {
      throw new Error("The application's Umi renderer has an unsupported export name.");
    }
    return name;
  }))];
}

/** Resolve through the consumer's Umi preset so another workspace's parser cannot win hoisting. */
export function createUmiToolchain(cwd: string): UmiToolchain {
  const project = createRequire(join(cwd, "package.json"));
  const umiManifest = project.resolve("umi/package.json");
  const metadata = JSON.parse(readFileSync(umiManifest, "utf8")) as { version?: unknown };
  const version = typeof metadata.version === "string" ? metadata.version : "unknown";
  const match = /^4\.(\d+)\.(\d+)$/.exec(version);
  if (!match || Number(match[1]) === 0 && Number(match[2]) < 50) {
    throw new Error(`@island-chain/umi-plugin requires stable Umi >=4.0.50 <5; found ${version}.`);
  }
  const umi = createRequire(umiManifest);
  const preset = createRequire(umi.resolve("@umijs/preset-umi/package.json"));
  const parserUrl = pathToFileURL(preset.resolve("@umijs/bundler-utils")).href;
  let parser: Promise<ParseModule> | undefined;
  return {
    version,
    async parseExports(source) {
      parser ??= import(parserUrl).then(parserFromNamespace);
      return normalizeModuleExports(await (await parser)(source));
    },
  };
}

import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";
import { build, version as viteVersion } from "vite";
import { root } from "./workspace-packages.mjs";

const entry = resolve(root, "packages/runtime/dist/index.js");
const artifactsRoot = resolve(root, ".artifacts");
const optionalModule = /[\\/](?:document-write|parse5)[\\/]/;

function outputs(result) {
  return (Array.isArray(result) ? result : [result]).flatMap((item) => item.output);
}

function signature(chunks) {
  return {
    exports: [...new Set(chunks.filter((chunk) => chunk.isEntry)
      .flatMap((chunk) => chunk.exports))].sort(),
    modules: [...new Set(chunks.flatMap((chunk) => chunk.moduleIds)
      .map((id) => id.startsWith("\0") ? id : resolve(root, id)))].sort(),
  };
}

/** Build the complete public Runtime, retaining every export and transitive module. */
export async function buildRuntimeProductionBundle({
  outputDirectory = resolve(artifactsRoot, "runtime-production"),
} = {}) {
  outputDirectory = resolve(outputDirectory);
  assert.ok(outputDirectory.startsWith(`${artifactsRoot}${sep}`), "Consumer output must be inside .artifacts/");
  const configuration = () => ({
    configFile: false,
    logLevel: "error",
    build: {
      write: false,
      minify: true,
      target: "es2022",
      lib: { entry, formats: ["es"] },
    },
  });
  // Keep the former library-format measurement visible. Vite intentionally leaves
  // whitespace in ES libraries to retain annotations for a subsequent consumer build.
  const legacyOutput = outputs(await build(configuration()));
  const legacyChunks = legacyOutput.filter((item) => item.type === "chunk");
  const productionConfiguration = configuration();
  const productionOutput = outputs(await build({
    ...productionConfiguration,
    build: {
      ...productionConfiguration.build,
      sourcemap: true,
      lib: { ...productionConfiguration.build.lib, fileName: () => "runtime.js" },
      rolldownOptions: {
        preserveEntrySignatures: "strict",
        output: { minify: true },
      },
    },
  }));
  const chunks = productionOutput.filter((item) => item.type === "chunk");
  const reference = signature(legacyChunks);
  const production = signature(chunks);
  assert.ok(reference.exports.length, "The public Runtime must export executable APIs");
  assert.deepEqual(production.exports, reference.exports, "Production bundling changed public Runtime exports");
  assert.deepEqual(production.modules, reference.modules, "Production bundling changed the Runtime module graph");
  assert.deepEqual(production.modules.filter((id) => optionalModule.test(id)), [],
    "Default Runtime must not bundle optional document.write or parse5");
  const chunkNames = new Set(chunks.map((chunk) => chunk.fileName));
  assert.equal(chunkNames.size, chunks.length, "Consumer chunks must have unique output paths");
  for (const chunk of chunks) {
    assert.deepEqual([...chunk.imports, ...chunk.dynamicImports].filter((name) => !chunkNames.has(name)), [],
      `Production Runtime contains an unbundled dependency: ${chunk.fileName}`);
    assert.ok(productionOutput.some((item) => item.fileName === `${chunk.fileName}.map`),
      `Production Runtime is missing a source map: ${chunk.fileName}`);
  }

  await rm(outputDirectory, { recursive: true, force: true });
  await mkdir(outputDirectory, { recursive: true });
  for (const item of productionOutput) {
    const file = resolve(outputDirectory, item.fileName);
    assert.ok(file.startsWith(`${outputDirectory}${sep}`), "Invalid consumer artifact path");
    await mkdir(resolve(file, ".."), { recursive: true });
    await writeFile(file, item.type === "chunk" ? item.code : item.source);
  }
  // Measure the actual emitted files, including their sourceMappingURL comments.
  const emittedChunks = await Promise.all(chunks.map(async (chunk) => {
    const bytes = await readFile(resolve(outputDirectory, chunk.fileName));
    return {
      file: chunk.fileName,
      isEntry: chunk.isEntry,
      bytes: bytes.length,
      gzipBytes: gzipSync(bytes).length,
      sha256: createHash("sha256").update(bytes).digest("hex"),
    };
  }));
  const inputs = await Promise.all(production.modules.filter((id) => id.startsWith(`${resolve(root)}${sep}`))
    .map(async (id) => ({
      file: relative(root, id),
      sha256: createHash("sha256").update(await readFile(id)).digest("hex"),
    })));
  const report = {
    generatedAt: new Date().toISOString(),
    viteVersion,
    entry: relative(root, entry),
    outputDirectory: relative(root, outputDirectory),
    target: "es2022",
    format: "es",
    minify: true,
    exports: production.exports,
    modules: production.modules.map((id) => relative(root, id)),
    inputs,
    chunks: emittedChunks,
    bundledRuntimeGzipBytes: emittedChunks.reduce((sum, chunk) => sum + chunk.gzipBytes, 0),
    legacyLibraryRuntimeGzipBytes: legacyChunks.reduce((sum, chunk) => sum + gzipSync(chunk.code).length, 0),
  };
  await writeFile(resolve(outputDirectory, "manifest.json"), JSON.stringify(report, null, 2) + "\n");
  return report;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  const report = await buildRuntimeProductionBundle();
  console.log(`Runtime consumer bundle: ${report.bundledRuntimeGzipBytes} B gzip; `
    + `${report.exports.length} public exports, ${report.modules.length} modules. `
    + `Legacy ES-library measurement: ${report.legacyLibraryRuntimeGzipBytes} B.`);
}

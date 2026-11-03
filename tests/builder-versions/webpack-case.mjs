import { execFile } from "node:child_process";
import { readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { checkConsumerTypes } from "./check-consumer-types.mjs";

const execute = promisify(execFile);

/** Run from the consumer directory so public imports use that consumer's actual peer installation. */
export async function runWebpackCase({ root, version, id }) {
  const types = await checkConsumerTypes({ root, tool: "webpack", version });
  const worker = join(root, "webpack-matrix-worker.mjs");
  await writeFile(worker, await readFile(new URL("./webpack-worker.mjs", import.meta.url)));
  const run = (flags = []) => execute(process.execPath, [...flags, worker, root, version, id], {
    cwd: root, timeout: 120_000, maxBuffer: 5 * 1024 * 1024,
  });
  let output;
  let opensslLegacyProvider = false;
  try { output = await run(); }
  catch (error) {
    if (!String(error.stderr).includes("ERR_OSSL_EVP_UNSUPPORTED")) throw error;
    // Early Webpack 5 hardcodes MD4 in FileSystemInfo independently of
    // output.hashFunction. Scope its upstream Node compatibility flag to this
    // short-lived build worker; never change NODE_OPTIONS or browser/runtime code.
    await rm(join(root, "dist"), { recursive: true, force: true });
    output = await run(["--openssl-legacy-provider"]);
    opensslLegacyProvider = true;
  }
  const result = JSON.parse(output.stdout.trim());
  return { ...result, evidence: { ...result.evidence, types, node: process.version, opensslLegacyProvider,
    buildProcessFlags: opensslLegacyProvider ? ["--openssl-legacy-provider"] : [],
    ...(opensslLegacyProvider ? { upstreamEngineFailure: "ERR_OSSL_EVP_UNSUPPORTED: early Webpack uses MD4 independently of output.hashFunction" } : {}),
  } };
}

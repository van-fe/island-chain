import { spawn } from "node:child_process";
import { access, cp, mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { homedir } from "node:os";
import { isolateConsumer } from "../tests/builder-versions/isolate-consumer.mjs";

const repository = fileURLToPath(new URL("../", import.meta.url));
const output = resolve(repository, ".artifacts/builder-versions");
const all = JSON.parse(await readFile(resolve(repository, "tests/builder-versions/versions.json"), "utf8"));
const selected = process.env.BUILDER_CASES?.split(",");
const rows = selected ? all.filter((row) => selected.includes(row.id) || selected.includes(row.tool)) : all;
if (!rows.length) throw new Error("No builder versions selected.");
await mkdir(output, { recursive: true });
await cp(resolve(repository, ".artifacts/runtime-production"), resolve(output, "runtime"), { recursive: true });
const results = [];
for (const row of rows) {
  if (row.nodeMajor === 18) {
    row.nodeExecutable = process.env.BUILDER_NODE18 ?? resolve(homedir(), ".local/share/fnm/node-versions/v18.20.8/installation/bin/node");
    try { await access(row.nodeExecutable); }
    catch { throw new Error("The legacy Umi cases require Node 18.20.8. Set BUILDER_NODE18 to its executable; the project continues to use its current Node version."); }
  }
  const directory = resolve(output, row.id);
  const isolation = await isolateConsumer(repository, directory, row);
  const status = await new Promise((done, reject) => {
    const child = spawn(process.execPath, [resolve(directory, "run-case.mjs"), JSON.stringify(row)], {
      cwd: directory, env: { ...process.env, UMI_TELEMETRY: "none" }, stdio: "inherit",
    });
    child.once("error", reject);
    child.once("exit", done);
  });
  if (status !== 0) throw new Error(`${row.id} real build failed (exit ${status}).`);
  const result = JSON.parse(await readFile(resolve(directory, "evidence.json"), "utf8"));
  results.push({ ...result, isolation });
}
// A shared host lets Umi retain its own builder while using the exact same Runtime.
const baseline = results.find((result) => result.id === "vite-8-baseline")
  ?? JSON.parse(await readFile(resolve(output, "vite-8-baseline/evidence.json"), "utf8"));
const shared = resolve(output, "shared-host");
await mkdir(shared, { recursive: true });
await cp(resolve(output, "vite-8-baseline/dist/host"), shared, { recursive: true });
const apps = results.flatMap((result) => result.apps.map((app) => ({ ...app, hostVersion: app.tool === "umi" ? baseline.version : app.version })));
await writeFile(resolve(output, "matrix.json"), JSON.stringify({ generatedAt: new Date().toISOString(), node: process.version, results, apps }, null, 2));
console.log(`Builder matrix prepared: ${results.length} isolated versions, ${apps.length} application variants.`);

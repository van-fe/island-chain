import { writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const row = JSON.parse(process.argv[2]);
const root = fileURLToPath(new URL("./", import.meta.url));
const module = await import(`./${row.tool}-case.mjs`);
const name = row.tool === "vite" ? "runViteCase" : row.tool === "webpack" ? "runWebpackCase" : "runUmiCase";
const result = await module[name]({ root, version: row.version, id: row.id, nodeExecutable: row.nodeExecutable });
await writeFile(resolve(root, "evidence.json"), JSON.stringify({ ...row, ...result }, null, 2));
console.log(`${row.id}: ${result.apps.length} application variants built with ${row.tool} ${row.version}`);

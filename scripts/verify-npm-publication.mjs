import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { root, workspacePackages } from "./workspace-packages.mjs";
import { assertReleaseSource, readReleaseSource } from "./release-source.mjs";
import { verifyNpmPublication } from "./npm-publication-verification.mjs";

const output = resolve(root, ".artifacts/npm");
const receiptPath = resolve(output, "publication-verification.json");
const temporaryPath = `${receiptPath}.tmp`;
try {
  // A previous receipt must never masquerade as the outcome of a failed new run.
  await rm(receiptPath, { force: true });
  await rm(temporaryPath, { force: true });
  const { version } = JSON.parse(await readFile(resolve(root, "package.json"), "utf8"));
  const release = JSON.parse(await readFile(resolve(output, "manifest.json"), "utf8"));
  const receipt = await verifyNpmPublication({
    packages: await workspacePackages(), version, release, source: readReleaseSource(root),
    readArtifact: (file) => readFile(resolve(output, file)),
    async writeReceipt(value) {
      assertReleaseSource(release, readReleaseSource(root));
      await mkdir(output, { recursive: true });
      await writeFile(temporaryPath, `${JSON.stringify(value, null, 2)}\n`, { mode: 0o600 });
      await rename(temporaryPath, receiptPath);
    },
  });
  console.log(`Verified ${receipt.packagesVerified} public npm packages at ${receipt.version} (${receipt.distTag}).`);
  console.log(`Publication receipt: ${receiptPath}`);
} catch (error) {
  await rm(temporaryPath, { force: true });
  console.error(error.message);
  process.exitCode = 1;
}

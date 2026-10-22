import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { verifyNpmPublication } from "./npm-publication-verification.mjs";

function fixture(version = "0.1.0") {
  const source = { sourceRevision: "a".repeat(40), sourceDirty: false };
  const packages = ["contracts", "runtime"].map((name) => ({ manifest: { name: `@island-chain/${name}`, version } }));
  const bytes = new Map(packages.map(({ manifest }) => [`${manifest.name.split("/")[1]}.tgz`, Buffer.from(manifest.name)]));
  const artifacts = packages.map(({ manifest }, index) => {
    const file = [...bytes.keys()][index];
    return { name: manifest.name, version, file, sha256: createHash("sha256").update(bytes.get(file)).digest("hex") };
  });
  const release = { purpose: "npm-publication", ...source, artifacts };
  const calls = [], receipts = [], waits = [];
  const metadata = (name) => {
    const artifact = artifacts.find((item) => item.name === name);
    return { name, "dist-tags": { [version.includes("-") ? "next" : "latest"]: version }, versions: {
      [version]: { name, version, dist: { integrity: `sha512-${createHash("sha512").update(bytes.get(artifact.file)).digest("base64")}` } },
    } };
  };
  const options = {
    packages, version, release, source, readArtifact: async (file) => bytes.get(file),
    writeReceipt: async (value) => receipts.push(value), attempts: 3, intervalMs: 0,
    wait: async (ms) => waits.push(ms), now: () => "2026-10-22T00:00:00.000Z",
    fetchMetadata: async (url, request) => {
      calls.push({ url: String(url), request });
      return { status: 200, json: async () => metadata(decodeURIComponent(new URL(url).pathname.slice(1))) };
    },
  };
  return { options, bytes, artifacts, calls, receipts, waits, metadata };
}

test("verifies the complete public batch without npm credentials before writing a receipt", async () => {
  const f = fixture();
  const receipt = await verifyNpmPublication(f.options);
  assert.equal(receipt.published, true);
  assert.equal(receipt.packagesVerified, 2);
  assert.equal(receipt.sourceRevision, "a".repeat(40));
  assert.equal(receipt.distTag, "latest");
  assert.equal(f.receipts.length, 1);
  for (const { url, request } of f.calls) {
    assert.equal(new URL(url).origin, "https://registry.npmjs.org");
    assert.equal(request.method, "GET");
    assert.equal(request.credentials, "omit");
    assert.equal(request.redirect, "error");
    assert.deepEqual(request.headers, { accept: "application/json" });
  }
});

test("rejects incomplete, duplicate, stale and unsafe local batches before network access", async () => {
  const changes = [
    (f) => f.options.release.artifacts.pop(),
    (f) => { f.options.release.artifacts[1] = f.artifacts[0]; },
    (f) => { f.artifacts[1].file = f.artifacts[0].file; },
    (f) => { f.artifacts[0].version = "0.0.1"; },
    (f) => { f.artifacts[0].file = "../runtime.tgz"; },
    (f) => { f.artifacts[0].file = "..\\runtime.tgz"; },
    (f) => { f.artifacts[0].name = "@other/runtime"; },
    (f) => { f.options.release.purpose = "internal-installation-validation"; },
    (f) => { f.options.source = { ...f.options.source, sourceDirty: true }; },
    (f) => { f.options.release.sourceDirty = true; },
    (f) => { delete f.options.release.sourceRevision; },
    (f) => { f.options.source = { ...f.options.source, sourceRevision: "b".repeat(40) }; },
  ];
  for (const change of changes) {
    const f = fixture(); change(f);
    await assert.rejects(verifyNpmPublication(f.options));
    assert.equal(f.calls.length, 0);
    assert.equal(f.receipts.length, 0);
  }
});

test("modified tarball bytes never reach a registry request or success receipt", async () => {
  const f = fixture();
  f.bytes.set(f.artifacts[1].file, Buffer.from("changed"));
  await assert.rejects(verifyNpmPublication(f.options), /Tarball changed/);
  assert.equal(f.calls.length, 0);
  assert.equal(f.receipts.length, 0);
});

test("retries visibility and tag propagation with a fixed attempt budget", async () => {
  const f = fixture();
  let calls = 0;
  f.options.fetchMetadata = async (url) => {
    calls++;
    const value = f.metadata(decodeURIComponent(new URL(url).pathname.slice(1)));
    if (calls === 1) return { status: 404 };
    if (calls === 2) value["dist-tags"].latest = "0.0.1";
    return { status: 200, json: async () => value };
  };
  await verifyNpmPublication(f.options);
  assert.equal(calls, 4);
  assert.equal(f.waits.length, 2);
  assert.equal(f.receipts.length, 1);
});

test("partial publication and integrity conflicts cannot produce a receipt", async () => {
  for (const failure of ["missing", "integrity"]) {
    const f = fixture();
    let secondCalls = 0;
    f.options.fetchMetadata = async (url) => {
      const name = decodeURIComponent(new URL(url).pathname.slice(1));
      const value = f.metadata(name);
      if (name.endsWith("/runtime")) {
        secondCalls++;
        if (failure === "missing") delete value.versions["0.1.0"];
        else value.versions["0.1.0"].dist.integrity = "sha512-wrong";
      }
      return { status: 200, json: async () => value };
    };
    await assert.rejects(verifyNpmPublication(f.options), failure === "missing" ? /not visible/ : /integrity mismatch/);
    assert.equal(secondCalls, failure === "missing" ? 3 : 1);
    assert.equal(f.receipts.length, 0);
  }
});

test("pre-releases verify next rather than latest", async () => {
  const f = fixture("0.2.0-beta.1");
  const receipt = await verifyNpmPublication(f.options);
  assert.equal(receipt.distTag, "next");
});

test("public authorization failures fail immediately and raw request errors are not exposed", async () => {
  const f = fixture();
  f.options.fetchMetadata = async () => ({ status: 401 });
  await assert.rejects(verifyNpmPublication(f.options), /HTTP 401/);
  assert.equal(f.waits.length, 0);
  const g = fixture();
  g.options.fetchMetadata = async () => { throw new Error("sensitive diagnostic must not be logged"); };
  await assert.rejects(verifyNpmPublication(g.options), (error) => {
    assert.match(error.message, /Public registry request failed/);
    assert.ok(!error.message.includes("sensitive"));
    return true;
  });
  assert.equal(g.waits.length, 2);
  assert.equal(g.receipts.length, 0);
});

test("a failed CLI run removes a stale receipt and never queries the real registry", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "island-publication-test-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  for (const directory of ["scripts", "packages/runtime", ".artifacts/npm", "bin"]) await mkdir(join(root, directory), { recursive: true });
  for (const file of ["verify-npm-publication.mjs", "npm-publication-verification.mjs", "release-plan.mjs", "release-source.mjs", "workspace-packages.mjs"]) {
    await cp(new URL(file, import.meta.url), join(root, "scripts", file));
  }
  await writeFile(join(root, "package.json"), JSON.stringify({ version: "0.1.0" }));
  await writeFile(join(root, "packages/runtime/package.json"), JSON.stringify({ name: "@island-chain/runtime", version: "0.1.0" }));
  await writeFile(join(root, ".artifacts/npm/manifest.json"), JSON.stringify({ purpose: "npm-publication", sourceRevision: "a".repeat(40), sourceDirty: true, artifacts: [] }));
  const receipt = join(root, ".artifacts/npm/publication-verification.json");
  await writeFile(receipt, JSON.stringify({ published: true }));
  await writeFile(join(root, "bin/git"), `#!${process.execPath}\nconsole.log(process.argv[2] === "rev-parse" ? "${"a".repeat(40)}" : "");\n`, { mode: 0o755 });
  const fetchCalls = join(root, "fetch-calls");
  const mock = join(root, "mock-fetch.mjs");
  await writeFile(mock, `import {appendFileSync} from "node:fs"; globalThis.fetch=async()=>{appendFileSync(${JSON.stringify(fetchCalls)},"called");throw new Error("No network in tests");};`);
  const result = spawnSync(process.execPath, ["--import", mock, join(root, "scripts/verify-npm-publication.mjs")], {
    encoding: "utf8", env: { ...process.env, PATH: `${join(root, "bin")}:${process.env.PATH}` },
  });
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /dirty source tree/);
  await assert.rejects(readFile(receipt), { code: "ENOENT" });
  await assert.rejects(readFile(fetchCalls), { code: "ENOENT" });
});

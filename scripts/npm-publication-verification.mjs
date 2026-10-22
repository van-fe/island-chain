import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { basename } from "node:path";
import { releaseVersion } from "./release-plan.mjs";
import { assertReleaseSource } from "./release-source.mjs";

export const publicRegistry = "https://registry.npmjs.org/";

export async function verificationBatch({ packages, version, release, source, readArtifact }) {
  assertReleaseSource(release, source);
  const distTag = releaseVersion(packages, version, `v${version}`);
  assert.ok(packages.length > 0, "No framework packages to verify");
  assert.equal(release.purpose, "npm-publication", "Expected npm publication artifacts");
  assert.ok(Array.isArray(release.artifacts), "Missing release artifact manifest");
  assert.equal(release.artifacts.length, packages.length, "Incomplete release artifact batch");
  const names = new Set(packages.map(({ manifest }) => manifest.name));
  assert.equal(names.size, packages.length, "Duplicate workspace package names");
  const artifacts = new Map();
  const filenames = new Set();
  for (const artifact of release.artifacts) {
    assert.ok(names.has(artifact.name), "Release artifact does not belong to the current workspace");
    assert.ok(!artifacts.has(artifact.name), "Duplicate release artifact");
    assert.equal(artifact.version, version, `Stale artifact version: ${artifact.name}`);
    assert.equal(typeof artifact.file, "string", "Missing tarball filename");
    assert.equal(basename(artifact.file), artifact.file, "Tarball filename must not contain a path");
    assert.ok(!/[\\\0]/.test(artifact.file) && artifact.file.endsWith(".tgz"), "Invalid tarball filename");
    assert.ok(!filenames.has(artifact.file), "Duplicate release tarball filename");
    assert.match(artifact.sha256 ?? "", /^[a-f0-9]{64}$/, "Missing artifact SHA-256");
    artifacts.set(artifact.name, artifact);
    filenames.add(artifact.file);
  }
  const batch = [];
  for (const { manifest } of packages) {
    assert.match(manifest.name, /^@island-chain\/[a-z0-9][a-z0-9._-]*$/, "Invalid framework package name");
    const artifact = artifacts.get(manifest.name);
    assert.ok(artifact, `Missing artifact: ${manifest.name}`);
    const bytes = await readArtifact(artifact.file);
    assert.equal(createHash("sha256").update(bytes).digest("hex"), artifact.sha256, `Tarball changed: ${manifest.name}`);
    batch.push({
      name: manifest.name, version, file: artifact.file, sha256: artifact.sha256,
      integrity: `sha512-${createHash("sha512").update(bytes).digest("base64")}`,
      packageUrl: `https://www.npmjs.com/package/${manifest.name}/v/${version}`,
    });
  }
  return { batch, distTag };
}

class VisibilityPending extends Error {}

async function publicPackage(expected, distTag, fetchMetadata, timeoutMs) {
  const url = new URL(encodeURIComponent(expected.name), publicRegistry);
  let response;
  try {
    response = await fetchMetadata(url, {
      method: "GET", headers: { accept: "application/json" }, credentials: "omit",
      redirect: "error", cache: "no-store", signal: AbortSignal.timeout(timeoutMs),
    });
  } catch { throw new VisibilityPending(`Public registry request failed: ${expected.name}`); }
  if (response.status === 404 || response.status === 429 || response.status >= 500) {
    throw new VisibilityPending(`Public package is not visible yet: ${expected.name}`);
  }
  assert.equal(response.status, 200, `Public registry returned HTTP ${response.status} for ${expected.name}`);
  let metadata;
  try { metadata = await response.json(); }
  catch { throw new Error(`Invalid public registry metadata: ${expected.name}`); }
  assert.equal(metadata?.name, expected.name, `Public package name mismatch: ${expected.name}`);
  const published = metadata.versions?.[expected.version];
  if (!published) throw new VisibilityPending(`Public version is not visible yet: ${expected.name}@${expected.version}`);
  assert.equal(published.name, expected.name, `Published package name mismatch: ${expected.name}`);
  assert.equal(published.version, expected.version, `Published package version mismatch: ${expected.name}`);
  assert.equal(published.dist?.integrity, expected.integrity, `Published artifact integrity mismatch: ${expected.name}@${expected.version}`);
  if (metadata["dist-tags"]?.[distTag] !== expected.version) {
    throw new VisibilityPending(`Public ${distTag} tag does not point to the release: ${expected.name}`);
  }
  return expected;
}

export async function verifyNpmPublication({
  packages, version, release, source, readArtifact, writeReceipt,
  fetchMetadata = globalThis.fetch,
  wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  attempts = 12, intervalMs = 5_000, timeoutMs = 10_000,
  now = () => new Date().toISOString(),
}) {
  assert.ok(Number.isInteger(attempts) && attempts >= 1 && attempts <= 30, "Invalid registry retry limit");
  assert.ok(Number.isFinite(intervalMs) && intervalMs >= 0 && intervalMs <= 30_000, "Invalid retry interval");
  assert.ok(Number.isFinite(timeoutMs) && timeoutMs >= 1 && timeoutMs <= 30_000, "Invalid request timeout");
  const { batch, distTag } = await verificationBatch({ packages, version, release, source, readArtifact });
  const verified = [];
  for (const expected of batch) {
    for (let attempt = 1; attempt <= attempts; attempt++) {
      try {
        verified.push(await publicPackage(expected, distTag, fetchMetadata, timeoutMs));
        break;
      } catch (error) {
        if (!(error instanceof VisibilityPending) || attempt === attempts) throw error;
        await wait(intervalMs);
      }
    }
  }
  const receipt = {
    generatedAt: now(), purpose: "npm-publication-verification", registry: publicRegistry,
    sourceRevision: release.sourceRevision, sourceDirty: false, version, distTag,
    published: true, packagesVerified: verified.length, packages: verified,
  };
  await writeReceipt(receipt);
  return receipt;
}

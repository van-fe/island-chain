import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";

export function readReleaseSource(root) {
  const git = (args) => execFileSync("git", args, { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
  return {
    sourceRevision: git(["rev-parse", "HEAD"]),
    sourceDirty: git(["status", "--porcelain", "--untracked-files=normal"]).length !== 0,
  };
}

export function assertReleaseSource(prepared, current) {
  assert.match(prepared.sourceRevision ?? "", /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/, "Release artifacts must record their source revision");
  assert.equal(prepared.sourceDirty, false, "Release artifacts were prepared from a dirty source tree; rebuild after committing");
  assert.equal(current.sourceDirty, false, "Current source tree is dirty; commit before publishing or verifying");
  assert.equal(prepared.sourceRevision, current.sourceRevision, "Release artifacts are stale: source revision differs from HEAD");
}

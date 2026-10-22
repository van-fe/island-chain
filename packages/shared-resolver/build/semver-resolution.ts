import { createHash } from "node:crypto";
import ts from "typescript";
import type { Plugin } from "vite";

// These classes stay private inside shared-resolver. Its only SemVer entry points
// are valid, Range construction and maxSatisfying; none call increment/build comparison or
// range intersection. CommonJS class exports prevent automatic method shaking.
// Pin the complete upstream inputs so an upgrade requires re-auditing that claim.
const inputs: Record<string, { hash: string; methods: string[] }> = {
  semver: {
    hash: "813b2c185512d30c9b931c2fed8140889d9d7490ceeeedc370da30337dc8ca57",
    methods: ["inc", "compareBuild", "toString"],
  },
  range: {
    hash: "a6544485aa8575aa9854c67e2caa67726815de18a482d0ceb8a1003244de3bc1",
    methods: ["intersects", "format", "toString"],
  },
  comparator: {
    hash: "054202956430d63d5ff4599fae09760ce465b489e4f0b5ef5ce7cc7ac21157ac",
    methods: ["intersects"],
  },
};

export function prunePrivateMethods(code: string, id: string, methods: readonly string[]) {
  const source = ts.createSourceFile(id, code, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
  const removals: Array<{ start: number; end: number; name: string }> = [];
  for (const statement of source.statements) {
    if (!ts.isClassDeclaration(statement)) continue;
    for (const member of statement.members) {
      if (!ts.isMethodDeclaration(member) || !ts.isIdentifier(member.name)
        || !methods.includes(member.name.text)) continue;
      removals.push({ start: member.getFullStart(), end: member.end, name: member.name.text });
    }
  }
  const expected = [...methods].sort();
  const actual = removals.map(({ name }) => name).sort();
  if (new Set(expected).size !== expected.length || actual.length !== expected.length
    || actual.some((name, index) => name !== expected[index])) {
    throw new Error(`Missing or duplicate private SemVer methods: ${id}`);
  }
  // Keep line/column offsets intact for the downstream source-map chain.
  for (const removal of removals.reverse()) {
    code = code.slice(0, removal.start)
      + code.slice(removal.start, removal.end).replace(/[^\r\n]/g, " ")
      + code.slice(removal.end);
  }
  return {
    code,
    map: {
      version: 3,
      sources: [id],
      sourcesContent: [source.text],
      names: [],
      mappings: code.split("\n").map((_, index) => index ? "AACA" : "AAAA").join(";"),
    },
  };
}

export function semverResolution(): Plugin {
  return {
    name: "island-chain-semver-resolution",
    enforce: "pre",
    transform(code, id) {
      const match = id.replaceAll("\\", "/").match(/\/semver\/classes\/(semver|range|comparator)\.js$/);
      if (!match) return;
      const input = inputs[match[1]!]!;
      if (createHash("sha256").update(code).digest("hex") !== input.hash) {
        throw new Error(`SemVer resolution optimization needs review for changed upstream source: ${id}`);
      }
      return prunePrivateMethods(code, id, input.methods);
    },
  };
}

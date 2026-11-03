import assert from "node:assert/strict";
import { cp, mkdir, readFile, readdir, realpath, rm, symlink, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { createRequire } from "node:module";

export async function linkPackage(source, destination) {
  await mkdir(dirname(destination), { recursive: true });
  await rm(destination, { recursive: true, force: true });
  await symlink(await realpath(source), destination, "dir");
}

async function copyPackage(source, destination) {
  await mkdir(destination, { recursive: true });
  await cp(source, destination, {
    recursive: true,
    filter: (path) => path !== resolve(source, "node_modules"),
  });
}

// Copy peer-sensitive code. Symlinking a workspace plugin would make Node resolve
// its development peer rather than the builder version selected by this consumer.
async function copyToolPlugin(source, destination, tool) {
  await copyPackage(source, destination);
  const manifest = JSON.parse(await readFile(resolve(source, "package.json"), "utf8"));
  for (const dependency of Object.keys({ ...manifest.dependencies, ...manifest.optionalDependencies })) {
    if (dependency === tool) continue;
    try {
      const dependencyManifest = createRequire(resolve(source, "package.json")).resolve(`${dependency}/package.json`);
      await linkPackage(dirname(dependencyManifest), resolve(destination, "node_modules", dependency));
    }
    catch (error) { if (!manifest.optionalDependencies?.[dependency]) throw error; }
  }
}

export async function isolateConsumer(repository, directory, row) {
  await rm(directory, { recursive: true, force: true });
  await mkdir(directory, { recursive: true });
  await writeFile(resolve(directory, "package.json"), JSON.stringify({ name: `builder-${row.id}`, private: true, type: "module" }));
  const modules = resolve(directory, "node_modules");
  const tools = resolve(repository, "examples/builder-matrix/node_modules");
  const source = resolve(repository, row.workspace ?? "examples/builder-matrix", "node_modules", row.alias);
  await linkPackage(source, resolve(modules, row.tool));
  const installed = JSON.parse(await readFile(resolve(source, "package.json"), "utf8"));
  assert.equal(installed.version, row.version, `${row.id} must use its locked builder version`);

  for (const entry of await readdir(resolve(repository, "packages"), { withFileTypes: true })) {
    if (!entry.isDirectory() || entry.name === "docs") continue;
    const original = resolve(repository, "packages", entry.name);
    let manifest;
    try { manifest = JSON.parse(await readFile(resolve(original, "package.json"), "utf8")); }
    catch (error) { if (error.code === "ENOENT") continue; throw error; }
    const destination = resolve(modules, manifest.name);
    await mkdir(destination, { recursive: true });
    await cp(resolve(original, "package.json"), resolve(destination, "package.json"));
    await cp(resolve(original, "dist"), resolve(destination, "dist"), { recursive: true });
    for (const [dependency, range] of Object.entries({ ...manifest.dependencies, ...manifest.optionalDependencies })) {
      if (range.startsWith("workspace:") || dependency === row.tool) continue;
      try { await linkPackage(resolve(original, "node_modules", dependency), resolve(destination, "node_modules", dependency)); }
      catch (error) { if (!manifest.optionalDependencies?.[dependency]) throw error; }
    }
  }
  for (const name of ["react", "react-dom", "@types/react", "@types/react-dom", "less", "tslib", "@types/webpack"]) {
    await linkPackage(resolve(tools, name), resolve(modules, name));
  }
  await linkPackage(resolve(repository, "node_modules/@types/node"), resolve(modules, "@types/node"));
  await linkPackage(resolve(repository, "node_modules/typescript"), resolve(modules, "typescript"));
  for (const name of ["mini-css-extract-plugin", "css-loader", "file-loader"]) {
    const original = await realpath(resolve(tools, name));
    await copyToolPlugin(original, resolve(modules, name), row.tool);
  }
  const runners = ["vite-case.mjs", "webpack-case.mjs", "webpack-worker.mjs", "umi-case.mjs", "run-case.mjs", "check-consumer-types.mjs"];
  for (const name of runners) await cp(resolve(repository, "tests/builder-versions", name), resolve(directory, name));
  return { installedVersion: installed.version, toolPath: await realpath(resolve(modules, row.tool)) };
}

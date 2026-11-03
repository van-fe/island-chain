import { generateKeyPairSync, verify } from "node:crypto";
import { describe, expect, it } from "vitest";
import { createBuildManifest, serializeUnsignedManifest } from "./build-manifest";

describe("createBuildManifest", () => {
  it("produces deterministic module graph, shared requirements, and SHA-384 metadata", () => {
    const manifest = createBuildManifest("orders", [
      {
        fileName: "assets/shared.js",
        isEntry: false,
        imports: [],
        dynamicImports: [],
        code: "export const shared = true;",
      },
      {
        fileName: "assets/orders.js",
        isEntry: true,
        facadeModuleId: "/repo/src/lifecycle.ts",
        imports: ["assets/shared.js"],
        dynamicImports: ["assets/lazy.js"],
        code: "export const mount = () => {};",
      },
    ], [{ fileName: "assets/orders.css", source: ".orders{}" }], "src/lifecycle.ts", {
      sharedDependencies: { imports: { react: "^19.0.0" } },
    });

    expect(manifest).toEqual({
      schemaVersion: 2,
      application: "orders",
      entry: "assets/orders.js",
      chunks: [
        {
          file: "assets/orders.js",
          entry: true,
          imports: ["assets/shared.js"],
          dynamicImports: ["assets/lazy.js"],
          integrity: expect.stringMatching(/^sha384-/),
        },
        {
          file: "assets/shared.js",
          entry: false,
          imports: [],
          dynamicImports: [],
          integrity: expect.stringMatching(/^sha384-/),
        },
      ],
      assets: [{ file: "assets/orders.css", integrity: expect.stringMatching(/^sha384-/) }],
      sharedDependencies: { imports: { react: "^19.0.0" } },
    });
  });

  it("optionally signs the canonical manifest with Ed25519", () => {
    const { privateKey, publicKey } = generateKeyPairSync("ed25519");
    const manifest = createBuildManifest("signed", [], [], undefined, {
      signing: {
        algorithm: "Ed25519",
        keyId: "release-2026",
        privateKey: privateKey.export({ type: "pkcs8", format: "pem" }).toString(),
      },
    });
    const { signature, ...unsigned } = manifest;

    expect(signature).toMatchObject({ algorithm: "Ed25519", keyId: "release-2026" });
    expect(verify(
      null,
      new TextEncoder().encode(serializeUnsignedManifest(unsigned)),
      publicKey,
      Buffer.from(signature!.value, "base64"),
    )).toBe(true);
  });

  it("selects only initial static styles in dependency order, retaining cascade order and removing duplicates", () => {
    const manifest = createBuildManifest("styled", [
      { fileName: "entry.js", isEntry: true, imports: ["shared.js", "layout.js"], dynamicImports: ["lazy.js"], styles: ["entry.css", "shared.css"] },
      { fileName: "shared.js", isEntry: false, imports: [], dynamicImports: [], styles: ["shared.css"] },
      { fileName: "layout.js", isEntry: false, imports: ["shared.js"], dynamicImports: [], styles: ["layout.css"] },
      { fileName: "lazy.js", isEntry: false, imports: ["shared.js"], dynamicImports: [], styles: ["lazy.css"] },
    ], ["entry.css", "shared.css", "layout.css", "lazy.css"].map((fileName) => ({ fileName, source: `.${fileName}{}` })));
    expect(manifest.styles?.map((style) => style.file)).toEqual(["shared.css", "layout.css", "entry.css"]);
    expect(manifest.styles).toEqual(manifest.styles?.map((style) => ({
      file: style.file,
      integrity: manifest.assets.find((asset) => asset.file === style.file)!.integrity,
    })));
  });

  it("handles cyclic static imports and unsplit build-wide CSS", () => {
    const chunks = [
      { fileName: "entry.js", isEntry: true, imports: ["shared.js"], dynamicImports: ["lazy.js"], styles: ["entry.css"] },
      { fileName: "shared.js", isEntry: false, imports: ["entry.js"], dynamicImports: [], styles: ["shared.css"] },
    ];
    const assets = ["entry.css", "shared.css", "bundle.css"].map((fileName) => ({ fileName, source: ".style{}" }));
    expect(createBuildManifest("cyclic", chunks, assets).styles?.map((style) => style.file)).toEqual(["shared.css", "entry.css"]);
    expect(createBuildManifest("unsplit", chunks, assets, undefined, { styles: ["bundle.css", "bundle.css"] }).styles?.map((style) => style.file)).toEqual(["bundle.css"]);
  });

  it("keeps the canonical unsigned representation unchanged when initial CSS metadata is absent", () => {
    const manifest = createBuildManifest("unstyled", [], []);
    expect(manifest).not.toHaveProperty("styles");
    expect(serializeUnsignedManifest(manifest)).toBe('{"schemaVersion":2,"application":"unstyled","chunks":[],"assets":[]}');
  });
});

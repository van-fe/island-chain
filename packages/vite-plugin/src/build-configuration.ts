import { version, type UserConfig } from "vite";
import { resolve } from "node:path";

type BundlerOptionsKey = "rollupOptions" | "rolldownOptions";

/** Vite 8 renamed this option when replacing Rollup with Rolldown. */
export function bundlerOptionsKey(viteVersion: string = version): BundlerOptionsKey {
  return Number.parseInt(viteVersion, 10) >= 8 ? "rolldownOptions" : "rollupOptions";
}

export function applicationBuildConfiguration(
  config: UserConfig,
  entry: string | undefined,
  viteVersion: string = version,
): UserConfig {
  const key = bundlerOptionsKey(viteVersion);
  const root = resolve(config.root ?? process.cwd());
  const bundler = config.build?.[key];
  // Vite 8 still accepts the old spelling as a deprecated alias.
  const legacy = key === "rolldownOptions" ? config.build?.rollupOptions : undefined;
  const input = bundler?.input ?? legacy?.input ?? (key === "rolldownOptions" ? config.input : undefined);
  const preserveEntrySignatures = bundler?.preserveEntrySignatures ?? legacy?.preserveEntrySignatures
    ?? (config.build?.lib ? "strict" : "exports-only");
  if (entry && preserveEntrySignatures === false) {
    throw new Error(
      `The micro application lifecycle entry requires exported signatures. ` +
      `Set build.${key}.preserveEntrySignatures to 'strict' or 'exports-only'.`,
    );
  }
  return {
    build: {
      [key]: {
        preserveEntrySignatures,
        // Library mode already obtains its entry from build.lib.entry and has no HTML requirement.
        ...(entry && !input && !config.build?.lib ? {
          input: { index: resolve(root, "index.html"), "micro-entry": resolve(root, entry) },
        } : {}),
      },
    },
  };
}

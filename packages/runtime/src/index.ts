import type { RuntimeOptions } from "@island-chain/contracts";
import { MicroRuntime } from "@island-chain/runtime-core";

export type * from "@island-chain/contracts";
export * from "@island-chain/compat-api";
export { MicroRuntime, createStore } from "@island-chain/runtime-core";

export function createRuntime(options: RuntimeOptions = {}): MicroRuntime {
  return new MicroRuntime(options);
}

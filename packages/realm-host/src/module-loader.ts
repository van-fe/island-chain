import { applyResourceAttributes } from "./resource-attributes";

export interface RealmBootstrapRequest {
  entry: string;
  ready(module: unknown): void;
  failed(error: unknown): void;
}

export type RealmBootstrapRegistry = Record<string, RealmBootstrapRequest>;
export type RealmWindow = Window & { __MICRO_FRAME_BOOTSTRAP__?: RealmBootstrapRegistry };

export interface ModuleLoaderOptions {
  entry: string;
  frameWindow: RealmWindow;
  hostWindow: Window;
  nativeHead: HTMLHeadElement;
  nativeCreateElement: Document["createElement"];
  bootstrapUrl: string;
  timeout: number;
  signal?: AbortSignal;
  crossOrigin?: string;
}

const moduleRequestSequences = new WeakMap<RealmWindow, number>();

export function loadRealmModule(options: ModuleLoaderOptions): Promise<unknown> {
  return new Promise((resolve, reject) => {
    if (options.signal?.aborted) { reject(options.signal.reason); return; }
    const sequence = (moduleRequestSequences.get(options.frameWindow) ?? 0) + 1;
    moduleRequestSequences.set(options.frameWindow, sequence);
    const requestId = `module-${sequence}`;
    const registry = options.frameWindow.__MICRO_FRAME_BOOTSTRAP__
      ?? Object.create(null) as RealmBootstrapRegistry;
    options.frameWindow.__MICRO_FRAME_BOOTSTRAP__ = registry;
    const bootstrap = options.nativeCreateElement("script");
    bootstrap.type = "module";
    applyResourceAttributes(bootstrap, options);
    const bootstrapUrl = new URL(options.bootstrapUrl);
    bootstrapUrl.searchParams.set("micro-frame-request", requestId);
    bootstrap.src = bootstrapUrl.href;
    let settled = false;
    const finish = (action: () => void) => {
      if (settled) return;
      settled = true;
      if (timeoutId !== undefined) options.hostWindow.clearTimeout(timeoutId);
      options.signal?.removeEventListener("abort", onAbort);
      delete registry[requestId];
      if (Object.keys(registry).length === 0
        && options.frameWindow.__MICRO_FRAME_BOOTSTRAP__ === registry) {
        delete options.frameWindow.__MICRO_FRAME_BOOTSTRAP__;
      }
      bootstrap.remove();
      action();
    };
    const timeoutId = options.timeout > 0 ? options.hostWindow.setTimeout(() => {
      finish(() => reject(new Error(`Timed out while importing micro application module ${options.entry}.`)));
    }, options.timeout) : undefined;
    const onAbort = () => finish(() => reject(options.signal?.reason));
    options.signal?.addEventListener("abort", onAbort, { once: true });
    registry[requestId] = {
      entry: options.entry,
      ready: (module) => finish(() => resolve(module)),
      failed: (error) => finish(() => reject(new Error(
        `Unable to import application module ${options.entry}: ${String(error)}`,
        { cause: error },
      ))),
    };
    bootstrap.addEventListener("error", () => finish(() => reject(
      new Error(`Unable to load Realm bootstrap: ${bootstrap.src}`),
    )), { once: true });
    options.nativeHead.append(bootstrap);
  });
}

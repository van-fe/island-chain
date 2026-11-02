import type { AppLifecycle, AppProps, Lifecycle, MaybePromise } from "@island-chain/contracts";

export interface UmiHistoryOptions {
  type?: "browser" | "hash" | "memory";
  initialEntries?: string[];
  initialIndex?: number;
}

export type UmiAppProps = AppProps<Record<string, unknown> & {
  base?: string;
  history?: UmiHistoryOptions | UmiHistoryOptions["type"];
}>;
export type UmiRuntimeHooks = Partial<Omit<AppLifecycle, "hydrate" | "activate" | "deactivate">>;

interface UmiBridgeOptions {
  unmount(container: HTMLElement): MaybePromise<void>;
  getHooks?(): MaybePromise<UmiRuntimeHooks>;
}

export interface UmiLifecycleBridge {
  readonly lifecycle: AppLifecycle;
  attachRenderer(render: () => unknown): void;
  commit(): void;
  fail(error: unknown): void;
  ownDocumentListeners(release: () => void): void;
  canRender(): boolean;
  getProps(): UmiAppProps | undefined;
  subscribe(listener: () => void): () => void;
}

function abortReason(signal: AbortSignal): unknown {
  return signal.reason ?? new Error("Umi rendering was aborted.");
}

function withSignal<T>(promise: Promise<T>, signal: AbortSignal): Promise<T> {
  if (signal.aborted) return Promise.reject(abortReason(signal));
  return new Promise<T>((resolve, reject) => {
    const abort = () => { cleanup(); reject(abortReason(signal)); };
    const cleanup = () => signal.removeEventListener("abort", abort);
    signal.addEventListener("abort", abort, { once: true });
    promise.then((value) => { cleanup(); resolve(value); }, (error: unknown) => { cleanup(); reject(error); });
  });
}

async function invoke(hook: Lifecycle | undefined, props: UmiAppProps): Promise<void> {
  for (const callback of hook ? Array.isArray(hook) ? hook : [hook] : []) await callback(props);
}

/** Connects Umi's own renderer to the ordinary application lifecycle, once per iframe Realm. */
export function createUmiLifecycleBridge(options: UmiBridgeOptions): UmiLifecycleBridge {
  let renderer: (() => unknown) | undefined;
  let disposed = false;
  let notifyReady!: () => void;
  const ready = new Promise<void>((resolve) => { notifyReady = resolve; });
  const listeners = new Set<() => void>();
  const documentListenerReleases = new Set<() => void>();
  const releaseDocumentListeners = () => {
    for (const release of documentListenerReleases) release();
    documentListenerReleases.clear();
  };
  let currentProps: UmiAppProps | undefined;
  let pendingCommit: { resolve(): void; reject(error: unknown): void } | undefined;
  const setProps = (props: UmiAppProps | undefined) => {
    currentProps = props ? { ...props } : undefined;
    for (const listener of [...listeners]) listener();
  };
  const hooks = async () => options.getHooks?.() ?? {};

  function renderAndWait(props: UmiAppProps): Promise<void> {
    const signal = props.$runtime.signal;
    if (signal.aborted) return Promise.reject(abortReason(signal));
    return new Promise<void>((resolve, reject) => {
      let settled = false;
      const finish = (failed: boolean, error?: unknown) => {
        if (settled) return;
        settled = true;
        signal.removeEventListener("abort", abort);
        pendingCommit = undefined;
        if (failed) reject(error);
        else resolve();
      };
      const abort = () => finish(true, abortReason(signal));
      pendingCommit = { resolve: () => finish(false), reject: (error) => finish(true, error) };
      signal.addEventListener("abort", abort, { once: true });
      try { Promise.resolve(renderer!()).catch((error: unknown) => finish(true, error)); }
      catch (error) { finish(true, error); }
    });
  }

  const lifecycle: AppLifecycle = {
    async bootstrap(props) {
      if (disposed) throw new Error("The Umi application has been disposed.");
      await withSignal(ready, props.$runtime.signal);
      setProps(props);
      await invoke((await hooks()).bootstrap, props);
    },
    async mount(props) {
      if (disposed) throw new Error("The Umi application has been disposed.");
      await withSignal(ready, props.$runtime.signal);
      setProps(props);
      try {
        await invoke((await hooks()).mount, props);
        await renderAndWait(props);
      } catch (error) {
        try { await options.unmount(props.container); }
        catch (cleanupError) { throw new AggregateError([error, cleanupError], "Umi rendering and cleanup failed."); }
        finally { releaseDocumentListeners(); setProps(undefined); }
        throw error;
      }
    },
    async update(props) {
      setProps(props);
      await invoke((await hooks()).update, props);
    },
    async unmount(props) {
      pendingCommit?.reject(new Error("Umi rendering was unmounted before its first commit."));
      try { await options.unmount(props.container); }
      finally {
        try { await invoke((await hooks()).unmount, props); }
        finally { releaseDocumentListeners(); setProps(undefined); }
      }
    },
    async dispose(props) {
      disposed = true;
      pendingCommit?.reject(new Error("The Umi application was disposed before rendering committed."));
      try { await invoke((await hooks()).dispose, props); }
      finally { releaseDocumentListeners(); listeners.clear(); currentProps = undefined; renderer = undefined; }
    },
  };

  return {
    lifecycle,
    attachRenderer(render) { if (!disposed) { renderer = render; notifyReady(); } },
    commit() { pendingCommit?.resolve(); },
    fail(error) { pendingCommit?.reject(error); },
    ownDocumentListeners(release) { if (disposed) release(); else documentListenerReleases.add(release); },
    canRender: () => !disposed && Boolean(currentProps && !currentProps.$runtime.signal.aborted && pendingCommit),
    getProps: () => currentProps,
    subscribe(listener) { listeners.add(listener); return () => { listeners.delete(listener); }; },
  };
}

import type { AppLifecycle, AppProps } from "@island-chain/contracts";
import type { ReactNode } from "react";
import * as ReactDOM from "react-dom";
import { createRootWithOwnedDocumentListeners } from "./root-document-listeners";

export interface LegacyReactLifecycleOptions<Props extends object> {
  render(props: AppProps<Props>): ReactNode;
}

interface LegacyRenderer {
  render(children: ReactNode, container: Element | DocumentFragment): unknown;
  hydrate(children: ReactNode, container: Element | DocumentFragment, committed: () => void): unknown;
  unmountComponentAtNode(container: Element | DocumentFragment): boolean;
}

function getLegacyRenderer(): LegacyRenderer {
  // These APIs are absent from React 19's types and runtime; never import react-dom/client here.
  const renderer = ReactDOM as unknown as Partial<LegacyRenderer>;
  if (typeof renderer.render !== "function" || typeof renderer.hydrate !== "function"
    || typeof renderer.unmountComponentAtNode !== "function") {
    throw new Error("The legacy React adapter requires React DOM 17 or 18. Use @island-chain/adapter-react for React 19.");
  }
  return renderer as LegacyRenderer;
}

/** React 17's synchronous renderer, available separately so consumers never resolve react-dom/client. */
export function createLegacyReactLifecycle<Props extends object>(
  options: LegacyReactLifecycleOptions<Props>,
): AppLifecycle<Props> {
  let container: HTMLElement | undefined;
  let releaseDocumentListeners: (() => void) | undefined;
  let pendingHydration: Promise<void> | undefined;
  let cancelHydration: (() => void) | undefined;

  return {
    mount(props) {
      const renderer = getLegacyRenderer();
      if (container) {
        renderer.render(options.render(props), container);
        return;
      }
      const owned = createRootWithOwnedDocumentListeners(props.container, () => {
        renderer.render(options.render(props), props.container);
      });
      container = props.container;
      releaseDocumentListeners = owned.release;
    },
    hydrate(props) {
      if (container) return pendingHydration;
      const signal = props.$runtime.signal;
      pendingHydration = new Promise<void>((resolve, reject) => {
        const release = () => { signal.removeEventListener("abort", abort); cancelHydration = undefined; };
        const finish = () => { release(); resolve(); };
        const fail = (error: unknown) => { release(); reject(error); };
        const abort = () => fail(signal.reason ?? new Error("Hydration aborted."));
        if (signal.aborted) { abort(); return; }
        cancelHydration = () => fail(new Error("React hydration was unmounted before committing."));
        signal.addEventListener("abort", abort, { once: true });
        try {
          const renderer = getLegacyRenderer();
          const owned = createRootWithOwnedDocumentListeners(props.container, () => {
            renderer.hydrate(options.render(props), props.container, finish);
          });
          container = props.container;
          releaseDocumentListeners = owned.release;
        } catch (error) { fail(error); }
      });
      return pendingHydration;
    },
    update(props) {
      if (container) getLegacyRenderer().render(options.render(props), container);
    },
    unmount() {
      cancelHydration?.();
      try { if (container) getLegacyRenderer().unmountComponentAtNode(container); }
      finally {
        releaseDocumentListeners?.();
        releaseDocumentListeners = undefined;
        container = undefined;
        pendingHydration = undefined;
      }
    },
  };
}

import type { AppLifecycle, AppProps } from "@island-chain/contracts";
import { createElement, useLayoutEffect, version, type ReactNode } from "react";
import { createRoot, hydrateRoot, type Root, type RootOptions, type HydrationOptions } from "react-dom/client";
import { React18HydrationBoundary } from "./react18-hydration-boundary";
import { createRootWithOwnedDocumentListeners } from "./root-document-listeners";

export interface ReactHydrationOptions extends HydrationOptions {
  /** Also reports fatal hydration failures when using React 18. */
  onUncaughtError?: (error: unknown, info: { componentStack?: string | undefined }) => void;
}

export interface ReactLifecycleOptions<Props extends object> {
  render(props: AppProps<Props>): ReactNode;
  rootOptions?: RootOptions;
  hydrationOptions?: ReactHydrationOptions;
}

function LifecycleRoot({ children, committed }: { children: ReactNode; committed?: () => void }) {
  useLayoutEffect(() => { committed?.(); }, [committed]);
  return children;
}

export function createReactLifecycle<Props extends object>(
  options: ReactLifecycleOptions<Props>,
): AppLifecycle<Props> {
  let root: Root | undefined;
  let pendingHydration: Promise<void> | undefined;
  let cancelHydration: (() => void) | undefined;
  let releaseRootDocumentListeners: (() => void) | undefined;
  let reportReact18HydrationError: ((error: unknown, info: { componentStack?: string | undefined }) => void) | undefined;

  const render = (props: AppProps<Props>, committed?: () => void) => {
    const children = createElement(LifecycleRoot, { children: options.render(props), committed });
    return reportReact18HydrationError
      ? createElement(React18HydrationBoundary, {
        children,
        failed: (error, info) => reportReact18HydrationError?.(error, { componentStack: info.componentStack ?? undefined }),
      })
      : children;
  };

  return {
    hydrate(props) {
      if (root) return pendingHydration;
      const signal = props.$runtime.signal;
      pendingHydration = new Promise<void>((resolve, reject) => {
        let settled = false;
        const release = () => { signal.removeEventListener("abort", abort); cancelHydration = undefined; };
        // A descendant layout effect can fail later in the same commit.
        const finish = () => queueMicrotask(() => {
          if (settled) return;
          settled = true;
          release();
          resolve();
        });
        const fail = (error: unknown) => {
          if (settled) return;
          settled = true;
          release();
          reject(error);
        };
        const abort = () => fail(signal.reason ?? new Error("Hydration aborted."));
        if (signal.aborted) { abort(); return; }
        cancelHydration = () => fail(new Error("React hydration was unmounted before committing."));
        signal.addEventListener("abort", abort, { once: true });
        try {
          const failed = (error: unknown, info: { componentStack?: string | undefined }) => {
            fail(error);
            options.hydrationOptions?.onUncaughtError?.(error, info);
          };
          if (version.startsWith("18.")) {
            reportReact18HydrationError = (error, info) => {
              // After hydration, let React's normal uncaught-error path handle failures.
              if (settled) throw error;
              failed(error, info);
            };
          }
          const ownedRoot = createRootWithOwnedDocumentListeners(props.container, () => hydrateRoot(
            props.container,
            render(props, finish),
            {
              ...options.hydrationOptions,
              onUncaughtError: failed,
            },
          ));
          root = ownedRoot.root;
          releaseRootDocumentListeners = ownedRoot.release;
        } catch (error) { fail(error); }
      });
      return pendingHydration;
    },
    mount(props) {
      if (!root) {
        const ownedRoot = createRootWithOwnedDocumentListeners(
          props.container,
          () => createRoot(props.container, options.rootOptions),
        );
        root = ownedRoot.root;
        releaseRootDocumentListeners = ownedRoot.release;
      }
      root.render(render(props));
    },
    update(props) {
      root?.render(render(props));
    },
    unmount() {
      cancelHydration?.();
      try { root?.unmount(); }
      finally {
        releaseRootDocumentListeners?.();
        releaseRootDocumentListeners = undefined;
        root = undefined;
        pendingHydration = undefined;
        reportReact18HydrationError = undefined;
      }
    },
  };
}

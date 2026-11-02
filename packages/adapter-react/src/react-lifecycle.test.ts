import type { AppLifecycle, AppProps } from "@island-chain/contracts";
import type { ReactElement } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const reactVersion = vi.hoisted(() => ({ current: "19.2.8" }));

vi.mock("react", async (original) => ({
  ...await original<typeof import("react")>(),
  get version() { return reactVersion.current; },
}));

const reactDom = vi.hoisted(() => {
  const selectionListener = vi.fn();
  const root = { render: vi.fn(), unmount: vi.fn() };
  return {
    selectionListener,
    root,
    createRoot: vi.fn((container: { ownerDocument: Document }) => {
      container.ownerDocument.addEventListener("selectionchange", selectionListener);
      return root;
    }),
    hydrateRoot: vi.fn(),
  };
});

vi.mock("react-dom/client", () => ({
  createRoot: reactDom.createRoot,
  hydrateRoot: reactDom.hydrateRoot,
}));

import { createReactLifecycle } from "./react-lifecycle";

describe("createReactLifecycle", () => {
  beforeEach(() => {
    reactVersion.current = "19.2.8";
    reactDom.selectionListener.mockClear();
    reactDom.root.render.mockClear();
    reactDom.root.unmount.mockClear();
    reactDom.createRoot.mockClear();
    reactDom.hydrateRoot.mockReset();
    reactDom.hydrateRoot.mockReturnValue(reactDom.root);
  });

  it("removes owner-Document listeners installed while creating the React root", () => {
    const ownerDocument = new EventTarget() as unknown as Document;
    const nativeAdd = ownerDocument.addEventListener;
    const container = { ownerDocument } as unknown as HTMLElement;
    const lifecycle = createReactLifecycle({ render: () => null });
    const props = {
      container,
      $runtime: { signal: new AbortController().signal },
    } as unknown as AppProps<object>;
    if (typeof lifecycle.mount !== "function" || typeof lifecycle.unmount !== "function") {
      throw new Error("Expected function lifecycles.");
    }

    lifecycle.mount(props);
    expect(ownerDocument.addEventListener).toBe(nativeAdd);
    ownerDocument.dispatchEvent(new Event("selectionchange"));
    expect(reactDom.selectionListener).toHaveBeenCalledTimes(1);

    lifecycle.unmount(props);
    ownerDocument.dispatchEvent(new Event("selectionchange"));
    expect(reactDom.selectionListener).toHaveBeenCalledTimes(1);
    expect(reactDom.root.unmount).toHaveBeenCalledOnce();
  });

  it("removes captured listeners when React root creation fails", () => {
    const ownerDocument = new EventTarget() as unknown as Document;
    const container = { ownerDocument } as unknown as HTMLElement;
    const lifecycle = createReactLifecycle({ render: () => null });
    if (typeof lifecycle.mount !== "function") throw new Error("Expected a mount function.");
    const mount = lifecycle.mount;
    reactDom.createRoot.mockImplementationOnce((failedContainer: { ownerDocument: Document }) => {
      failedContainer.ownerDocument.addEventListener("selectionchange", reactDom.selectionListener);
      throw new Error("injected root creation failure");
    });

    expect(() => mount({
      container,
      $runtime: { signal: new AbortController().signal },
    } as unknown as AppProps<object>)).toThrow("injected root creation failure");
    ownerDocument.dispatchEvent(new Event("selectionchange"));
    expect(reactDom.selectionListener).not.toHaveBeenCalled();
  });

  it("resolves hydration on commit and releases abort ownership", async () => {
    const { lifecycle, props, controller } = hydrationFixture();
    const remove = vi.spyOn(controller.signal, "removeEventListener");
    const pending = lifecycle.hydrate(props);
    const content = reactDom.hydrateRoot.mock.calls[0]![1] as ReactElement<{ committed(): void }>;
    content.props.committed();
    await expect(pending).resolves.toBeUndefined();
    expect(remove).toHaveBeenCalledWith("abort", expect.any(Function));
    lifecycle.update(props);
    expect(reactDom.root.render).toHaveBeenCalledOnce();
    lifecycle.unmount(props);
  });

  it("rejects fatal hydration failures and preserves the application callback", async () => {
    const onUncaughtError = vi.fn();
    const { lifecycle, props } = hydrationFixture(onUncaughtError);
    const pending = lifecycle.hydrate(props);
    const error = new Error("fatal hydration failure");
    const info = { componentStack: "BrokenComponent" };
    const options = reactDom.hydrateRoot.mock.calls[0]![2] as { onUncaughtError(error: unknown, info: object): void };
    options.onUncaughtError(error, info);
    await expect(pending).rejects.toBe(error);
    expect(onUncaughtError).toHaveBeenCalledWith(error, info);
    lifecycle.unmount(props);
  });

  it("does not create a hydration root after cancellation", async () => {
    const { lifecycle, props, controller } = hydrationFixture();
    const error = new Error("cancelled hydration");
    controller.abort(error);
    await expect(lifecycle.hydrate(props)).rejects.toBe(error);
    expect(reactDom.hydrateRoot).not.toHaveBeenCalled();
  });

  it("rejects pending hydration and releases its root when unmounted", async () => {
    const { lifecycle, props } = hydrationFixture();
    const pending = lifecycle.hydrate(props);
    lifecycle.unmount(props);
    await expect(pending).rejects.toThrow("unmounted before committing");
    expect(reactDom.root.unmount).toHaveBeenCalledOnce();
  });

  it("keeps React 18's hydration boundary stable across updates", async () => {
    reactVersion.current = "18.3.1";
    const { lifecycle, props } = hydrationFixture();
    const pending = lifecycle.hydrate(props);
    const initial = reactDom.hydrateRoot.mock.calls[0]![1] as ReactElement<{
      children: ReactElement<{ committed(): void }>;
      failed(error: unknown, info: object): void;
    }>;
    initial.props.children.props.committed();
    await pending;
    lifecycle.update(props);
    const updated = reactDom.root.render.mock.calls[0]![0] as ReactElement;
    expect(updated.type).toBe(initial.type);
    const laterError = new Error("update render failed");
    expect(() => initial.props.failed(laterError, {})).toThrow(laterError);
    lifecycle.unmount(props);
  });

  it("rejects React 18 hydration errors raised during the commit before resolving", async () => {
    reactVersion.current = "18.3.1";
    const onUncaughtError = vi.fn();
    const { lifecycle, props } = hydrationFixture(onUncaughtError);
    const pending = lifecycle.hydrate(props);
    const initial = reactDom.hydrateRoot.mock.calls[0]![1] as ReactElement<{
      children: ReactElement<{ committed(): void }>;
      failed(error: unknown, info: { componentStack?: string | null }): void;
    }>;
    const error = new Error("layout effect failed");
    initial.props.children.props.committed();
    initial.props.failed(error, { componentStack: "BrokenEffect" });
    await expect(pending).rejects.toBe(error);
    expect(onUncaughtError).toHaveBeenCalledWith(error, { componentStack: "BrokenEffect" });
    lifecycle.unmount(props);
  });
});

function hydrationFixture(onUncaughtError?: (error: unknown, info: { componentStack?: string }) => void) {
  const ownerDocument = new EventTarget() as unknown as Document;
  const controller = new AbortController();
  const props = {
    container: { ownerDocument },
    $runtime: { signal: controller.signal },
  } as unknown as AppProps<object>;
  const lifecycle: AppLifecycle<object> = createReactLifecycle({ render: () => null, hydrationOptions: { onUncaughtError } });
  const { hydrate, update, unmount } = lifecycle;
  if (typeof hydrate !== "function" || typeof update !== "function" || typeof unmount !== "function") {
    throw new Error("Expected function lifecycles.");
  }
  return { props, controller, lifecycle: { hydrate, update, unmount } };
}

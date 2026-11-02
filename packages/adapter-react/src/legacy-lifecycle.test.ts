import type { AppLifecycle, AppProps } from "@island-chain/contracts";
import { beforeEach, describe, expect, it, vi } from "vitest";

const reactDom = vi.hoisted(() => ({
  selectionListener: vi.fn(),
  render: vi.fn(),
  hydrate: vi.fn(),
  unmountComponentAtNode: vi.fn(),
}));

vi.mock("react-dom", () => reactDom);

import { createLegacyReactLifecycle } from "./legacy-lifecycle";

function fixture() {
  const ownerDocument = new EventTarget() as unknown as Document;
  const container = { ownerDocument } as unknown as HTMLElement;
  const controller = new AbortController();
  const props = { container, title: "First", $runtime: { signal: controller.signal } } as unknown as AppProps<{ title: string }>;
  const lifecycle = createLegacyReactLifecycle<{ title: string }>({ render: (current) => current.title });
  return { ownerDocument, container, controller, props, lifecycle: callable(lifecycle) };
}

function callable<Props extends object>(lifecycle: AppLifecycle<Props>) {
  const { mount, hydrate, update, unmount } = lifecycle;
  if (typeof mount !== "function" || typeof hydrate !== "function"
    || typeof update !== "function" || typeof unmount !== "function") {
    throw new Error("Expected function lifecycles.");
  }
  return { mount, hydrate, update, unmount };
}

describe("createLegacyReactLifecycle", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    reactDom.render.mockImplementation((_children, container: { ownerDocument: Document }) => {
      container.ownerDocument.addEventListener("selectionchange", reactDom.selectionListener);
    });
    reactDom.hydrate.mockImplementation((_children, container: { ownerDocument: Document }, committed: () => void) => {
      container.ownerDocument.addEventListener("selectionchange", reactDom.selectionListener);
      committed();
    });
  });

  it("renders, updates, unmounts and mounts again with document listener ownership", () => {
    const { lifecycle, props, container, ownerDocument } = fixture();
    const nativeAdd = ownerDocument.addEventListener;
    lifecycle.mount(props);
    expect(ownerDocument.addEventListener).toBe(nativeAdd);
    expect(reactDom.render).toHaveBeenLastCalledWith("First", container);
    lifecycle.update({ ...props, title: "Updated" });
    expect(reactDom.render).toHaveBeenLastCalledWith("Updated", container);
    ownerDocument.dispatchEvent(new Event("selectionchange"));
    expect(reactDom.selectionListener).toHaveBeenCalledOnce();
    lifecycle.unmount(props);
    ownerDocument.dispatchEvent(new Event("selectionchange"));
    expect(reactDom.selectionListener).toHaveBeenCalledOnce();
    expect(reactDom.unmountComponentAtNode).toHaveBeenLastCalledWith(container);
    lifecycle.mount(props);
    lifecycle.unmount(props);
    expect(reactDom.unmountComponentAtNode).toHaveBeenCalledTimes(2);
  });

  it("releases document listeners if the first render throws", () => {
    const { lifecycle, props, ownerDocument } = fixture();
    const error = new Error("render failed");
    reactDom.render.mockImplementationOnce((_children, container: { ownerDocument: Document }) => {
      container.ownerDocument.addEventListener("selectionchange", reactDom.selectionListener);
      throw error;
    });
    expect(() => lifecycle.mount(props)).toThrow(error);
    ownerDocument.dispatchEvent(new Event("selectionchange"));
    expect(reactDom.selectionListener).not.toHaveBeenCalled();
    lifecycle.unmount(props);
    expect(reactDom.unmountComponentAtNode).not.toHaveBeenCalled();
  });

  it("resolves hydration after the renderer commits and releases its listeners on unmount", async () => {
    const { lifecycle, props, container, ownerDocument } = fixture();
    await lifecycle.hydrate(props);
    expect(reactDom.hydrate).toHaveBeenLastCalledWith("First", container, expect.any(Function));
    lifecycle.update({ ...props, title: "Hydrated" });
    expect(reactDom.render).toHaveBeenLastCalledWith("Hydrated", container);
    lifecycle.unmount(props);
    ownerDocument.dispatchEvent(new Event("selectionchange"));
    expect(reactDom.selectionListener).not.toHaveBeenCalled();
  });

  it("rejects hydration render errors and releases document listeners", async () => {
    const { lifecycle, props, ownerDocument } = fixture();
    const error = new Error("hydrate failed");
    reactDom.hydrate.mockImplementationOnce((_children, container: { ownerDocument: Document }) => {
      container.ownerDocument.addEventListener("selectionchange", reactDom.selectionListener);
      throw error;
    });
    await expect(lifecycle.hydrate(props)).rejects.toBe(error);
    ownerDocument.dispatchEvent(new Event("selectionchange"));
    expect(reactDom.selectionListener).not.toHaveBeenCalled();
  });

  it("rejects already-aborted hydration before calling React", async () => {
    const { lifecycle, props, controller } = fixture();
    const reason = new Error("cancelled");
    controller.abort(reason);
    await expect(lifecycle.hydrate(props)).rejects.toBe(reason);
    expect(reactDom.hydrate).not.toHaveBeenCalled();
  });

  it("rejects pending hydration when unmounted", async () => {
    const { lifecycle, props, controller } = fixture();
    const remove = vi.spyOn(controller.signal, "removeEventListener");
    reactDom.hydrate.mockImplementationOnce(() => undefined);
    const pending = lifecycle.hydrate(props);
    lifecycle.unmount(props);
    await expect(pending).rejects.toThrow("unmounted before committing");
    expect(remove).toHaveBeenCalledWith("abort", expect.any(Function));
    expect(reactDom.unmountComponentAtNode).toHaveBeenCalledOnce();
  });
});

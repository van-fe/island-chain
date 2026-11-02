import { describe, expect, it, vi } from "vitest";
import type { AppLifecycle, AppProps } from "@island-chain/contracts";
import { createUmiLifecycleBridge, type UmiAppProps } from "./umi-lifecycle";

function props(signal = new AbortController().signal): UmiAppProps {
  return { name: "offers", title: "Offer", container: {}, overlayContainer: {}, $runtime: { signal } } as unknown as UmiAppProps;
}

async function invoke(lifecycle: AppLifecycle, key: keyof AppLifecycle, value: AppProps): Promise<void> {
  const callback = lifecycle[key];
  if (typeof callback !== "function") throw new Error(`Expected ${key} callback.`);
  await callback(value);
}

describe("Umi renderer lifecycle bridge", () => {
  it("defers the real Umi renderer until mount and waits for its commit", async () => {
    const bridge = createUmiLifecycleBridge({ unmount: vi.fn() });
    const render = vi.fn();
    bridge.attachRenderer(render);
    expect(render).not.toHaveBeenCalled();
    let settled = false;
    const mounting = invoke(bridge.lifecycle, "mount", props()).then(() => { settled = true; });
    await vi.waitFor(() => expect(render).toHaveBeenCalledOnce());
    expect(settled).toBe(false);
    bridge.commit();
    await mounting;
    expect(settled).toBe(true);
  });

  it("updates subscribed application props and hooks without recreating the renderer", async () => {
    const observed: string[] = [];
    const calls: string[] = [];
    const unmount = vi.fn();
    const bridge = createUmiLifecycleBridge({ unmount, getHooks: () => ({
      bootstrap: () => { calls.push("bootstrap"); },
      mount: () => { calls.push("mount"); },
      update: [(value) => { calls.push(String(value.title)); }],
      unmount: () => { calls.push("unmount"); },
      dispose: () => { calls.push("dispose"); },
    }) });
    const render = vi.fn(() => bridge.commit());
    bridge.attachRenderer(render);
    const value = props();
    await invoke(bridge.lifecycle, "bootstrap", value);
    const unsubscribe = bridge.subscribe(() => observed.push(String(bridge.getProps()?.title)));
    await invoke(bridge.lifecycle, "mount", value);
    await invoke(bridge.lifecycle, "update", { ...value, title: "Updated" });
    expect(bridge.getProps()?.title).toBe("Updated");
    expect(observed).toEqual(["Offer", "Updated"]);
    expect(render).toHaveBeenCalledOnce();
    unsubscribe();
    await invoke(bridge.lifecycle, "unmount", value);
    await invoke(bridge.lifecycle, "dispose", value);
    expect(unmount).toHaveBeenCalledWith(value.container);
    expect(bridge.getProps()).toBeUndefined();
    expect(calls).toEqual(["bootstrap", "mount", "Updated", "unmount", "dispose"]);
  });

  it("publishes a fresh snapshot when the Runtime reuses a mutated props object", async () => {
    const bridge = createUmiLifecycleBridge({ unmount: vi.fn() });
    bridge.attachRenderer(() => bridge.commit());
    const value = props();
    await invoke(bridge.lifecycle, "mount", value);
    const before = bridge.getProps();
    value.title = "Mutated";
    await invoke(bridge.lifecycle, "update", value);
    expect(bridge.getProps()).not.toBe(before);
    expect(before?.title).toBe("Offer");
    expect(bridge.getProps()?.title).toBe("Mutated");
  });

  it("cancels a mount while the asynchronously generated routes are still loading", async () => {
    const controller = new AbortController();
    const bridge = createUmiLifecycleBridge({ unmount: vi.fn() });
    const mounting = invoke(bridge.lifecycle, "mount", props(controller.signal));
    controller.abort(new Error("Route load cancelled"));
    await expect(mounting).rejects.toThrow("Route load cancelled");
    const render = vi.fn();
    bridge.attachRenderer(render);
    expect(render).not.toHaveBeenCalled();
  });

  it("rejects aborted pending rendering and releases the attempted root", async () => {
    const controller = new AbortController();
    const unmount = vi.fn();
    const bridge = createUmiLifecycleBridge({ unmount });
    const render = vi.fn();
    bridge.attachRenderer(render);
    const mounting = invoke(bridge.lifecycle, "mount", props(controller.signal));
    await vi.waitFor(() => expect(render).toHaveBeenCalledOnce());
    controller.abort(new Error("Render cancelled"));
    await expect(mounting).rejects.toThrow("Render cancelled");
    bridge.commit();
    expect(unmount).toHaveBeenCalledOnce();
    expect(bridge.getProps()).toBeUndefined();
  });

  it.each(["throw", "reject", "commit callback"] as const)("propagates a %s failure and clears application ownership", async (kind) => {
    const unmount = vi.fn();
    const bridge = createUmiLifecycleBridge({ unmount });
    bridge.attachRenderer(() => {
      if (kind === "throw") throw new Error("Renderer failed");
      if (kind === "reject") return Promise.reject(new Error("Renderer failed"));
      bridge.fail(new Error("Renderer failed"));
    });
    await expect(invoke(bridge.lifecycle, "mount", props())).rejects.toThrow("Renderer failed");
    expect(unmount).toHaveBeenCalledOnce();
    expect(bridge.getProps()).toBeUndefined();
  });

  it("preserves an undefined rejection value instead of reporting a successful mount", async () => {
    const unmount = vi.fn();
    const bridge = createUmiLifecycleBridge({ unmount });
    bridge.attachRenderer(() => bridge.fail(undefined));
    await expect(invoke(bridge.lifecycle, "mount", props())).rejects.toBeUndefined();
    expect(unmount).toHaveBeenCalledOnce();
    expect(bridge.getProps()).toBeUndefined();
  });

  it("still invokes the application cleanup hook when renderer unmount throws", async () => {
    const appCleanup = vi.fn();
    const bridge = createUmiLifecycleBridge({
      unmount: () => { throw new Error("Unmount failed"); },
      getHooks: () => ({ unmount: appCleanup }),
    });
    bridge.attachRenderer(() => bridge.commit());
    const value = props();
    await invoke(bridge.lifecycle, "mount", value);
    await expect(invoke(bridge.lifecycle, "unmount", value)).rejects.toThrow("Unmount failed");
    expect(appCleanup).toHaveBeenCalledOnce();
    expect(bridge.getProps()).toBeUndefined();
  });

  it("releases every synchronous renderer's owned Document listeners after root unmount", async () => {
    const calls: string[] = [];
    const bridge = createUmiLifecycleBridge({ unmount: () => { calls.push("unmount"); } });
    bridge.attachRenderer(() => {
      bridge.ownDocumentListeners(() => { calls.push("release root"); });
      bridge.ownDocumentListeners(() => { calls.push("release nested root"); });
      bridge.commit();
    });
    const value = props();
    await invoke(bridge.lifecycle, "mount", value);
    expect(calls).toEqual([]);
    await invoke(bridge.lifecycle, "unmount", value);
    await invoke(bridge.lifecycle, "dispose", value);
    expect(calls).toEqual(["unmount", "release root", "release nested root"]);
  });

  it("blocks a deferred renderer from acquiring document ownership after cancellation or disposal", async () => {
    const controller = new AbortController();
    const bridge = createUmiLifecycleBridge({ unmount: vi.fn() });
    const render = vi.fn();
    bridge.attachRenderer(render);
    expect(bridge.canRender()).toBe(false);
    const value = props(controller.signal);
    const mounting = invoke(bridge.lifecycle, "mount", value);
    await vi.waitFor(() => expect(render).toHaveBeenCalledOnce());
    expect(bridge.canRender()).toBe(true);
    controller.abort(new Error("Cancelled pending route"));
    await expect(mounting).rejects.toThrow("Cancelled pending route");
    expect(bridge.canRender()).toBe(false);
    await invoke(bridge.lifecycle, "dispose", value);
    const release = vi.fn();
    bridge.ownDocumentListeners(release);
    expect(release).toHaveBeenCalledOnce();
    expect(bridge.canRender()).toBe(false);
    await expect(invoke(bridge.lifecycle, "mount", props())).rejects.toThrow("disposed");
  });
});

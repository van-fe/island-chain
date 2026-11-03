import type { AppLifecycle } from "@island-chain/contracts";
import { createDomSurface } from "@island-chain/dom-surface";
import { RealmHost } from "@island-chain/realm-host";
import { afterEach, describe, expect, it, vi } from "vitest";

interface ManifestStylesWindow extends Window {
  __manifestStylesObserved?: { color: string; background: string; order: string; nativeRealmNode: boolean };
}

const cleanup: Array<() => void> = [];
const absolute = (file: string) => new URL(`/manifest-styles/${file}`, location.origin).href;

function application(name: string) {
  const container = document.body.appendChild(document.createElement("section"));
  const surface = createDomSurface(container, name, `${name}:1`);
  const beforeExecute = vi.fn();
  const realm = new RealmHost(surface, {
    bootstrapUrl: new URL("/realm-bootstrap.js", location.origin).href,
    beforeExecute,
  });
  let destroyed = false;
  const destroy = () => {
    if (destroyed) return;
    destroyed = true;
    realm.destroy();
    surface.destroy();
  };
  cleanup.push(() => { destroy(); container.remove(); });
  return { container, surface, realm, destroy, beforeExecute };
}

async function invoke(phase: AppLifecycle["mount"]): Promise<void> {
  for (const callback of typeof phase === "function" ? [phase] : phase) await callback({} as never);
}

function loaded(node: HTMLElement): Promise<void> {
  return new Promise((resolve, reject) => {
    const clear = () => { node.removeEventListener("load", success); node.removeEventListener("error", failure); };
    const success = () => { clear(); resolve(); };
    const failure = () => { clear(); reject(new Error(`Unable to preload SSR fixture ${node.localName}.`)); };
    node.addEventListener("load", success, { once: true });
    node.addEventListener("error", failure, { once: true });
  });
}

afterEach(() => { for (const destroy of cleanup.splice(0).reverse()) destroy(); });

describe("native ESM manifest stylesheet contracts", () => {
  it("applies initial CSS in cascade order before iframe module execution without activating lazy asset CSS or styling the host", async () => {
    const { container, surface, realm, destroy, beforeExecute } = application("manifest-styles-initial");
    const outside = document.body.appendChild(document.createElement("div"));
    outside.className = "manifest-style-probe";
    const hostColor = getComputedStyle(outside).color;
    cleanup.push(() => outside.remove());
    const lifecycle = await realm.load({
      type: "module", url: absolute("entry.js"), manifest: { url: absolute("initial.json") },
    });
    const frame = realm.iframe!;
    const frameWindow = frame.contentWindow as ManifestStylesWindow;
    const probe = surface.body.querySelector<HTMLElement>("[data-manifest-styles-probe]")!;
    const links = [...surface.head.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"]')];

    expect(frameWindow.__manifestStylesObserved).toEqual({
      color: "rgb(20, 80, 120)", background: "rgb(240, 241, 242)", order: "entry-ready", nativeRealmNode: true,
    });
    expect(beforeExecute).toHaveBeenCalledOnce();
    expect(links.map((link) => new URL(link.href).pathname)).toEqual([
      "/manifest-styles/base.css", "/manifest-styles/initial.css",
    ]);
    expect(links.every((link) => link.integrity.startsWith("sha384-") && link.getRootNode() === surface.shadowRoot)).toBe(true);
    expect(surface.shadowRoot.querySelector('link[href$="lazy.css"]')).toBeNull();
    expect(document.querySelector("[data-manifest-styles-probe]")).toBeNull();
    expect(document.querySelector('link[href*="/manifest-styles/"]')).toBeNull();
    expect(Reflect.get(window, "__manifestStylesObserved")).toBeUndefined();
    expect(getComputedStyle(outside).color).toBe(hostColor);
    await invoke(lifecycle.mount);
    expect(probe.textContent).toBe("manifest styles mounted");

    destroy();
    expect(frame.isConnected).toBe(false);
    expect(probe.isConnected).toBe(false);
    expect(links.every((link) => !link.isConnected)).toBe(true);
    expect(container.childElementCount).toBe(0);
  });

  it("waits only for new manifest styles when the surface already contains loaded SSR styles and a complete image", async () => {
    const { container, surface, realm, destroy, beforeExecute } = application("manifest-styles-existing-ssr");
    const oldStyle = document.createElement("link");
    const oldImage = document.createElement("img");
    const ready = Promise.all([loaded(oldStyle), loaded(oldImage)]);
    oldStyle.rel = "stylesheet";
    oldStyle.href = absolute("base.css");
    oldImage.src = new URL("/write-assets/pixel.svg", location.origin).href;
    surface.head.append(oldStyle);
    surface.body.append(oldImage);
    await ready;
    expect(oldStyle.sheet).not.toBeNull();
    expect(oldImage.complete).toBe(true);
    expect(oldImage.naturalWidth).toBe(1);
    const repeatedOldLoad = vi.fn();
    oldStyle.addEventListener("load", repeatedOldLoad);
    oldImage.addEventListener("load", repeatedOldLoad);
    const controller = new AbortController();
    const deadline = setTimeout(() => controller.abort(new Error("Initial styles waited for old SSR events.")), 5_000);
    let lifecycle: AppLifecycle;
    try {
      lifecycle = await realm.load({
        type: "module", url: absolute("entry.js"), manifest: { url: absolute("initial.json") },
      }, undefined, controller.signal);
    } finally { clearTimeout(deadline); }
    expect(repeatedOldLoad).not.toHaveBeenCalled();
    expect((realm.iframe!.contentWindow as ManifestStylesWindow).__manifestStylesObserved).toMatchObject({
      color: "rgb(20, 80, 120)", background: "rgb(240, 241, 242)", order: "entry-ready",
    });
    expect(beforeExecute).toHaveBeenCalledOnce();
    expect(oldStyle.isConnected && oldImage.isConnected && oldImage.complete).toBe(true);
    await invoke(lifecycle.mount);
    expect(surface.body.querySelector("[data-manifest-styles-probe]")?.textContent).toBe("manifest styles mounted");
    await invoke(lifecycle.unmount);
    expect(surface.body.querySelector("[data-manifest-styles-probe]")).toBeNull();
    const frame = realm.iframe!;
    destroy();
    expect(frame.isConnected || oldStyle.isConnected || oldImage.isConnected).toBe(false);
    expect(container.childElementCount).toBe(0);
  });

  it.each([
    ["missing", "missing.css"],
    ["wrong-integrity", "tampered.css"],
  ])("rejects %s initial CSS before executing the module and releases its styles and Realm", async (manifest, file) => {
    const { container, surface, realm, destroy, beforeExecute } = application(`manifest-styles-${manifest}`);
    await expect(realm.load({
      type: "module", url: absolute("entry.js"), manifest: { url: absolute(`${manifest}.json`) },
    })).rejects.toThrow(`Unable to load ${absolute(file)}`);
    const frame = realm.iframe!;
    const links = [...surface.head.querySelectorAll('link[rel="stylesheet"]')];
    expect((frame.contentWindow as ManifestStylesWindow).__manifestStylesObserved).toBeUndefined();
    expect(surface.body.querySelector("[data-manifest-styles-probe]")).toBeNull();
    expect(beforeExecute).not.toHaveBeenCalled();
    expect(links.length).toBeGreaterThan(0);
    destroy();
    expect(frame.isConnected).toBe(false);
    expect(links.every((link) => !link.isConnected)).toBe(true);
    expect(container.childElementCount).toBe(0);
  });

  it("aborts a pending native stylesheet before entry execution and destroys the unfinished surface", async () => {
    const { container, surface, realm, destroy, beforeExecute } = application("manifest-styles-abort");
    const controller = new AbortController();
    let pendingLink: HTMLLinkElement | undefined;
    let abortedBeforeSheet = false;
    const observer = new MutationObserver(() => {
      const link = surface.head.querySelector<HTMLLinkElement>('link[href$="/manifest-styles/abort.css"]');
      if (!link) return;
      pendingLink = link;
      abortedBeforeSheet = link.sheet === null;
      observer.disconnect();
      controller.abort(new Error("Abort pending manifest stylesheet"));
    });
    observer.observe(surface.head, { childList: true });
    cleanup.push(() => observer.disconnect());
    await expect(realm.load({
      type: "module", url: absolute("entry.js"), manifest: { url: absolute("abort.json") },
    }, undefined, controller.signal)).rejects.toThrow("Abort pending manifest stylesheet");
    expect(abortedBeforeSheet).toBe(true);
    expect(pendingLink).toBeDefined();
    expect(beforeExecute).not.toHaveBeenCalled();
    const frame = realm.iframe!;
    expect((frame.contentWindow as ManifestStylesWindow).__manifestStylesObserved).toBeUndefined();
    destroy();
    expect(frame.isConnected).toBe(false);
    expect(pendingLink!.isConnected).toBe(false);
    expect(container.childElementCount).toBe(0);
  });
});

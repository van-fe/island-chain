import type { DomSurface } from "@island-chain/dom-surface";
import type { ResolvedHtmlEntry } from "@island-chain/entry-resolver";
import { collectCommentAnchors } from "./comment-anchors";
import { applyResourceAttributes } from "./resource-attributes";

export function installHtmlEntryStyles(entry: Pick<ResolvedHtmlEntry, "styles">, surface: DomSurface): HTMLLinkElement[] {
  const doc = surface.host.ownerDocument;
  const links: HTMLLinkElement[] = [];
  const markers = collectCommentAnchors(surface.body);
  for (const style of entry.styles) {
    const element = doc.createElement(style.type);
    surface.styles.track(element);
    for (const [name, value] of Object.entries(style.attributes ?? {})) {
      if (!/^on/i.test(name)) element.setAttribute(name, value);
    }
    applyResourceAttributes(element, style);
    if (style.type === "style") element.textContent = style.content ?? "";
    else {
      const link = element as HTMLLinkElement;
      links.push(link);
      link.rel = "stylesheet";
      link.href = style.href ?? "";
    }
    const marker = style.bodyAnchor ? markers.get(style.bodyAnchor) : undefined;
    if (marker) marker.replaceWith(element);
    else surface.head.append(element);
  }
  return links;
}

/** Visible styles and images belong to the host document, but delay app load. */
export function observeHtmlEntryResources(surface: DomSurface, signal?: AbortSignal): { wait(styles?: HTMLLinkElement[]): Promise<void>; destroy(): void } {
  const settled = new WeakSet<EventTarget>();
  const remember = (event: Event) => { if (event.target) settled.add(event.target); };
  surface.shadowRoot.addEventListener("load", remember, true);
  surface.shadowRoot.addEventListener("error", remember, true);
  return {
    destroy() {
      surface.shadowRoot.removeEventListener("load", remember, true);
      surface.shadowRoot.removeEventListener("error", remember, true);
    },
    async wait(styles) {
      // Explicit links were just installed in the same task. Their own native events
      // validate initial CSS without waiting on already-loaded SSR resources.
      const nodes = styles ?? [...surface.shadowRoot.querySelectorAll<HTMLLinkElement | HTMLImageElement>('link[rel~="stylesheet"][href], img')];
      await Promise.all(nodes.map((node) => {
        if (settled.has(node) || !styles && (node.localName === "img" ? (node as HTMLImageElement).complete : !!(node as HTMLLinkElement).sheet)) return;
        return new Promise<void>((resolve, reject) => {
          const finish = (event: Event) => {
            cleanup();
            if (styles && event.type === "error") reject(new Error(`Unable to load ${(node as HTMLLinkElement).href}`));
            else resolve();
          };
          const abort = () => { cleanup(); reject(signal?.reason); };
          const cleanup = () => {
            node.removeEventListener("load", finish);
            node.removeEventListener("error", finish);
            signal?.removeEventListener("abort", abort);
          };
          node.addEventListener("load", finish, { once: true });
          node.addEventListener("error", finish, { once: true });
          signal?.addEventListener("abort", abort, { once: true });
          if (signal?.aborted) abort();
        });
      }));
    },
  };
}

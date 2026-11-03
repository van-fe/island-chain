import type { AppLifecycle } from "@island-chain/contracts";
import type { DocumentWriteController } from "@island-chain/dom-bridge";
import type { DomSurface } from "@island-chain/dom-surface";
import type { ResolvedEntry } from "@island-chain/entry-resolver";
import { discoverGlobalLifecycle, normalizeLifecycle } from "./lifecycle-discovery";
import type { RealmWindow } from "./module-loader";
import { executeScript } from "./script-executor";
import { scheduleHtmlEntryScripts } from "./script-scheduler";
import { installHtmlEntryStyles, observeHtmlEntryResources } from "./html-entry-styles";
import { applyHtmlRootAttributes } from "./html-root-attributes";
import { collectCommentAnchors } from "./comment-anchors";

export interface EntryLoaderOptions {
  entry: ResolvedEntry;
  signal?: AbortSignal;
  surface: DomSurface;
  frameWindow: RealmWindow;
  hostWindow: Window;
  nativeHead: HTMLHeadElement;
  nativeCreateElement: Document["createElement"];
  importModule(entry: string, crossOrigin?: string): Promise<unknown>;
  documentWrite: DocumentWriteController;
  completeParsing?(): void;
  completeDeferred?(): void;
  beforeExecute?(): Promise<void>;
  prepareSubtree?(root: ParentNode): void;
}

export async function loadEntry(options: EntryLoaderOptions): Promise<AppLifecycle> {
  const resources = observeHtmlEntryResources(options.surface, options.signal);
  try {
    if (options.entry.type === "html") {
      applyHtmlRootAttributes(options.entry, options.surface);
      if (options.entry.headTemplate) {
        const metadata = options.hostWindow.document.createElement("template");
        metadata.innerHTML = options.entry.headTemplate;
        const content = options.hostWindow.document.adoptNode(metadata.content);
        options.prepareSubtree?.(content);
        options.surface.head.append(content);
      }
      options.surface.body.innerHTML = options.entry.template;
    }
    const styles = installHtmlEntryStyles({ styles: options.entry.styles ?? [] }, options.surface);
    if (options.entry.type === "module") {
      if (styles.length) await resources.wait(styles);
      await options.beforeExecute?.();
      options.signal?.throwIfAborted();
      return normalizeLifecycle(await options.importModule(options.entry.url));
    }
    options.prepareSubtree?.(options.surface.body);
    const anchors = collectCommentAnchors(options.surface.body);
    const scripts = options.entry.scripts.filter(
      (script) => !script.noModule
        && !(script.type === "module" && script.src?.includes("/@vite/client")),
    );

    const previousGlobals = new Set(Reflect.ownKeys(options.frameWindow));
    await options.beforeExecute?.();
    options.signal?.throwIfAborted();
    const executed = await scheduleHtmlEntryScripts(scripts, async (script) => {
      options.signal?.throwIfAborted();
      let result: unknown;
      if (script.type === "module" && script.src) result = await options.importModule(script.src, script.crossOrigin);
      else await executeScript(script, options.nativeHead, options.nativeCreateElement, options.signal, (element) => {
        options.documentWrite.registerScript(
          element,
          script.documentWriteAnchor ? anchors.get(script.documentWriteAnchor) : undefined,
          script.documentWriteTarget === "head" ? options.surface.head : options.surface.body,
        );
      });
      await options.documentWrite.flush();
      options.signal?.throwIfAborted();
      return result;
    }, { beforeDeferred: options.completeParsing, afterDeferred: options.completeDeferred });
    for (const script of options.entry.scripts) {
      if (script.documentWriteAnchor) anchors.get(script.documentWriteAnchor)?.remove();
    }
    await resources.wait();
    return discoverGlobalLifecycle(
      options.frameWindow,
      previousGlobals,
      options.entry.url,
      options.entry.globalName,
      executed.map(({ result }) => result),
    );
  } finally { resources.destroy(); }
}

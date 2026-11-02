interface RootDocumentListener {
  readonly type: string;
  readonly listener: EventListenerOrEventListenerObject;
  readonly options?: boolean | AddEventListenerOptions;
}

/** React leaves some owner-Document delegation listeners installed after unmounting. */
export function createRootWithOwnedDocumentListeners<T>(container: Element | DocumentFragment, create: () => T): {
  readonly root: T;
  release(): void;
} {
  const ownerDocument = container.ownerDocument;
  const previousAdd = Object.getOwnPropertyDescriptor(ownerDocument, "addEventListener");
  const nativeAdd = ownerDocument.addEventListener;
  const nativeRemove = ownerDocument.removeEventListener;
  const listeners: RootDocumentListener[] = [];
  const addEventListener: Document["addEventListener"] = function(type: string, listener: EventListenerOrEventListenerObject | null, eventOptions?: boolean | AddEventListenerOptions) {
    if (!listener) return;
    nativeAdd.call(ownerDocument, type, listener, eventOptions);
    listeners.push({ type, listener, options: eventOptions });
  };
  Object.defineProperty(ownerDocument, "addEventListener", {
    configurable: true,
    writable: true,
    value: addEventListener,
  });
  const release = (): void => {
    for (const { type, listener, options } of listeners.splice(0).reverse()) {
      nativeRemove.call(ownerDocument, type, listener, options);
    }
  };
  try {
    return { root: create(), release };
  } catch (error) {
    release();
    throw error;
  } finally {
    if (ownerDocument.addEventListener === addEventListener) {
      if (previousAdd) Object.defineProperty(ownerDocument, "addEventListener", previousAdd);
      else Reflect.deleteProperty(ownerDocument, "addEventListener");
    }
  }
}

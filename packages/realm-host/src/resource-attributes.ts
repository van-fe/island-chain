interface ResourceAttributes {
  crossOrigin?: string;
  integrity?: string;
  nonce?: string;
  referrerPolicy?: string;
  media?: string;
}

/** Set request metadata before connecting an external script or stylesheet. */
export function applyResourceAttributes(element: Element, attributes: ResourceAttributes): void {
  for (const key of ["crossOrigin", "integrity", "nonce", "referrerPolicy", "media"] as const) {
    const value = attributes[key];
    if (value) element.setAttribute(key, value);
  }
}

/** Preserve opaque/fragment URLs and the original spacing of values left untouched. */
export function rewriteAssetUrl(value: string, baseURL: string): string {
  const url = value.trim();
  return !url || /^(?:[a-z][a-z\d+.-]*:|#|\/\/)/i.test(url)
    ? value
    : new URL(url, baseURL).href;
}

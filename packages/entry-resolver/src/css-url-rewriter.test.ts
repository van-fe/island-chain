import { describe, expect, it } from "vitest";
import valueParser from "postcss-value-parser";
import { rewriteCssUrls } from "./css-url-rewriter";

// Keep the pre-optimization implementation as an independent oracle, including
// its URL handling and parser serialization quirks, rather than sharing helpers.
function legacyRewriteCssUrls(input: string, baseURL: string): string {
  const parsed = valueParser(input);
  const rewrite = (value: string): string => {
    const url = value.trim();
    return !url || /^(?:[a-z][a-z\d+.-]*:|#|\/\/)/i.test(url)
      ? value : new URL(url, baseURL).href;
  };
  parsed.walk((node) => {
    if (node.type !== "function") return;
    const name = node.value.toLowerCase();
    if (name === "url") {
      const meaningful = node.nodes.filter(({ type }) => type !== "space" && type !== "comment");
      const value = meaningful.length === 1 ? meaningful[0] : undefined;
      if (value && (value.type === "word" || value.type === "string")) value.value = rewrite(value.value);
      return false;
    }
    if (name === "image-set" || name === "-webkit-image-set") {
      for (const candidate of node.nodes) {
        if (candidate.type === "string") candidate.value = rewrite(candidate.value);
      }
    }
  });
  return parsed.toString();
}

function outcome(rewrite: typeof rewriteCssUrls, input: string, baseURL: string) {
  try { return { value: rewrite(input, baseURL) }; }
  catch (error) {
    if (!(error instanceof Error)) throw error;
    return { error: error.name, message: error.message };
  }
}

const corpus = [
  "", "url()", "url(  )", "URL()", "url(./asset.png)", "URL(./asset.png)",
  "uRl('../with space.png')", 'url("./quoted.png")', "url( a b )",
  "url(https://cdn.example/a.png)", "url(data:image/png,a,b)", "url(#fragment)",
  "url(//cdn.example/a.png)", "url(\\#escaped)", "url(./a\\)b.png)",
  "url(./a\\\\)tail)", 'url("a\\\"b.png")', "url('a\\'b.png')",
  "url(foo/*opaque*/bar)", "URL(/*before*/foo/*after*/)", "URL(foo/bar)",
  "URL(U+1234)", "URL(u+????)", "url(U+1234)", "URL(U+1234G)",
  'image-set("a.png" 1x, url(b.png) 2x)',
  'IMAGE-SET("a.png" 1x, "b.png" 2x)',
  '-webkit-image-set( "a.png" 1x, type("image/png"), url(b.png) 2x )',
  'image-set(type("image/png") "a.png" 1x, linear-gradient("keep") 2x)',
  "var(--asset, url(./fallback.png))", "calc(url(x.png) / 2 * var(--ratio))",
  "URL(calc(1 * 2))", "url(var(--asset))", "url(url(./nested))",
  "/* url(no.png) */ url(yes.png)", '"url(no.png)" url(yes.png)',
  "url(foo", "url(foo ", "url(  ", 'url("foo', 'URL("foo',
  "URL(/* unclosed", "image-set('one.png', url(two.png)",
  "url(foo\\)", "url(foo\\", "url(./雪.png)", "url(\u0000x.png)",
  "(url(a.png))", ") url(a.png)", "image-set(url(a.png) 'b.png')",
  "url(/*comment*/)", 'URL(/*comment*/"a.png"/*tail*/)',
  "/*/", "/*/URL(a.png)", "URL(/*/a.png)", "image-set(/*/'a.png')",
  "url(http://[invalid)", "URL(http://[invalid)",
];

function randomizedCss(count: number): string[] {
  let state = 0x1a2b3c4d;
  const random = (limit: number): number => {
    state = (state + 0x6d2b79f5) >>> 0;
    let mixed = Math.imul(state ^ (state >>> 15), state | 1);
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
    return ((mixed ^ (mixed >>> 14)) >>> 0) % limit;
  };
  const choose = <T>(values: readonly T[]): T => values[random(values.length)]!;
  const words = ["./a.png", "../b.svg#x", "/root.webp", "https://cdn.example/x", "data:image/png,a,b", "#id", "//cdn/x", "a\\)b", "a\\\\", "雪.png", "U+12??", "u+1234", "http://[bad", "--var", "1x", ""];
  const spaces = ["", " ", "\t", "\n", "\r\f", "\u0000"];
  const term = (depth: number): string => {
    if (depth > 2 || random(4) === 0) return choose(words);
    if (random(4) === 0) return `${choose(["'", '"'])}${choose(words)}${choose(["'", '"', ""])}`;
    if (random(5) === 0) return choose(["/* keep */", "/* url(skip) */", "/* unclosed"]);
    const name = choose(["url", "URL", "uRl", "image-set", "-webkit-image-set", "IMAGE-SET", "calc", "var", "fn", ""]);
    const children = Array.from({ length: random(4) }, () => term(depth + 1));
    const content = children.join(choose([" ", ",", ":", "/", "*", " /* separator */ "]));
    return `${name}(${choose(spaces)}${content}${choose(spaces)}${choose([")", ")", ")", ""])}`;
  };
  const grammar = Array.from({ length: count }, () => Array.from({ length: random(3) + 1 }, () => term(0)).join(choose(spaces)));
  const fragments = ["url", "URL", "uRl", "image-set", "-webkit-image-set", "calc", "url(", "URL(", "image-set(", "(", ")", "'", '"', "\\", "/*", "*/", " ", "\n", "\t", "\u0000", "/", ":", ",", "*", "a.png", "./a", "U+1234", "雪", "http://[bad"];
  const malformed = Array.from({ length: count }, () => Array.from({ length: random(20) + 1 }, () => choose(fragments)).join(""));
  return [...grammar, ...malformed];
}

describe("CSS URL scanner compatibility", () => {
  it("preserves overlapping comment delimiters and continues rewriting after them", () => {
    expect(rewriteCssUrls("/*/URL(a.png)", "https://apps.example/path/index.html"))
      .toBe("/**/URL(https://apps.example/path/a.png)");
    expect(rewriteCssUrls("url(/*/a.png)", "https://apps.example/path/index.html"))
      .toBe("url(https://apps.example/*/a.png)");
  });

  it("matches legacy rewriting and URL errors for fixed grammar edge cases", () => {
    for (const input of corpus) {
      for (const baseURL of ["https://apps.example/path/index.html", "file:///apps/root/", "data:text/plain,opaque", "invalid-base"]) {
        expect(outcome(rewriteCssUrls, input, baseURL), JSON.stringify({ input, baseURL }))
          .toEqual(outcome(legacyRewriteCssUrls, input, baseURL));
      }
    }
  });

  it("matches legacy output on deterministic nested and malformed CSS", () => {
    const failures: unknown[] = [];
    for (const input of randomizedCss(12_000)) {
      for (const baseURL of ["https://apps.example/path/index.html", "file:///apps/root/", "data:text/plain,opaque", "invalid-base"]) {
        const actual = outcome(rewriteCssUrls, input, baseURL);
        const expected = outcome(legacyRewriteCssUrls, input, baseURL);
        if (JSON.stringify(actual) !== JSON.stringify(expected)) failures.push({ input, baseURL, actual, expected });
      }
      if (failures.length >= 8) break;
    }
    expect(failures).toEqual([]);
  });
});

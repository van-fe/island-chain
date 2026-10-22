import { rewriteAssetUrl } from "./asset-url";

interface Span { start: number; end: number }
interface CssFunction {
  name: string;
  children: CssFunction[];
  strings: Span[];
  tokenCount: number;
  candidate?: Span;
}

function context(name: string): CssFunction {
  return { name, children: [], strings: [], tokenCount: 0 };
}

function closing(input: string, from: number, character: string): number {
  for (let index = from; index < input.length; index += 1) {
    if (input[index] === "\\") index += 1;
    else if (input[index] === character) return index;
  }
  return input.length;
}

/**
 * Track only function boundaries and candidate spans, rather than materializing
 * a general CSS value AST. Preserve text and the legacy parser's malformed
 * comment serialization, while rewriting only recognized asset spans.
 */
export function rewriteCssUrls(input: string, baseURL: string): string {
  const root = context("");
  const stack = [root];
  const replacements: Array<Span & { value: string }> = [];
  let position = 0;
  const addToken = (kind: string, span?: Span): void => {
    const parent = stack[stack.length - 1]!;
    parent.tokenCount += 1;
    parent.candidate = parent.tokenCount === 1 && (kind === "word" || kind === "string")
      ? span : undefined;
    if (kind === "string" && span) parent.strings.push(span);
  };
  const openFunction = (name: string, opening: number): void => {
    addToken("function");
    const child = context(name);
    stack[stack.length - 1]!.children.push(child);
    position = opening + 1;
    while (input.charCodeAt(position) <= 32) position += 1;
    // The original value grammar treats lowercase unquoted url() as one word,
    // including escaped parentheses and otherwise significant CSS punctuation.
    if (name === "url" && input[position] !== "'" && input[position] !== '"') {
      const end = closing(input, position, ")");
      let contentEnd = end;
      while (contentEnd > position && input.charCodeAt(contentEnd - 1) <= 32) contentEnd -= 1;
      if (contentEnd > position) child.candidate = { start: position, end: contentEnd };
      position = end < input.length ? end + 1 : end;
    } else stack.push(child);
  };

  while (position < input.length) {
    const character = input[position]!;
    const parent = stack[stack.length - 1]!;
    if (input.charCodeAt(position) <= 32) {
      position += 1;
    } else if (character === "'" || character === '"') {
      const end = closing(input, position + 1, character);
      addToken("string", { start: position + 1, end });
      position = end < input.length ? end + 1 : end;
    } else if (character === "/" && input[position + 1] === "*") {
      const end = input.indexOf("*/", position);
      // The legacy parser accepts the overlapping delimiter in `/*/` and
      // serializes its empty comment as `/**/` before continuing after it.
      if (end === position + 1) replacements.push({ start: position, end: end + 2, value: "/**/" });
      position = end < 0 ? input.length : end + 2;
    } else if (character === "(") {
      openFunction("", position);
    } else if (character === ")" && stack.length > 1) {
      stack.pop();
      position += 1;
    } else if (character === "/" || character === "," || character === ":"
      || character === "*" && parent.name === "calc") {
      addToken("divider");
      position += 1;
    } else {
      const start = position;
      do {
        if (input[position] === "\\") position += 1;
        position += 1;
        const next = input[position];
        if (position >= input.length || input.charCodeAt(position) <= 32
          || next === "'" || next === '"' || next === "," || next === ":" || next === "/"
          || next === "(" || next === ")" && stack.length > 1
          || next === "*" && parent.name === "calc") break;
      } while (position < input.length);
      const value = input.slice(start, position);
      if (input[position] === "(") openFunction(value, position);
      else addToken(/^[uU]\+[a-f0-9?-]+$/i.test(value) ? "unicode-range" : "word", { start, end: position });
    }
  }

  const pending = [...root.children].reverse();
  while (pending.length) {
    const current = pending.pop()!;
    const name = current.name.toLowerCase();
    const spans = name === "url" ? current.candidate ? [current.candidate] : []
      : name === "image-set" || name === "-webkit-image-set" ? current.strings : [];
    for (const span of spans) {
      const original = input.slice(span.start, span.end);
      const value = rewriteAssetUrl(original, baseURL);
      if (value !== original) replacements.push({ ...span, value });
    }
    // A url() token owns its entire argument; nested-looking content is opaque.
    if (name !== "url") pending.push(...[...current.children].reverse());
  }
  replacements.sort((left, right) => left.start - right.start);
  const output: string[] = [];
  let previous = 0;
  for (const replacement of replacements) {
    output.push(input.slice(previous, replacement.start), replacement.value);
    previous = replacement.end;
  }
  output.push(input.slice(previous));
  return output.join("");
}

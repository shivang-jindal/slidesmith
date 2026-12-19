// Block parsing and inline Markdown rendering for slide bodies.
// The dialect is deliberately small: headings, lists, quotes, images,
// fenced code, bold, italic, inline code and links.

import { escapeHtml, safeUrl } from "./escape.ts";

export interface HeadingBlock {
  kind: "heading";
  level: number;
  text: string;
  line: number;
}

export interface ParagraphBlock {
  kind: "paragraph";
  text: string;
  line: number;
}

export interface ListBlock {
  kind: "list";
  ordered: boolean;
  items: string[];
  line: number;
}

export interface CodeBlock {
  kind: "code";
  lang: string;
  code: string;
  line: number;
  closed: boolean;
}

export interface QuoteBlock {
  kind: "quote";
  text: string;
  line: number;
}

export interface ImageBlock {
  kind: "image";
  alt: string;
  src: string;
  line: number;
}

export type Block = HeadingBlock | ParagraphBlock | ListBlock | CodeBlock | QuoteBlock | ImageBlock;

const FENCE = /^\s*(`{3,}|~{3,})(.*)$/;
const CLOSING_FENCE = /^\s*(`{3,}|~{3,})\s*$/;
const HEADING = /^\s{0,3}(#{1,6})\s+(.*)$/;
const LIST_ITEM = /^(\s*)([-*+]|\d{1,9}[.)])\s+(.*)$/;
const QUOTE = /^\s*>\s?(.*)$/;
const IMAGE = /^\s*!\[([^\]]*)\]\(((?:[^()]|\([^)]*\))+)\)\s*$/;

function startsBlock(line: string): boolean {
  return FENCE.test(line) || HEADING.test(line) || LIST_ITEM.test(line) || QUOTE.test(line) || IMAGE.test(line);
}

// Strip an optional title suffix and angle brackets from an image target.
export function imageSrc(raw: string): string {
  let src = raw.trim();
  const titled = /^(.*?)\s+["']([^"']*)["']$/.exec(src);
  if (titled && titled[1]) src = titled[1];
  if (src.startsWith("<") && src.endsWith(">")) src = src.slice(1, -1).trim();
  return src;
}

export function parseBlocks(lines: string[], startLine: number): Block[] {
  const blocks: Block[] = [];
  let i = 0;

  while (i < lines.length) {
    const raw = lines[i] ?? "";
    const line = startLine + i;
    if (raw.trim() === "") {
      i++;
      continue;
    }

    const fence = FENCE.exec(raw);
    if (fence) {
      const marker = fence[1] ?? "```";
      const lang = (fence[2] ?? "").trim().split(/\s+/)[0] ?? "";
      const code: string[] = [];
      let closed = false;
      let j = i + 1;
      for (; j < lines.length; j++) {
        const candidate = lines[j] ?? "";
        const close = CLOSING_FENCE.exec(candidate);
        const closeMarker = close?.[1] ?? "";
        if (closeMarker !== "" && closeMarker[0] === marker[0] && closeMarker.length >= marker.length) {
          closed = true;
          break;
        }
        code.push(candidate);
      }
      blocks.push({ kind: "code", lang, code: code.join("\n"), line, closed });
      i = closed ? j + 1 : lines.length;
      continue;
    }

    const heading = HEADING.exec(raw);
    if (heading) {
      const text = (heading[2] ?? "").replace(/\s+#+\s*$/, "").trim();
      blocks.push({ kind: "heading", level: (heading[1] ?? "#").length, text, line });
      i++;
      continue;
    }

    const image = IMAGE.exec(raw);
    if (image) {
      blocks.push({ kind: "image", alt: image[1] ?? "", src: imageSrc(image[2] ?? ""), line });
      i++;
      continue;
    }

    if (QUOTE.test(raw)) {
      const parts: string[] = [];
      while (i < lines.length) {
        const quote = QUOTE.exec(lines[i] ?? "");
        if (!quote) break;
        parts.push(quote[1] ?? "");
        i++;
      }
      blocks.push({ kind: "quote", text: parts.join(" ").trim(), line });
      continue;
    }

    const item = LIST_ITEM.exec(raw);
    if (item) {
      const ordered = /\d/.test(item[2] ?? "");
      const items: string[] = [];
      while (i < lines.length) {
        const next = lines[i] ?? "";
        const nextItem = LIST_ITEM.exec(next);
        if (nextItem) {
          if (items.length > 0 && /\d/.test(nextItem[2] ?? "") !== ordered) break;
          items.push((nextItem[3] ?? "").trim());
          i++;
          continue;
        }
        // Indented continuation of the previous item.
        if (items.length > 0 && next.trim() !== "" && /^\s+\S/.test(next) && !startsBlock(next.trim())) {
          items[items.length - 1] = `${items[items.length - 1] ?? ""} ${next.trim()}`;
          i++;
          continue;
        }
        break;
      }
      blocks.push({ kind: "list", ordered, items, line });
      continue;
    }

    const paragraph: string[] = [raw.trim()];
    i++;
    while (i < lines.length) {
      const next = lines[i] ?? "";
      if (next.trim() === "" || startsBlock(next)) break;
      paragraph.push(next.trim());
      i++;
    }
    blocks.push({ kind: "paragraph", text: paragraph.join(" "), line });
  }

  return blocks;
}

function findClosingDelimiter(text: string, delim: string, from: number): number {
  if (delim.length === 2) {
    return text.indexOf(delim, from);
  }
  for (let j = from; j < text.length; j++) {
    if (text[j] !== delim) continue;
    if (text[j - 1] === delim || text[j + 1] === delim) continue;
    return j;
  }
  return -1;
}

// Renders inline Markdown to HTML. Everything that is not markup is
// escaped, so deck text can never inject HTML.
export function renderInline(text: string): string {
  let out = "";
  let i = 0;
  while (i < text.length) {
    const ch = text[i] ?? "";
    if (ch === "`") {
      const end = text.indexOf("`", i + 1);
      if (end > i + 1) {
        out += `<code>${escapeHtml(text.slice(i + 1, end))}</code>`;
        i = end + 1;
        continue;
      }
    } else if (ch === "[" || (ch === "!" && text[i + 1] === "[")) {
      const start = ch === "!" ? i + 1 : i;
      const match = /^\[([^\]]*)\]\(((?:[^()]|\([^)]*\))+)\)/.exec(text.slice(start));
      if (match) {
        const label = renderInline(match[1] ?? "");
        const url = safeUrl(match[2] ?? "");
        if (ch === "!") {
          // Inline images are not rendered as <img>; keep the alt text.
          out += label;
        } else {
          out += url ? `<a href="${escapeHtml(url)}" rel="noopener noreferrer">${label}</a>` : label;
        }
        i = start + match[0].length;
        continue;
      }
    } else if (ch === "*" || ch === "_") {
      const before = i === 0 ? " " : (text[i - 1] ?? "");
      // Underscores inside words (snake_case) are not emphasis.
      if (ch === "_" && /[A-Za-z0-9]/.test(before)) {
        out += escapeHtml(ch);
        i++;
        continue;
      }
      const double = text[i + 1] === ch;
      const delim = double ? ch + ch : ch;
      const end = findClosingDelimiter(text, delim, i + delim.length);
      if (end !== -1) {
        const inner = renderInline(text.slice(i + delim.length, end));
        out += double ? `<strong>${inner}</strong>` : `<em>${inner}</em>`;
        i = end + delim.length;
        continue;
      }
    }
    out += escapeHtml(ch);
    i++;
  }
  return out;
}

// Visible text of a piece of inline Markdown, for titles and size estimates.
export function plainText(markdown: string): string {
  return markdown
    .replace(/`([^`]*)`/g, "$1")
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\*\*(.+?)\*\*/g, "$1")
    .replace(/__(.+?)__/g, "$1")
    .replace(/\*(.+?)\*/g, "$1")
    .replace(/_(.+?)_/g, "$1");
}

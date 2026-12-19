// Deck validation for `slidesmith check`: empty slides, estimated text
// overflow, missing local images and unclosed code fences, each with the
// source line it belongs to.

import { dirname, resolve } from "node:path";
import { parseDeck, type Layout, type Slide } from "./deck.ts";
import { plainText, type Block } from "./markdown.ts";

export type Severity = "error" | "warning";

export interface Finding {
  line: number;
  severity: Severity;
  message: string;
}

export interface CheckOptions {
  filePath: string;
  pathExists: (path: string) => boolean;
}

export interface CheckReport {
  slides: number;
  findings: Finding[];
}

// Rough character budgets per layout, tuned for the default 16:9 CSS with
// the font sizes in render.ts. They are estimates, not pixel measurements.
export const CHAR_BUDGET: Record<Layout, number> = {
  title: 240,
  bullets: 520,
  "two-column": 760,
  quote: 360,
  code: 900,
  image: 200,
  default: 480,
};

function blockChars(block: Block): number {
  switch (block.kind) {
    case "heading":
    case "paragraph":
    case "quote":
      return plainText(block.text).length;
    case "list":
      return block.items.reduce((sum, item) => sum + plainText(item).length + 2, 0);
    case "code":
      return block.code.length;
    case "image":
      return block.alt.length;
  }
}

function slideChars(slide: Slide, blocks: Block[]): number {
  const heading = slide.heading ? plainText(slide.heading.text).length : 0;
  return heading + blocks.reduce((sum, block) => sum + blockChars(block), 0);
}

function checkImage(
  src: string,
  line: number,
  root: string,
  pathExists: (path: string) => boolean,
  findings: Finding[],
): void {
  if (/^(https?:|data:)/i.test(src)) return;
  const candidates = [src];
  try {
    const decoded = decodeURIComponent(src);
    if (decoded !== src) candidates.push(decoded);
  } catch {
    // Malformed escape - keep the raw path.
  }
  if (candidates.some((candidate) => pathExists(resolve(root, candidate)))) return;
  findings.push({ line, severity: "error", message: `image not found: ${src}` });
}

function checkSlide(
  slide: Slide,
  root: string,
  pathExists: (path: string) => boolean,
  findings: Finding[],
): void {
  const blocks: Block[] = slide.columns
    ? [...slide.columns[0], ...slide.columns[1]]
    : slide.blocks;

  if (slide.heading === null && blocks.length === 0) {
    const message =
      slide.notes !== ""
        ? `slide ${slide.index} is empty except for speaker notes`
        : `slide ${slide.index} is empty`;
    findings.push({ line: slide.line, severity: "error", message });
  }

  const chars = slideChars(slide, blocks);
  const budget = CHAR_BUDGET[slide.layout];
  if (chars > budget) {
    findings.push({
      line: slide.line,
      severity: "warning",
      message: `slide ${slide.index} may overflow (${slide.layout} layout: about ${chars} characters, budget ${budget})`,
    });
  }

  for (const block of blocks) {
    if (block.kind === "code" && !block.closed) {
      findings.push({ line: block.line, severity: "error", message: "unclosed code fence" });
    }
    if (block.kind === "image") {
      checkImage(block.src, block.line, root, pathExists, findings);
    }
  }
}

export function checkDeck(source: string, options: CheckOptions): CheckReport {
  const slides = parseDeck(source);
  if (slides.length === 0) {
    return { slides: 0, findings: [{ line: 1, severity: "error", message: "deck has no slides" }] };
  }
  const root = dirname(options.filePath);
  const findings: Finding[] = [];
  for (const slide of slides) {
    checkSlide(slide, root, options.pathExists, findings);
  }
  findings.sort((a, b) => a.line - b.line || a.message.localeCompare(b.message));
  return { slides: slides.length, findings };
}

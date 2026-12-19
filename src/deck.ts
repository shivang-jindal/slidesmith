// Splits a deck into slides: separators, speaker notes, column splits,
// and layout inference.

import { parseBlocks, type Block, type HeadingBlock } from "./markdown.ts";

export type Layout = "title" | "bullets" | "two-column" | "quote" | "code" | "image" | "default";

export interface Slide {
  // 1-based slide number.
  index: number;
  // 1-based line in the source where the slide starts.
  line: number;
  heading: HeadingBlock | null;
  blocks: Block[];
  columns: [Block[], Block[]] | null;
  layout: Layout;
  notes: string;
  notesLine: number | null;
}

interface Chunk {
  line: number;
  lines: string[];
}

interface FenceState {
  ch: string;
  len: number;
}

function fenceOpen(line: string): FenceState | null {
  const match = /^\s*(`{3,}|~{3,})/.exec(line);
  if (!match) return null;
  const marker = match[1] ?? "";
  return { ch: marker[0] ?? "`", len: marker.length };
}

function fenceCloses(line: string, fence: FenceState): boolean {
  const match = /^\s*(`{3,}|~{3,})\s*$/.exec(line);
  if (!match) return false;
  const marker = match[1] ?? "";
  return (marker[0] ?? "") === fence.ch && marker.length >= fence.len;
}

// Calls back for every line with whether the line is inside a fenced code
// block (the opening fence itself is not, the closing one is).
function walkLines(lines: string[], onLine: (line: string, index: number, inFence: boolean) => void): void {
  let fence: FenceState | null = null;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i] ?? "";
    onLine(line, i, fence !== null);
    if (fence) {
      if (fenceCloses(line, fence)) fence = null;
    } else {
      fence = fenceOpen(line);
    }
  }
}

function splitSlides(lines: string[]): Chunk[] {
  const chunks: Chunk[] = [];
  let current: Chunk = { line: 1, lines: [] };
  walkLines(lines, (line, index, inFence) => {
    if (!inFence && /^\s*---+\s*$/.test(line)) {
      chunks.push(current);
      current = { line: index + 2, lines: [] };
      return;
    }
    current.lines.push(line);
  });
  chunks.push(current);
  return chunks;
}

function findColumnSplit(lines: string[]): number {
  let found = -1;
  walkLines(lines, (line, index, inFence) => {
    if (found === -1 && !inFence && /^\s*:::\s*$/.test(line)) found = index;
  });
  return found;
}

function takeHeading(blocks: Block[]): HeadingBlock | null {
  const index = blocks.findIndex((block) => block.kind === "heading");
  if (index === -1) return null;
  const [heading] = blocks.splice(index, 1);
  return heading?.kind === "heading" ? heading : null;
}

export function inferLayout(heading: HeadingBlock | null, blocks: Block[], columns: [Block[], Block[]] | null): Layout {
  if (columns) return "two-column";
  if (blocks.some((block) => block.kind === "code")) return "code";
  if (blocks.some((block) => block.kind === "image")) return "image";
  if (blocks[0]?.kind === "quote") return "quote";
  if (heading?.level === 1 && !blocks.some((block) => block.kind === "list")) return "title";
  if (blocks.some((block) => block.kind === "list")) return "bullets";
  return "default";
}

function parseSlide(lines: string[], startLine: number, index: number): Slide {
  let notesLine: number | null = null;
  const bodyLines: string[] = [];
  const notesLines: string[] = [];
  let inNotes = false;

  walkLines(lines, (line, i, inFence) => {
    if (inNotes) {
      notesLines.push(line);
      return;
    }
    if (!inFence && /^\s*\?\?\?\s*$/.test(line)) {
      inNotes = true;
      notesLine = startLine + i;
      return;
    }
    bodyLines.push(line);
  });

  let heading: HeadingBlock | null;
  let blocks: Block[] = [];
  let columns: [Block[], Block[]] | null = null;

  const split = findColumnSplit(bodyLines);
  if (split === -1) {
    blocks = parseBlocks(bodyLines, startLine);
    heading = takeHeading(blocks);
  } else {
    const left = parseBlocks(bodyLines.slice(0, split), startLine);
    const right = parseBlocks(bodyLines.slice(split + 1), startLine + split + 1);
    heading = takeHeading(left);
    columns = [left, right];
  }

  return {
    index,
    line: startLine,
    heading,
    blocks,
    columns,
    layout: inferLayout(heading, blocks, columns),
    notes: notesLines.join("\n").trim(),
    notesLine,
  };
}

export function parseDeck(source: string): Slide[] {
  if (source.trim() === "") return [];
  const lines = source.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n").split("\n");
  return splitSlides(lines).map((chunk, i) => parseSlide(chunk.lines, chunk.line, i + 1));
}

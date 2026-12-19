import { test } from "node:test";
import assert from "node:assert/strict";
import { parseDeck } from "../src/deck.ts";

test("parseDeck splits slides on --- lines", () => {
  const slides = parseDeck("# One\n\n---\n\n## Two\n\n---\n\n## Three");
  assert.equal(slides.length, 3);
  assert.deepEqual(slides.map((slide) => slide.index), [1, 2, 3]);
});

test("parseDeck ignores --- inside fenced code", () => {
  const slides = parseDeck("## Code\n```\na\n---\nb\n```");
  assert.equal(slides.length, 1);
  const code = slides[0]?.blocks[0];
  assert.ok(code && code.kind === "code");
  assert.equal(code.code, "a\n---\nb");
});

test("parseDeck accepts spaced and extended separators", () => {
  assert.equal(parseDeck("a\n  ---  \nb\n-----\nc").length, 3);
});

test("parseDeck attaches speaker notes after ???", () => {
  const slides = parseDeck("## Talk\nBody\n???\nSay hi.\nSecond line.");
  assert.equal(slides.length, 1);
  assert.equal(slides[0]?.notes, "Say hi.\nSecond line.");
  assert.equal(slides[0]?.notesLine, 3);
  assert.equal(slides[0]?.blocks.length, 1);
});

test("parseDeck keeps ??? inside code fences as code", () => {
  const slides = parseDeck("```\n???\n```");
  assert.equal(slides.length, 1);
  assert.equal(slides[0]?.notes, "");
});

test("parseDeck handles CRLF and a BOM", () => {
  const slides = parseDeck("\uFEFF# Title\r\n\r\n---\r\n\r\n## Next\r\n- item\r\n");
  assert.equal(slides.length, 2);
  assert.equal(slides[0]?.heading?.text, "Title");
  const list = slides[1]?.blocks[0];
  assert.ok(list && list.kind === "list");
  assert.deepEqual(list.items, ["item"]);
});

test("parseDeck extracts the first heading and keeps later ones as blocks", () => {
  const slides = parseDeck("## Top\nText\n### Sub\nMore");
  assert.equal(slides[0]?.heading?.level, 2);
  assert.equal(slides[0]?.heading?.text, "Top");
  assert.equal(slides[0]?.blocks.filter((block) => block.kind === "heading").length, 1);
});

test("parseDeck splits ::: into two columns", () => {
  const slides = parseDeck("## Compare\nleft\n:::\nright");
  const slide = slides[0];
  assert.ok(slide?.columns);
  assert.equal(slide.columns[0][0]?.kind, "paragraph");
  assert.equal(slide.columns[1][0]?.kind, "paragraph");
});

test("parseDeck ignores ::: inside code fences", () => {
  const slides = parseDeck("```\na\n:::\nb\n```");
  assert.equal(slides[0]?.columns, null);
});

test("parseDeck runs an unclosed fence to the end of the deck", () => {
  const slides = parseDeck("```\ncode\n---\nstill code");
  assert.equal(slides.length, 1);
  const code = slides[0]?.blocks[0];
  assert.ok(code && code.kind === "code");
  assert.equal(code.closed, false);
  assert.equal(code.code, "code\n---\nstill code");
});

test("parseDeck returns no slides for empty input", () => {
  assert.deepEqual(parseDeck(""), []);
  assert.deepEqual(parseDeck("  \n\t\n"), []);
});

test("parseDeck keeps a trailing empty slide", () => {
  const slides = parseDeck("# One\n---\n");
  assert.equal(slides.length, 2);
  assert.equal(slides[1]?.heading, null);
  assert.equal(slides[1]?.blocks.length, 0);
});

test("parseDeck reports the source line each slide starts on", () => {
  const slides = parseDeck("# One\n---\n## Two\n---\n## Three");
  assert.deepEqual(slides.map((slide) => slide.line), [1, 3, 5]);
});

test("parseDeck supports tilde fences", () => {
  const slides = parseDeck("~~~\n---\n~~~");
  assert.equal(slides.length, 1);
  const code = slides[0]?.blocks[0];
  assert.ok(code && code.kind === "code");
  assert.equal(code.closed, true);
});

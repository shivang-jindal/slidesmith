import { test } from "node:test";
import assert from "node:assert/strict";
import { parseDeck } from "../src/deck.ts";

const layoutOf = (source: string): string | undefined => parseDeck(source)[0]?.layout;

test("h1 alone is a title slide", () => {
  assert.equal(layoutOf("# Welcome"), "title");
});

test("h1 with a subtitle paragraph stays a title slide", () => {
  assert.equal(layoutOf("# Welcome\nA subtitle"), "title");
});

test("a bullet list is the bullets layout", () => {
  assert.equal(layoutOf("## Agenda\n- one\n- two"), "bullets");
});

test("a code block is the code layout", () => {
  assert.equal(layoutOf("## Snippet\n```js\nlet x = 1;\n```"), "code");
});

test("code wins over bullets when both are present", () => {
  assert.equal(layoutOf("## Both\n- item\n```\ncode\n```"), "code");
});

test("a leading quote is the quote layout", () => {
  assert.equal(layoutOf("> Stay hungry."), "quote");
});

test("an image is the image layout", () => {
  assert.equal(layoutOf("## Shot\n![diagram](d.svg)"), "image");
});

test("::: makes the two-column layout", () => {
  assert.equal(layoutOf("## Compare\nleft\n:::\nright"), "two-column");
});

test("plain paragraphs under h2 fall back to default", () => {
  assert.equal(layoutOf("## Notes\nJust a paragraph."), "default");
});

test("an h1 with bullets is a bullets slide, not a title", () => {
  assert.equal(layoutOf("# Agenda\n- one"), "bullets");
});

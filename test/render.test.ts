import { test } from "node:test";
import assert from "node:assert/strict";
import { parseDeck } from "../src/deck.ts";
import { NAV_SCRIPT, renderDeck, type RenderOptions } from "../src/render.ts";
import { THEMES } from "../src/themes.ts";

const render = (source: string, options: Partial<RenderOptions> = {}): string =>
  renderDeck(parseDeck(source), { theme: THEMES.dark, ...options });

test("renderDeck emits a complete self-contained document", () => {
  const html = render("# Hello\nWorld");
  assert.ok(html.startsWith("<!doctype html>"));
  assert.match(html, /<html lang="en">/);
  assert.match(html, /<meta charset="utf-8">/);
  assert.match(html, /<title>Hello<\/title>/);
  assert.match(html, /<style>/);
  assert.match(html, /<script>/);
});

test("renderDeck renders one section per slide with the first active", () => {
  const html = render("# One\n---\n## Two\n---\n## Three");
  assert.equal((html.match(/<section class="slide/g) ?? []).length, 3);
  assert.match(html, /<section class="slide layout-title active" id="slide-1"/);
  assert.match(html, /id="slide-2"/);
  assert.match(html, /1 \/ 3/);
});

test("renderDeck escapes script tags in every text position", () => {
  const source = [
    "# <script>alert(1)</script>",
    "Body <script>alert(2)</script>",
    "- <script>alert(3)</script>",
    "```",
    "<script>alert(4)</script>",
    "```",
    "![<script>alert(5)</script>](x.png)",
    "???",
    "<script>alert(6)</script>",
  ].join("\n");
  const html = render(source, { title: "<script>alert(0)</script>" });
  assert.ok(!html.includes("<script>alert"), "no raw script tag survives");
  for (const n of [0, 1, 2, 3, 4, 5, 6]) {
    assert.ok(html.includes(`&lt;script&gt;alert(${n})&lt;/script&gt;`), `alert(${n}) is escaped`);
  }
});

test("renderDeck hides notes inside the slide and exposes them to the notes panel", () => {
  const html = render("## Talk\nBody\n???\nRemember this.");
  assert.match(html, /<div class="notes" hidden><p>Remember this.<\/p><\/div>/);
  assert.match(html, /class="notes-panel" hidden/);
});

test("renderDeck applies the requested theme palette", () => {
  const dark = render("# Hi", { theme: THEMES.dark });
  const light = render("# Hi", { theme: THEMES.light });
  const paper = render("# Hi", { theme: THEMES.paper });
  assert.match(dark, /--bg: #0f1115;/);
  assert.match(light, /--bg: #ffffff;/);
  assert.match(paper, /--bg: #f7f2e8;/);
  assert.match(paper, /--font-heading: Georgia/);
});

test("renderDeck uses the accent override instead of the theme accent", () => {
  const html = render("# Hi", { accent: "#ff0055" });
  assert.match(html, /--accent: #ff0055;/);
  assert.ok(!html.includes(`--accent: ${THEMES.dark.accent};`));
});

test("the navigation script wires every documented key", () => {
  for (const snippet of [
    '"ArrowRight"',
    '"ArrowLeft"',
    '"Home"',
    '"End"',
    '"PageDown"',
    '"PageUp"',
    '"f"',
    '"n"',
    "requestFullscreen",
    "hashchange",
    "history.replaceState",
  ]) {
    assert.ok(NAV_SCRIPT.includes(snippet), `script contains ${snippet}`);
  }
});

test("the navigation script advances on click and swipe", () => {
  for (const snippet of [
    'addEventListener("click"',
    'closest("a, button, .notes-panel")',
    'addEventListener("touchstart"',
    'addEventListener("touchend"',
    "next()",
    "prev()",
  ]) {
    assert.ok(NAV_SCRIPT.includes(snippet), `script contains ${snippet}`);
  }
});

test("the deck ships a progress bar, slide counter and deep links", () => {
  const html = render("# One\n---\n# Two");
  assert.match(html, /class="progress"/);
  assert.match(html, /class="progress-fill"/);
  assert.match(html, /class="counter"/);
  assert.ok(html.includes("/^#(\\d+)$/"));
});

test("the print stylesheet shows every slide on its own page", () => {
  const html = render("# One\n---\n# Two");
  assert.match(html, /@media print/);
  assert.match(html, /page-break-after: always/);
  assert.match(html, /@page \{ size: landscape; margin: 0; \}/);
  assert.match(html, /display: flex !important/);
});

test("the output makes no external requests", () => {
  const html = render("# Offline\nNo network here.\n```\nconst x = 1;\n```");
  assert.ok(!html.includes("<link"));
  assert.ok(!html.includes("<script src"));
  assert.ok(!html.includes("@import"));
  assert.ok(!html.includes("url(http"));
  assert.ok(!html.includes("fonts.googleapis"));
});

test("renderDeck renders an empty deck without crashing", () => {
  const html = renderDeck([], { theme: THEMES.light });
  assert.match(html, /<title>Slide deck<\/title>/);
  assert.match(html, /0 \/ 0/);
  assert.ok(!html.includes("<section"));
});

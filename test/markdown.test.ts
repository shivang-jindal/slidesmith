import { test } from "node:test";
import assert from "node:assert/strict";
import { parseBlocks, plainText, renderInline } from "../src/markdown.ts";

test("renderInline handles bold, italic, code and links", () => {
  assert.equal(
    renderInline("a **b** *c* `d` [e](https://f.example)"),
    'a <strong>b</strong> <em>c</em> <code>d</code> <a href="https://f.example" rel="noopener noreferrer">e</a>',
  );
});

test("renderInline does not reprocess markup inside code spans", () => {
  assert.equal(renderInline("`**not bold** <x>`"), "<code>**not bold** &lt;x&gt;</code>");
});

test("renderInline escapes raw HTML", () => {
  assert.equal(
    renderInline('<script>alert("x")</script>'),
    "&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;",
  );
});

test("renderInline drops the href of unsafe links but keeps the label", () => {
  assert.equal(renderInline("[click](javascript:alert(1))"), "click");
});

test("renderInline keeps snake_case intact", () => {
  assert.equal(renderInline("snake_case_name"), "snake_case_name");
});

test("renderInline renders an unmatched marker literally", () => {
  assert.equal(renderInline("*not closed"), "*not closed");
});

test("plainText strips inline markup", () => {
  assert.equal(plainText("**Bold** and `code` and [link](https://x.example)"), "Bold and code and link");
});

test("parseBlocks reads headings, lists, quotes, images and code", () => {
  const blocks = parseBlocks(
    ["## Title", "- one", "- two", "> quote", "![alt](pic.png)", "```js", "let x = 1;", "```"],
    1,
  );
  assert.deepEqual(blocks.map((block) => block.kind), ["heading", "list", "quote", "image", "code"]);
  const list = blocks[1];
  assert.ok(list && list.kind === "list");
  assert.deepEqual(list.items, ["one", "two"]);
  const code = blocks[4];
  assert.ok(code && code.kind === "code");
  assert.equal(code.lang, "js");
  assert.equal(code.code, "let x = 1;");
  assert.equal(code.closed, true);
});

test("parseBlocks reads ordered lists and continuation lines", () => {
  const blocks = parseBlocks(["1. first", "2. second", "   wrapped tail"], 1);
  const list = blocks[0];
  assert.ok(list && list.kind === "list");
  assert.equal(list.ordered, true);
  assert.deepEqual(list.items, ["first", "second wrapped tail"]);
});

test("parseBlocks keeps code verbatim and marks an unclosed fence", () => {
  const blocks = parseBlocks(["```", "  indented", "<b>raw</b>"], 10);
  const code = blocks[0];
  assert.ok(code && code.kind === "code");
  assert.equal(code.code, "  indented\n<b>raw</b>");
  assert.equal(code.closed, false);
  assert.equal(code.line, 10);
});

test("parseBlocks records 1-based line numbers", () => {
  const blocks = parseBlocks(["first", "", "second"], 5);
  assert.equal(blocks[0]?.line, 5);
  assert.equal(blocks[1]?.line, 7);
});

test("parseBlocks joins wrapped paragraph lines", () => {
  const blocks = parseBlocks(["one line", "continues"], 1);
  assert.ok(blocks[0] && blocks[0].kind === "paragraph");
  assert.equal(blocks[0].text, "one line continues");
});

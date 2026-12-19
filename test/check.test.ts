import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { CHAR_BUDGET, checkDeck } from "../src/check.ts";

const fixture = (name: string): string => fileURLToPath(new URL(`fixtures/${name}`, import.meta.url));
const existsInFixtureDir = (path: string): boolean => /diagram\.svg$/.test(path);

test("checkDeck reports nothing for a clean deck", () => {
  const path = fixture("good-deck.md");
  const report = checkDeck(readFileSync(path, "utf8"), { filePath: path, pathExists: existsInFixtureDir });
  assert.deepEqual(report.findings, []);
  assert.equal(report.slides, 7);
});

test("checkDeck flags an empty slide with its line", () => {
  const report = checkDeck("# One\n\n---\n\n---\n\n## Two", {
    filePath: "deck.md",
    pathExists: () => true,
  });
  assert.equal(report.findings.length, 1);
  assert.equal(report.findings[0]?.line, 4);
  assert.equal(report.findings[0]?.severity, "error");
  assert.match(report.findings[0]?.message ?? "", /slide 2 is empty/);
});

test("checkDeck tells notes-only slides apart from truly empty ones", () => {
  const report = checkDeck("???\nnote", { filePath: "deck.md", pathExists: () => true });
  assert.equal(report.findings.length, 1);
  assert.match(report.findings[0]?.message ?? "", /empty except for speaker notes/);
});

test("checkDeck warns when a slide is over the layout char budget", () => {
  const bullet = `- ${"x".repeat(CHAR_BUDGET.bullets)}`;
  const report = checkDeck(`## Big\n${bullet}`, { filePath: "deck.md", pathExists: () => true });
  const warning = report.findings.find((finding) => finding.severity === "warning");
  assert.ok(warning);
  assert.equal(warning.line, 1);
  assert.match(warning.message, /may overflow \(bullets layout/);
  assert.match(warning.message, new RegExp(`budget ${CHAR_BUDGET.bullets}`));
});

test("checkDeck stays quiet for a slide within budget", () => {
  const report = checkDeck("## Small\n- one\n- two", { filePath: "deck.md", pathExists: () => true });
  assert.deepEqual(report.findings, []);
});

test("checkDeck flags a missing image with its line", () => {
  const report = checkDeck("## Shot\n\n![diagram](assets/missing.png)", {
    filePath: "deck.md",
    pathExists: existsInFixtureDir,
  });
  assert.equal(report.findings.length, 1);
  assert.equal(report.findings[0]?.line, 3);
  assert.match(report.findings[0]?.message ?? "", /image not found: assets\/missing\.png/);
});

test("checkDeck accepts images that exist and skips remote ones", () => {
  const report = checkDeck("![ok](assets/diagram.svg)\n![remote](https://example.com/x.png)", {
    filePath: fixture("good-deck.md"),
    pathExists: existsInFixtureDir,
  });
  assert.deepEqual(report.findings, []);
});

test("checkDeck flags an unclosed code fence at its opening line", () => {
  const report = checkDeck("## Code\n```js\nlet x = 1;", { filePath: "deck.md", pathExists: () => true });
  assert.equal(report.findings.length, 1);
  assert.equal(report.findings[0]?.line, 2);
  assert.match(report.findings[0]?.message ?? "", /unclosed code fence/);
});

test("checkDeck reports an empty deck", () => {
  const report = checkDeck("   \n", { filePath: "deck.md", pathExists: () => true });
  assert.equal(report.slides, 0);
  assert.equal(report.findings[0]?.message, "deck has no slides");
});

test("checkDeck finds every problem in the bad fixture, sorted by line", () => {
  const path = fixture("bad-deck.md");
  const report = checkDeck(readFileSync(path, "utf8"), { filePath: path, pathExists: existsInFixtureDir });
  assert.deepEqual(report.findings.map((finding) => finding.line), [4, 9, 12, 27]);
  const messages = report.findings.map((finding) => finding.message).join("\n");
  assert.match(messages, /slide 2 is empty/);
  assert.match(messages, /image not found: assets\/missing\.png/);
  assert.match(messages, /slide 4 may overflow/);
  assert.match(messages, /unclosed code fence/);
});

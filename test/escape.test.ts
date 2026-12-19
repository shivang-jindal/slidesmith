import { test } from "node:test";
import assert from "node:assert/strict";
import { escapeAttr, escapeHtml, safeUrl } from "../src/escape.ts";

test("escapeHtml escapes the five HTML characters", () => {
  assert.equal(
    escapeHtml(`<a href="x">Tom & Jerry's</a>`),
    "&lt;a href=&quot;x&quot;&gt;Tom &amp; Jerry&#39;s&lt;/a&gt;",
  );
});

test("escapeHtml leaves ordinary text alone", () => {
  assert.equal(escapeHtml("Hello world - 100%"), "Hello world - 100%");
});

test("escapeAttr escapes quotes for attribute values", () => {
  assert.equal(escapeAttr(`"quoted"`), "&quot;quoted&quot;");
});

test("safeUrl allows http, https, mailto and relative paths", () => {
  assert.equal(safeUrl("https://example.com/a?b=1"), "https://example.com/a?b=1");
  assert.equal(safeUrl("http://example.com"), "http://example.com");
  assert.equal(safeUrl("mailto:hi@example.com"), "mailto:hi@example.com");
  assert.equal(safeUrl("images/diagram.svg"), "images/diagram.svg");
  assert.equal(safeUrl("#slide-2"), "#slide-2");
});

test("safeUrl rejects dangerous schemes and protocol-relative URLs", () => {
  assert.equal(safeUrl("javascript:alert(1)"), null);
  assert.equal(safeUrl("JavaScript:alert(1)"), null);
  assert.equal(safeUrl("data:text/html,<script>"), null);
  assert.equal(safeUrl("vbscript:msgbox"), null);
  assert.equal(safeUrl("//evil.example"), null);
});

test("safeUrl strips control characters before checking the scheme", () => {
  assert.equal(safeUrl("java\nscript:alert(1)"), null);
  assert.equal(safeUrl("  https://example.com  "), "https://example.com");
});

test("safeUrl returns null for blank input", () => {
  assert.equal(safeUrl(""), null);
  assert.equal(safeUrl("   "), null);
});

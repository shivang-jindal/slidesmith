import { test } from "node:test";
import assert from "node:assert/strict";
import { isThemeName, normalizeAccent, resolveTheme, THEMES, THEME_NAMES } from "../src/themes.ts";

test("isThemeName accepts the built-in names only", () => {
  for (const name of THEME_NAMES) assert.equal(isThemeName(name), true);
  assert.equal(isThemeName("neon"), false);
  assert.equal(isThemeName(""), false);
});

test("resolveTheme returns the theme or null", () => {
  assert.equal(resolveTheme("paper"), THEMES.paper);
  assert.equal(resolveTheme("neon"), null);
});

test("every theme defines a full palette and font stacks", () => {
  for (const name of THEME_NAMES) {
    const theme = THEMES[name];
    for (const value of Object.values(theme.colors)) assert.match(value, /^#[0-9a-f]{6}$/);
    assert.match(theme.accent, /^#[0-9a-f]{6}$/);
    assert.ok(theme.fontSans.length > 0);
    assert.ok(theme.fontHeading.length > 0);
    assert.ok(theme.fontMono.length > 0);
  }
});

test("normalizeAccent expands shorthand and lowercases", () => {
  assert.equal(normalizeAccent("#ABC"), "#aabbcc");
  assert.equal(normalizeAccent("#A1B2C3"), "#a1b2c3");
  assert.equal(normalizeAccent("  #ff0055 "), "#ff0055");
});

test("normalizeAccent rejects everything else", () => {
  for (const bad of ["", "ff0055", "#12", "#12345", "#gggggg", "red", "rgb(1,2,3)"]) {
    assert.equal(normalizeAccent(bad), null, `"${bad}" is rejected`);
  }
});

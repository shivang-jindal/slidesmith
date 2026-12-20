// Renders parsed slides into one self-contained HTML document:
// inline CSS, inline JS, system fonts only, no network requests.

import type { Layout, Slide } from "./deck.ts";
import { plainText, renderInline, type Block, type HeadingBlock } from "./markdown.ts";
import { escapeAttr, escapeHtml, safeUrl } from "./escape.ts";
import type { Theme } from "./themes.ts";

export interface RenderOptions {
  theme: Theme;
  accent?: string | null;
  title?: string;
  /** Extra CSS appended after the built-in theme (a custom theme file). */
  extraCss?: string;
  /** Label for the extra CSS block, shown as a comment. */
  extraCssName?: string;
}

export const NAV_SCRIPT = `(function () {
  var slides = Array.prototype.slice.call(document.querySelectorAll(".slide"));
  var total = slides.length;
  if (total === 0) return;

  var current = 1;
  var notesVisible = false;
  var progressFill = document.querySelector(".progress-fill");
  var counter = document.querySelector(".counter");
  var notesPanel = document.querySelector(".notes-panel");
  var notesContent = document.querySelector(".notes-content");
  var notesClose = document.querySelector(".notes-close");

  function clamp(n) {
    return Math.min(total, Math.max(1, n));
  }

  function show(n) {
    current = clamp(n);
    slides.forEach(function (slide, i) {
      var active = i === current - 1;
      slide.classList.toggle("active", active);
      slide.setAttribute("aria-hidden", active ? "false" : "true");
    });
    if (progressFill) progressFill.style.width = ((current / total) * 100) + "%";
    if (counter) counter.textContent = current + " / " + total;
    if (notesContent) {
      var notes = slides[current - 1].querySelector(".notes");
      notesContent.innerHTML = notes && notes.innerHTML.trim() !== ""
        ? notes.innerHTML
        : '<p class="notes-empty">No speaker notes for this slide.</p>';
    }
    try {
      history.replaceState(null, "", "#" + current);
    } catch (err) {
      // Some browsers refuse history updates on file:// pages.
    }
  }

  function next() { show(current + 1); }
  function prev() { show(current - 1); }

  function toggleFullscreen() {
    var root = document.documentElement;
    if (!document.fullscreenElement) {
      if (root.requestFullscreen) root.requestFullscreen().catch(function () {});
    } else if (document.exitFullscreen) {
      document.exitFullscreen();
    }
  }

  function toggleNotes(force) {
    notesVisible = typeof force === "boolean" ? force : !notesVisible;
    if (notesPanel) notesPanel.hidden = !notesVisible;
  }

  function slideFromHash() {
    var match = /^#(\\d+)$/.exec(window.location.hash);
    return match ? parseInt(match[1], 10) : 1;
  }

  document.addEventListener("keydown", function (event) {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    var key = event.key;
    if (key === "ArrowRight" || key === "ArrowDown" || key === "PageDown" || key === " " || key === "Enter") {
      event.preventDefault();
      next();
    } else if (key === "ArrowLeft" || key === "ArrowUp" || key === "PageUp" || key === "Backspace") {
      event.preventDefault();
      prev();
    } else if (key === "Home") {
      event.preventDefault();
      show(1);
    } else if (key === "End") {
      event.preventDefault();
      show(total);
    } else if (key === "f" || key === "F") {
      toggleFullscreen();
    } else if (key === "n" || key === "N") {
      toggleNotes();
    } else if (key === "Escape" && notesVisible) {
      toggleNotes(false);
    }
  });

  // Click (or tap) advances; links, buttons and the notes panel keep their
  // own behaviour.
  document.addEventListener("click", function (event) {
    var target = event.target;
    if (target && target.closest && target.closest("a, button, .notes-panel")) return;
    next();
  });

  // A horizontal swipe moves one slide. 40px filters out taps and jitter.
  var swipeStartX = null;
  document.addEventListener("touchstart", function (event) {
    swipeStartX = event.touches.length === 1 ? event.touches[0].clientX : null;
  }, { passive: true });
  document.addEventListener("touchend", function (event) {
    if (swipeStartX === null) return;
    var end = event.changedTouches.length > 0 ? event.changedTouches[0].clientX : swipeStartX;
    var dx = end - swipeStartX;
    swipeStartX = null;
    if (Math.abs(dx) < 40) return;
    if (dx < 0) next(); else prev();
  });

  if (notesClose) notesClose.addEventListener("click", function () { toggleNotes(false); });
  window.addEventListener("hashchange", function () { show(slideFromHash()); });
  show(slideFromHash());
})();`;

function defaultTitle(slides: Slide[]): string {
  for (const slide of slides) {
    if (slide.heading) return plainText(slide.heading.text);
  }
  return "Slide deck";
}

function renderHeading(heading: HeadingBlock, layout: Layout): string {
  const content = renderInline(heading.text);
  return layout === "title" ? `<h1>${content}</h1>` : `<h2>${content}</h2>`;
}

export function renderBlock(block: Block): string {
  switch (block.kind) {
    case "paragraph":
      return `<p>${renderInline(block.text)}</p>`;
    case "list": {
      const tag = block.ordered ? "ol" : "ul";
      const items = block.items.map((item) => `<li>${renderInline(item)}</li>`).join("");
      return `<${tag} class="bullets">${items}</${tag}>`;
    }
    case "code": {
      const lang = block.lang.split(/\s+/)[0] ?? "";
      const safeLang = lang.replace(/[^A-Za-z0-9_+-]/g, "");
      const langClass = safeLang ? ` class="language-${safeLang}"` : "";
      return `<pre class="code-block"><code${langClass}>${escapeHtml(block.code)}</code></pre>`;
    }
    case "quote":
      return `<blockquote><p>${renderInline(block.text)}</p></blockquote>`;
    case "image": {
      const src = safeUrl(block.src);
      const img = src
        ? `<img src="${escapeAttr(src)}" alt="${escapeAttr(block.alt)}" loading="lazy">`
        : `<span class="image-blocked">[image blocked: ${escapeHtml(block.alt || block.src)}]</span>`;
      const caption = block.alt ? `<figcaption>${renderInline(block.alt)}</figcaption>` : "";
      return `<figure class="image-block">${img}${caption}</figure>`;
    }
    case "heading":
      return `<h3>${renderInline(block.text)}</h3>`;
  }
}

export function renderNotes(notes: string): string {
  return notes
    .split(/\n\s*\n/)
    .map((paragraph) => {
      const lines = paragraph
        .split("\n")
        .map((line) => renderInline(line.trim()))
        .filter((line) => line !== "");
      return lines.length > 0 ? `<p>${lines.join("<br>")}</p>` : "";
    })
    .filter((part) => part !== "")
    .join("\n");
}

export function renderSlideBody(slide: Slide): string {
  const heading = slide.heading ? renderHeading(slide.heading, slide.layout) : "";
  if (slide.columns) {
    const [left, right] = slide.columns;
    const columns = `<div class="columns"><div class="column">${left
      .map(renderBlock)
      .join("")}</div><div class="column">${right.map(renderBlock).join("")}</div></div>`;
    return [heading, columns].filter((part) => part !== "").join("\n");
  }
  return [heading, ...slide.blocks.map(renderBlock)].filter((part) => part !== "").join("\n");
}

function renderSlide(slide: Slide, total: number): string {
  const active = slide.index === 1 ? " active" : "";
  const notes =
    slide.notes === "" ? "" : `<div class="notes" hidden>${renderNotes(slide.notes)}</div>`;
  return `<section class="slide layout-${slide.layout}${active}" id="slide-${slide.index}" data-index="${slide.index}" aria-label="Slide ${slide.index} of ${total}" aria-hidden="${slide.index === 1 ? "false" : "true"}">
<div class="slide-inner">
${renderSlideBody(slide)}
</div>
${notes}
</section>`;
}

export function renderCss(theme: Theme, accent: string): string {
  const c = theme.colors;
  // The CLI validates --accent, but renderDeck is a public entry point too.
  const safeAccent = /^#[0-9a-fA-F]{3,8}$/.test(accent) ? accent : theme.accent;
  return `:root {
  --bg: ${c.bg};
  --surface: ${c.surface};
  --text: ${c.text};
  --muted: ${c.muted};
  --heading: ${c.heading};
  --border: ${c.border};
  --code-bg: ${c.codeBg};
  --code-text: ${c.codeText};
  --accent: ${safeAccent};
  --font-sans: ${theme.fontSans};
  --font-heading: ${theme.fontHeading};
  --font-mono: ${theme.fontMono};
}
* { box-sizing: border-box; }
html, body { margin: 0; padding: 0; height: 100%; }
body {
  background: var(--bg);
  color: var(--text);
  font-family: var(--font-sans);
  overflow: hidden;
}
.slide {
  position: fixed;
  inset: 0;
  display: none;
  flex-direction: column;
  padding: clamp(1.5rem, 5vw, 4.5rem) clamp(1.5rem, 6vw, 5.5rem) clamp(3.2rem, 9vh, 5.5rem);
}
.slide.active { display: flex; }
.slide-inner {
  margin: auto;
  width: min(100%, 1100px);
  display: flex;
  flex-direction: column;
  gap: clamp(0.9rem, 2.6vh, 1.8rem);
}
h1, h2, h3 {
  margin: 0;
  font-family: var(--font-heading);
  color: var(--heading);
  line-height: 1.12;
  text-wrap: balance;
}
.slide h1 { font-size: clamp(2.2rem, 6.5vw, 4.6rem); letter-spacing: -0.02em; }
.slide h2 { font-size: clamp(1.5rem, 3.5vw, 2.5rem); letter-spacing: -0.01em; }
.slide h3 { font-size: clamp(1.15rem, 2.3vw, 1.6rem); }
.slide p { margin: 0; font-size: clamp(1rem, 1.8vw, 1.35rem); line-height: 1.55; }
.layout-title .slide-inner { align-items: center; text-align: center; }
.layout-title h1 { font-size: clamp(2.6rem, 8vw, 5.6rem); }
.layout-title p { color: var(--muted); font-size: clamp(1.1rem, 2.4vw, 1.7rem); max-width: 45ch; }
ul.bullets, ol.bullets {
  margin: 0;
  padding-left: 1.35em;
  display: flex;
  flex-direction: column;
  gap: clamp(0.45rem, 1.6vh, 0.95rem);
  font-size: clamp(1rem, 1.9vw, 1.45rem);
  line-height: 1.45;
}
.bullets li { padding-left: 0.25em; }
.bullets li::marker { color: var(--accent); font-weight: 700; }
.columns {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: clamp(1.25rem, 4vw, 3rem);
  align-items: start;
}
.column { display: flex; flex-direction: column; gap: clamp(0.7rem, 2vh, 1.2rem); min-width: 0; }
.column + .column { border-left: 1px solid var(--border); padding-left: clamp(1.25rem, 4vw, 3rem); }
blockquote {
  margin: 0;
  padding-left: clamp(1rem, 3vw, 2rem);
  border-left: 4px solid var(--accent);
}
.layout-quote blockquote p {
  font-family: var(--font-heading);
  font-size: clamp(1.7rem, 4.4vw, 3.3rem);
  line-height: 1.24;
  font-style: italic;
  color: var(--heading);
}
.layout-quote .slide-inner > p { color: var(--muted); }
pre.code-block {
  margin: 0;
  padding: clamp(0.9rem, 2vh, 1.4rem) clamp(1rem, 2.2vw, 1.6rem);
  background: var(--code-bg);
  color: var(--code-text);
  border-left: 4px solid var(--accent);
  border-radius: 10px;
  overflow: auto;
  max-height: 62vh;
}
pre.code-block code {
  font-family: var(--font-mono);
  font-size: clamp(0.78rem, 1.5vw, 1.05rem);
  line-height: 1.55;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
:not(pre) > code {
  font-family: var(--font-mono);
  font-size: 0.92em;
  background: var(--code-bg);
  color: var(--code-text);
  padding: 0.12em 0.35em;
  border-radius: 4px;
}
a { color: var(--accent); text-decoration: underline; text-underline-offset: 3px; }
figure.image-block {
  margin: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.8rem;
}
.image-block img {
  max-width: 100%;
  max-height: min(58vh, 560px);
  object-fit: contain;
  border-radius: 10px;
  box-shadow: 0 18px 50px -20px rgba(0, 0, 0, 0.5);
}
figcaption { color: var(--muted); font-size: clamp(0.9rem, 1.6vw, 1.1rem); text-align: center; }
.layout-image .slide-inner { align-items: center; text-align: center; }
.image-blocked { color: var(--muted); font-style: italic; }
.progress {
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  height: 5px;
  z-index: 20;
}
.progress-fill {
  height: 100%;
  width: 0;
  background: var(--accent);
  transition: width 0.18s ease-out;
}
.counter {
  position: fixed;
  right: clamp(0.8rem, 2vw, 1.6rem);
  bottom: clamp(0.6rem, 1.6vh, 1rem);
  font-family: var(--font-mono);
  font-size: 0.85rem;
  color: var(--muted);
  z-index: 20;
}
.hint {
  position: fixed;
  left: clamp(0.8rem, 2vw, 1.6rem);
  bottom: clamp(0.6rem, 1.6vh, 1rem);
  font-family: var(--font-mono);
  font-size: 0.78rem;
  color: var(--muted);
  opacity: 0.75;
  z-index: 20;
}
.notes-panel {
  position: fixed;
  left: 0;
  right: 0;
  bottom: 0;
  max-height: 38vh;
  overflow: auto;
  background: var(--surface);
  border-top: 1px solid var(--border);
  padding: 1rem clamp(1rem, 3vw, 2rem) 1.4rem;
  z-index: 30;
}
.notes-heading {
  display: flex;
  justify-content: space-between;
  align-items: center;
  font-family: var(--font-mono);
  font-size: 0.8rem;
  text-transform: uppercase;
  letter-spacing: 0.08em;
  color: var(--muted);
  margin-bottom: 0.6rem;
}
.notes-close {
  background: none;
  border: 0;
  color: var(--muted);
  font-size: 1.3rem;
  line-height: 1;
  cursor: pointer;
  padding: 0 0.3rem;
}
.notes-content p { margin: 0 0 0.5em; font-size: 0.95rem; line-height: 1.5; }
.notes-empty { color: var(--muted); font-style: italic; }
.notes { display: none; }
@media (max-width: 720px) {
  .columns { grid-template-columns: 1fr; }
  .column + .column {
    border-left: 0;
    padding-left: 0;
    border-top: 1px solid var(--border);
    padding-top: 1rem;
  }
}
@page { size: landscape; margin: 0; }
@media print {
  html, body {
    height: auto;
    overflow: visible;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }
  .progress, .counter, .hint, .notes-panel { display: none !important; }
  .slide {
    position: static;
    display: flex !important;
    width: 100vw;
    height: 100vh;
    page-break-after: always;
    break-after: page;
  }
  .slide:last-of-type { page-break-after: auto; break-after: auto; }
  .notes { display: none !important; }
  a { color: inherit; text-decoration: none; }
}`;
}

export function renderDeck(slides: Slide[], options: RenderOptions): string {
  const title = options.title ?? defaultTitle(slides);
  const accent = options.accent ?? options.theme.accent;
  const slidesHtml = slides.map((slide) => renderSlide(slide, slides.length)).join("\n");
  const counter = slides.length === 0 ? "0 / 0" : `1 / ${slides.length}`;
  const customCss =
    options.extraCss === undefined
      ? ""
      : `\n/* custom theme${options.extraCssName ? `: ${options.extraCssName.replace(/\*\//g, "")}` : ""} */\n${options.extraCss}\n`;
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="generator" content="slidesmith">
<title>${escapeHtml(title)}</title>
<style>
${renderCss(options.theme, accent)}${customCss}
</style>
</head>
<body>
<div class="progress" aria-hidden="true"><div class="progress-fill"></div></div>
<main id="deck">
${slidesHtml}
</main>
<div class="counter" aria-hidden="true">${counter}</div>
<div class="hint" aria-hidden="true">&larr; &rarr; navigate &middot; F fullscreen &middot; N notes</div>
<div class="notes-panel" hidden>
  <div class="notes-heading"><span>Speaker notes</span><button type="button" class="notes-close" aria-label="Close notes">&times;</button></div>
  <div class="notes-content"></div>
</div>
<script>
${NAV_SCRIPT}
</script>
</body>
</html>
`;
}

# slidesmith

Markdown in, one self-contained HTML slideshow out. No CDN, no build step, no runtime dependencies - just Node 24 and a text file.

slidesmith is the open-source replacement for Beautiful.ai or Canva Pro when the deck is something you would rather keep in git: slides are plain Markdown, the output is a single HTML file that opens offline, prints to PDF, and diffs cleanly.

## Requirements

Node.js 24 or newer. slidesmith runs TypeScript directly through Node's native type stripping, so there is nothing to build and nothing to install at runtime.

## Install

From a checkout:

```bash
git clone https://github.com/shivang-jindal/slidesmith.git
cd slidesmith
node src/cli.ts --help
```

To get the `slidesmith` command on your PATH:

```bash
npm link
```

## Usage

```
slidesmith build <deck.md> [options]
slidesmith check <deck.md>
```

| Command / flag | What it does |
| --- | --- |
| `build <deck.md>` | Convert the deck to HTML. Default output is `<deck>.html` next to the input. |
| `--out, -o <file>` | Write somewhere else. `--out -` prints the HTML to stdout. |
| `--theme <name>` | `dark` (default), `light` or `paper`. |
| `--accent <#hex>` | Override the accent colour. Accepts `#rgb` or `#rrggbb`. |
| `--theme-file <json>` | Layer your own CSS over the theme. |
| `--watch, -w` | Rebuild whenever the deck file changes. |
| `check <deck.md>` | Validate the deck and report problems with line numbers. |
| `--help`, `--version` | Usage and version. |

Exit codes: `0` success, `1` findings or a failed read, `2` usage error.

## Deck format

Slides are separated by a line containing only `---`. A `#` heading makes a title slide, `##` a content slide. `???` starts speaker notes, `:::` splits a slide into two columns.

```markdown
# My talk

A subtitle line.

---

## Agenda

- First point
- Second point with **bold**, *italic* and `inline code`

---

## Two columns

Left column text.
:::
Right column text.

---

## A quote

> Simplicity is prerequisite for reliability.

---

## Code

```ts
const slides = parseDeck(source);
```

---

## Diagram

![A diagram](assets/diagram.svg)

---

## Last slide

Press N for notes.
???
These notes only appear in the presenter panel.
```

Supported Markdown: fenced code blocks (backticks or tildes), unordered and ordered lists, blockquotes, images on their own line, paragraphs, and inline bold, italic, inline code and links. Everything else is shown as plain text.

`---` and `???` inside a fenced code block are code, not separators.

## Layouts

The layout of a slide is inferred, in this priority order:

| Layout | Trigger |
| --- | --- |
| `two-column` | the slide contains a `:::` split |
| `code` | the slide contains a fenced code block |
| `image` | the slide contains an image |
| `quote` | the first block is a blockquote |
| `title` | the slide has a `#` heading and no list |
| `bullets` | the slide contains a list |
| `default` | anything else |

## In the generated deck

| Key | Action |
| --- | --- |
| `→`, `↓`, `Space`, `PageDown`, `Enter` | next slide |
| `←`, `↑`, `PageUp`, `Backspace` | previous slide |
| click / tap | next slide |
| swipe left / right | next / previous slide |
| `Home` / `End` | first / last slide |
| `F` | toggle fullscreen |
| `N` | toggle speaker notes |
| `Esc` | close the notes panel |

The URL tracks the current slide (`deck.html#3`), so links can point at a specific slide. Printing (Ctrl+P) hides the UI and puts one slide on each landscape page.

## check

`slidesmith check deck.md` reports, each with a line number:

- empty slides (and slides that only have speaker notes)
- text that is likely to overflow, estimated from a character budget per layout
- image paths that do not exist (remote images are skipped)
- unclosed code fences

Character budgets, tuned for the default 16:9 CSS: title 240, bullets 520, two-column 760, quote 360, code 900, image 200, default 480. They are estimates, not pixel measurements - a warning is a nudge to look at the slide, not proof that it overflows.

Exit code is `0` when the deck is clean and `1` when anything is reported.

## Themes

`dark`, `light` and `paper` change the palette and, for `paper`, the heading font. `--accent` overrides the accent colour used for rules, bullet markers, links and the progress bar. All fonts are system font stacks - nothing is downloaded.

### Custom theme files

`--theme-file <file.json>` appends your own CSS after the built-in theme:

```json
{
  "name": "Acme",
  "css": ".slide h1 { letter-spacing: 2px; }\n.progress-fill { background: #b45309; }"
}
```

- `css` (required) is appended last, so it can override any built-in rule.
- `name` (optional) labels the block in a CSS comment.
- Unknown keys, empty CSS and a literal `</style` are rejected with a clear error.

```sh
slidesmith build talk.md --theme paper --theme-file acme.json
```

The theme file is read once at startup, so in `--watch` mode restart to pick up theme edits (deck edits rebuild as usual).

## Escaping

Every piece of text from a deck is HTML-escaped. A deck containing `<script>alert(1)</script>` renders those characters as visible text; raw HTML is never passed through. Link and image targets only get an `href`/`src` when they are `http(s)`, `mailto` or relative URLs - `javascript:` and `data:` targets render as plain text.

## Limits

- Nested lists are flattened to one level.
- Images must be on their own line; inline images render as their alt text.
- Only the first `:::` on a slide splits columns.
- A `---` line always ends a slide - even inside speaker notes.
- `check` estimates overflow from character counts, not from measuring the rendered page.
- `--watch` watches the deck file only, not the images it references.

## Project layout

```
src/
  cli.ts       argument parsing, commands, watch glue
  deck.ts      slide splitting, notes, columns, layout inference
  markdown.ts  block parsing and inline rendering
  render.ts    HTML document, CSS, navigation script
  themes.ts    dark / light / paper palettes, accent normalisation
  check.ts     deck validation with line numbers
  watch.ts     debounced watch loop (injectable timers)
test/          node:test suites and fixtures
examples/      demo deck
```

## Development

```bash
node --test          # run the test suite
node src/cli.ts --help
```

Optional type checking (dev-only dependencies): `npm install && npm run typecheck`.

## License

MIT - see [LICENSE](LICENSE).

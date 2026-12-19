# slidesmith

Markdown in, a self-contained HTML deck out.

---

## Why

- One text file in git instead of a binary deck
- One HTML file out: offline, printable, emailable
- No runtime dependencies and no build step
- Deck text is escaped, never interpreted as HTML

---

## Build it

```bash
slidesmith build examples/demo.md --theme paper
```

The result is a single `demo.html` with inline CSS and JavaScript.

---

## Two columns

Write the left column,
:::
then the right column after a `:::` line.

---

## Quotes work too

> The best slide deck is the one you can diff.

---

## Layouts are inferred

- `#` heading: title slide
- code block: code layout
- image: image layout
- quote first: big quote
- `:::`: two columns
- list: bullets

---

## Speaker notes

Press N in the built deck.
???
Notes live under a ??? line and are only shown in the presenter panel.

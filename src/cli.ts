#!/usr/bin/env node
// slidesmith - Markdown to a single self-contained HTML slide deck.
// Runs directly on Node 24's native TypeScript type stripping.

import { existsSync, mkdirSync, readFileSync, realpathSync, unwatchFile, watchFile, writeFileSync, type Stats } from "node:fs";
import { basename, dirname, extname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { checkDeck } from "./check.ts";
import { parseDeck } from "./deck.ts";
import { renderDeck } from "./render.ts";
import { parseThemeFile } from "./theme-file.ts";
import { isThemeName, normalizeAccent, THEMES, THEME_NAMES, type ThemeName } from "./themes.ts";
import { watchLoop, type Scheduler } from "./watch.ts";

export const VERSION = "0.1.0";

export interface CliIO {
  readFile(path: string): string;
  writeFile(path: string, contents: string): void;
  exists(path: string): boolean;
  mkdirp(path: string): void;
  stdout(text: string): void;
  stderr(text: string): void;
  watchFile?(path: string, onChange: () => void): () => void;
  onInterrupt?(handler: () => void): void;
  scheduler?: Scheduler;
}

export function defaultIO(): CliIO {
  return {
    readFile: (path) => readFileSync(path, "utf8"),
    writeFile: (path, contents) => writeFileSync(path, contents),
    exists: (path) => existsSync(path),
    mkdirp: (path) => {
      mkdirSync(path, { recursive: true });
    },
    stdout: (text) => process.stdout.write(text),
    stderr: (text) => process.stderr.write(text),
    watchFile: (path, onChange) => {
      const listener = (curr: Stats, prev: Stats): void => {
        if (curr.mtimeMs !== prev.mtimeMs || curr.size !== prev.size) onChange();
      };
      watchFile(path, { interval: 250 }, listener);
      return () => unwatchFile(path, listener);
    },
    onInterrupt: (handler) => {
      const run = (): void => {
        process.removeListener("SIGINT", run);
        process.removeListener("SIGTERM", run);
        handler();
      };
      process.once("SIGINT", run);
      process.once("SIGTERM", run);
    },
  };
}

export function helpText(): string {
  return `slidesmith ${VERSION} - Markdown to a self-contained HTML slide deck, no dependencies.

Usage:
  slidesmith build <deck.md> [options]
  slidesmith check <deck.md>
  slidesmith help | --version

Build options:
  --out, -o <file>    Output file (default: <deck>.html next to the deck; "-" prints to stdout)
  --theme <name>      dark, light or paper (default: dark)
  --accent <#hex>     Accent colour override, e.g. --accent "#ff5500"
  --theme-file <json> Extra CSS layered over the theme ({ "name": "...", "css": "..." })
  --watch, -w         Rebuild whenever the deck file changes

Deck format:
  Slides are separated by a line containing only "---".
  "# Heading" makes a title slide, "## Heading" a content slide.
  "???" starts speaker notes; ":::" splits a slide into two columns.
  Supported inline and block syntax: fenced code, "- bullets", "1. numbered
  lists", "> quotes", ![alt](image.png) images, **bold**, *italic*, \`code\`
  and [links](https://example.com).

  Layouts are inferred: title, bullets, two-column, quote, code, image, default.

Navigation in the generated deck:
  arrows / space / page keys   previous and next slide
  Home / End                  first and last slide
  F                           fullscreen
  N                           speaker notes

Examples:
  slidesmith build talk.md
  slidesmith build talk.md --theme paper --accent "#b45309" --out out/talk.html
  slidesmith check talk.md

Exit codes: 0 success, 1 findings or failed read, 2 usage error.
`;
}

interface BuildArgs {
  deck: string;
  out: string | null;
  theme: ThemeName;
  accent: string | null;
  themeFile: string | null;
  watch: boolean;
}

type Parsed<T> = { ok: true; value: T } | { ok: false; error: string };

function defaultOutPath(deck: string): string {
  const ext = extname(deck);
  return join(dirname(deck), `${basename(deck, ext)}.html`);
}

function parseBuildArgs(args: string[]): Parsed<BuildArgs> {
  let deck: string | null = null;
  let out: string | null = null;
  let theme: ThemeName = "dark";
  let accent: string | null = null;
  let themeFile: string | null = null;
  let watch = false;

  let i = 0;
  while (i < args.length) {
    const arg = args[i] ?? "";
    i++;

    if (arg === "--watch" || arg === "-w") {
      watch = true;
      continue;
    }

    const option = /^(--(?:out|theme|accent|theme-file))(?:=(.*))?$/.exec(arg);
    if (option) {
      const flag = option[1] ?? "";
      const inline = option[2] ?? null;
      let value = inline;
      if (value === null) {
        value = args[i] ?? null;
        // A following option is a forgotten value, not a value ("--out --watch").
        if (value === null || (value.startsWith("--") && value !== "--")) {
          return { ok: false, error: `${flag} needs a value` };
        }
        i++;
      }
      if (value.trim() === "") return { ok: false, error: `${flag} needs a value` };

      if (flag === "--out") {
        out = value;
      } else if (flag === "--theme") {
        if (!isThemeName(value)) {
          return { ok: false, error: `unknown theme "${value}" (choose ${THEME_NAMES.join(", ")})` };
        }
        theme = value;
      } else if (flag === "--theme-file") {
        themeFile = value;
      } else {
        const normalized = normalizeAccent(value);
        if (normalized === null) {
          return { ok: false, error: `invalid accent "${value}" (expected #rgb or #rrggbb)` };
        }
        accent = normalized;
      }
      continue;
    }

    if (arg === "-o") {
      const value = args[i] ?? null;
      if (value === null || value.trim() === "" || (value.startsWith("--") && value !== "--")) {
        return { ok: false, error: "-o needs a value" };
      }
      i++;
      out = value;
      continue;
    }

    if (arg.startsWith("-") && arg !== "-") {
      return { ok: false, error: `unknown option "${arg}"` };
    }

    if (deck !== null) return { ok: false, error: `unexpected argument "${arg}"` };
    deck = arg;
  }

  if (deck === null) {
    return { ok: false, error: "build needs a deck file, e.g. slidesmith build talk.md" };
  }
  return { ok: true, value: { deck, out, theme, accent, themeFile, watch } };
}

function message(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function plural(count: number, singular: string, pluralForm: string): string {
  return count === 1 ? singular : pluralForm;
}

async function runBuild(args: string[], io: CliIO): Promise<number> {
  if (args.includes("--help") || args.includes("-h")) {
    io.stdout(helpText());
    return 0;
  }
  const parsed = parseBuildArgs(args);
  if (!parsed.ok) {
    io.stderr(`slidesmith: ${parsed.error}\n`);
    return 2;
  }
  const { deck, out, theme, accent, themeFile, watch } = parsed.value;
  if (!io.exists(deck)) {
    io.stderr(`slidesmith: cannot read ${deck}: file not found\n`);
    return 1;
  }
  const outPath = out ?? defaultOutPath(deck);
  if (watch && outPath === "-") {
    io.stderr('slidesmith: --watch cannot be combined with --out "-"\n');
    return 2;
  }

  let extraCss: string | undefined;
  let extraCssName: string | undefined;
  if (themeFile !== null) {
    if (!io.exists(themeFile)) {
      io.stderr(`slidesmith: cannot read ${themeFile}: file not found\n`);
      return 1;
    }
    try {
      const custom = parseThemeFile(io.readFile(themeFile), themeFile);
      extraCss = custom.css;
      extraCssName = custom.name;
    } catch (error) {
      io.stderr(`slidesmith: ${message(error)}\n`);
      return 2;
    }
  }

  const rebuild = (): number => {
    const slides = parseDeck(io.readFile(deck));
    if (slides.length === 0) {
      throw new Error(`deck is empty: ${deck}`);
    }
    const html = renderDeck(slides, { theme: THEMES[theme], accent, extraCss, extraCssName });
    if (outPath === "-") {
      io.stdout(html);
    } else {
      io.mkdirp(dirname(outPath));
      io.writeFile(outPath, html);
    }
    return slides.length;
  };

  try {
    const count = rebuild();
    if (outPath !== "-") {
      io.stdout(`slidesmith: wrote ${outPath} (${count} ${plural(count, "slide", "slides")})\n`);
    }
  } catch (error) {
    io.stderr(`slidesmith: ${message(error)}\n`);
    return 1;
  }

  if (!watch) return 0;
  if (!io.watchFile || !io.onInterrupt) {
    io.stderr("slidesmith: watch mode is not available in this environment\n");
    return 1;
  }
  await watchLoop(
    deck,
    () => {
      const count = rebuild();
      if (outPath !== "-") {
        io.stdout(`slidesmith: rebuilt ${outPath} (${count} ${plural(count, "slide", "slides")})\n`);
      }
    },
    { watchFile: io.watchFile, onInterrupt: io.onInterrupt, scheduler: io.scheduler },
    {
      info: (line) => io.stderr(`${line}\n`),
      error: (line) => io.stderr(`slidesmith: ${line}\n`),
    },
  );
  return 0;
}

function runCheck(args: string[], io: CliIO): number {
  if (args.includes("--help") || args.includes("-h")) {
    io.stdout(helpText());
    return 0;
  }
  const positional: string[] = [];
  for (const arg of args) {
    if (arg.startsWith("-") && arg !== "-") {
      io.stderr(`slidesmith: unknown option "${arg}" for check\n`);
      return 2;
    }
    positional.push(arg);
  }
  if (positional.length === 0) {
    io.stderr("slidesmith: check needs a deck file, e.g. slidesmith check talk.md\n");
    return 2;
  }
  if (positional.length > 1) {
    io.stderr(`slidesmith: check takes one deck file (got ${positional.length})\n`);
    return 2;
  }
  const deckPath = positional[0] ?? "";
  if (!io.exists(deckPath)) {
    io.stderr(`slidesmith: cannot read ${deckPath}: file not found\n`);
    return 1;
  }

  const report = checkDeck(io.readFile(deckPath), { filePath: deckPath, pathExists: io.exists });
  if (report.findings.length === 0) {
    io.stdout(`${deckPath}: ok (${report.slides} ${plural(report.slides, "slide", "slides")})\n`);
    return 0;
  }
  for (const finding of report.findings) {
    io.stdout(`${deckPath}:${finding.line}: ${finding.severity}: ${finding.message}\n`);
  }
  const errors = report.findings.filter((finding) => finding.severity === "error").length;
  const warnings = report.findings.length - errors;
  io.stdout(
    `${report.findings.length} ${plural(report.findings.length, "problem", "problems")} in ${deckPath} ` +
      `(${errors} ${plural(errors, "error", "errors")}, ${warnings} ${plural(warnings, "warning", "warnings")})\n`,
  );
  return 1;
}

export async function runCli(argv: string[], io: CliIO = defaultIO()): Promise<number> {
  const [command, ...rest] = argv;
  if (command === undefined || command === "--help" || command === "-h" || command === "help") {
    io.stdout(helpText());
    return 0;
  }
  if (command === "--version" || command === "-v" || command === "version") {
    io.stdout(`slidesmith ${VERSION}\n`);
    return 0;
  }
  if (command === "build") return runBuild(rest, io);
  if (command === "check") return runCheck(rest, io);
  io.stderr(`slidesmith: unknown command "${command}" (run "slidesmith --help" for usage)\n`);
  return 2;
}

function invokedDirectly(): boolean {
  const entry = process.argv[1];
  if (entry === undefined) return false;
  try {
    return realpathSync(entry) === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
}

if (invokedDirectly()) {
  runCli(process.argv.slice(2)).then(
    (code) => {
      process.exitCode = code;
    },
    (error: unknown) => {
      process.stderr.write(`slidesmith: ${message(error)}\n`);
      process.exitCode = 1;
    },
  );
}

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { runCli, VERSION, type CliIO } from "../src/cli.ts";

const fixture = (name: string): string => fileURLToPath(new URL(`fixtures/${name}`, import.meta.url));
const pkg = JSON.parse(
  readFileSync(fileURLToPath(new URL("../package.json", import.meta.url)), "utf8"),
) as { version: string };

interface FakeIO extends CliIO {
  out: string[];
  err: string[];
  files: Map<string, string>;
}

function fakeIO(overrides: Partial<CliIO> = {}): FakeIO {
  const out: string[] = [];
  const err: string[] = [];
  const files = new Map<string, string>();
  return {
    readFile: (path) => {
      const content = files.get(path);
      if (content === undefined) throw new Error(`ENOENT: ${path}`);
      return content;
    },
    writeFile: (path, contents) => {
      files.set(path, contents);
    },
    exists: (path) => files.has(path),
    mkdirp: () => {},
    stdout: (text) => out.push(text),
    stderr: (text) => err.push(text),
    out,
    err,
    files,
    ...overrides,
  };
}

test("--help prints the usage and exits 0", async () => {
  const io = fakeIO();
  assert.equal(await runCli(["--help"], io), 0);
  const text = io.out.join("");
  assert.match(text, /Usage:/);
  assert.match(text, /slidesmith build/);
  assert.match(text, /--theme/);
});

test("--version prints the version from package.json", async () => {
  const io = fakeIO();
  assert.equal(await runCli(["--version"], io), 0);
  assert.equal(io.out.join(""), `slidesmith ${VERSION}\n`);
  assert.equal(VERSION, pkg.version);
});

test("an option value is not taken from the next option", async () => {
  const io = fakeIO();
  io.files.set("talk.md", "# Talk\n");
  assert.equal(await runCli(["build", "talk.md", "--out", "--watch"], io), 2);
  assert.match(io.err.join(""), /--out needs a value/);
  assert.equal(io.files.has("--watch"), false);
});

test("an unknown command is a usage error", async () => {
  const io = fakeIO();
  assert.equal(await runCli(["frobnicate"], io), 2);
  assert.match(io.err.join(""), /unknown command "frobnicate"/);
});

test("build without a deck is a usage error", async () => {
  const io = fakeIO();
  assert.equal(await runCli(["build"], io), 2);
  assert.match(io.err.join(""), /build needs a deck file/);
});

test("build rejects unknown themes and accents", async () => {
  const theme = fakeIO();
  assert.equal(await runCli(["build", "deck.md", "--theme", "neon"], theme), 2);
  assert.match(theme.err.join(""), /unknown theme "neon"/);

  const accent = fakeIO();
  assert.equal(await runCli(["build", "deck.md", "--accent", "pink"], accent), 2);
  assert.match(accent.err.join(""), /invalid accent "pink"/);
});

test("build writes <deck>.html by default", async () => {
  const io = fakeIO();
  io.files.set("talk.md", "# Hello\n\n---\n\n## Next\n- one");
  assert.equal(await runCli(["build", "talk.md"], io), 0);
  const html = io.files.get("talk.html");
  assert.ok(html?.includes("<!doctype html>"));
  assert.match(io.out.join(""), /wrote talk\.html \(2 slides\)/);
});

test("build honours --out and creates the directory", async () => {
  const io = fakeIO();
  io.files.set("talk.md", "# Hello");
  const dirs: string[] = [];
  io.mkdirp = (path) => {
    dirs.push(path);
  };
  assert.equal(await runCli(["build", "talk.md", "--out", "dist/talk.html"], io), 0);
  assert.ok(io.files.has("dist/talk.html"));
  assert.deepEqual(dirs, ["dist"]);
});

test('build --out - prints the deck to stdout', async () => {
  const io = fakeIO();
  io.files.set("talk.md", "# Hello");
  assert.equal(await runCli(["build", "talk.md", "--out", "-"], io), 0);
  assert.match(io.out.join(""), /<!doctype html>/);
  assert.equal(io.files.size, 1);
});

test("build fails cleanly for a missing deck", async () => {
  const io = fakeIO();
  assert.equal(await runCli(["build", "nope.md"], io), 1);
  assert.match(io.err.join(""), /cannot read nope\.md: file not found/);
});

test("build fails cleanly for an empty deck", async () => {
  const io = fakeIO();
  io.files.set("empty.md", "\n\n");
  assert.equal(await runCli(["build", "empty.md"], io), 1);
  assert.match(io.err.join(""), /deck is empty/);
});

test("build --watch rebuilds once and stops on interrupt", async () => {
  const io = fakeIO();
  io.files.set("talk.md", "# One");
  let onChange: (() => void) | null = null;
  let interrupt: (() => void) | null = null;
  const timers: Array<() => void> = [];
  io.watchFile = (_path, callback) => {
    onChange = callback;
    return () => {};
  };
  io.onInterrupt = (handler) => {
    interrupt = handler;
  };
  io.scheduler = {
    setTimeout: (callback) => {
      timers.push(callback);
      return timers.length;
    },
    clearTimeout: () => {},
  };

  const run = runCli(["build", "talk.md", "--watch"], io);
  await Promise.resolve();
  io.files.set("talk.md", "# One\n---\n# Two");
  (onChange as unknown as () => void)();
  for (const timer of timers.splice(0)) timer();
  (interrupt as unknown as () => void)();
  assert.equal(await run, 0);
  assert.match(io.out.join(""), /rebuilt talk\.html \(2 slides\)/);
});

test("check accepts a clean deck and exits 0", async () => {
  const io = fakeIO();
  const path = fixture("good-deck.md");
  io.files.set(path, readFileSync(path, "utf8"));
  io.exists = (candidate) => io.files.has(candidate) || /diagram\.svg$/.test(candidate);
  assert.equal(await runCli(["check", path], io), 0);
  assert.match(io.out.join(""), /ok \(7 slides\)/);
});

test("check prints file:line findings and exits 1", async () => {
  const io = fakeIO();
  const path = fixture("bad-deck.md");
  io.files.set(path, readFileSync(path, "utf8"));
  io.exists = (candidate) => io.files.has(candidate);
  assert.equal(await runCli(["check", path], io), 1);
  const text = io.out.join("");
  assert.match(text, /bad-deck\.md:\d+: error: /);
  assert.match(text, /problems in/);
});

test("check rejects missing, extra and unknown arguments", async () => {
  const io = fakeIO();
  assert.equal(await runCli(["check"], io), 2);
  assert.equal(await runCli(["check", "a.md", "b.md"], io), 2);
  assert.equal(await runCli(["check", "a.md", "--json"], io), 2);
});

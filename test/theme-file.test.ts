import { test } from "node:test";
import assert from "node:assert/strict";
import { runCli, type CliIO } from "../src/cli.ts";
import { parseThemeFile, ThemeFileError } from "../src/theme-file.ts";

interface FakeIO extends CliIO {
  out: string[];
  err: string[];
  files: Map<string, string>;
}

function fakeIO(): FakeIO {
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
  };
}

test("parseThemeFile reads name and css", () => {
  assert.deepEqual(parseThemeFile('{"name":"Acme","css":".slide h1 { color: red; }"}', "t.json"), {
    name: "Acme",
    css: ".slide h1 { color: red; }",
  });
  assert.deepEqual(parseThemeFile('{"css":"h1 { color: blue; }"}', "t.json"), {
    name: undefined,
    css: "h1 { color: blue; }",
  });
});

test("parseThemeFile rejects bad documents with the path in the message", () => {
  const cases: Array<[string, RegExp]> = [
    ["{ nope", /invalid JSON in theme file "t\.json"/],
    ["[1, 2]", /must be a JSON object/],
    ["{}", /"css" must be a non-empty string/],
    ['{"css":"a{}","name":""}', /"name" must be a non-empty string/],
    ['{"css":"a{}","extra":1}', /unknown key "extra"/],
    ['{"css":"</style><script>x</script>"}', /must not contain "<\/style"/],
  ];
  for (const [source, pattern] of cases) {
    assert.throws(
      () => parseThemeFile(source, "t.json"),
      (error: unknown) => error instanceof ThemeFileError && pattern.test(error.message),
      source,
    );
  }
});

test("build --theme-file appends the custom CSS after the built-in theme", async () => {
  const io = fakeIO();
  io.files.set("talk.md", "# Talk\n\n## One\n\n- a\n");
  io.files.set("theme.json", JSON.stringify({ name: "Acme", css: ".slide h1 { letter-spacing: 3px; }" }));
  assert.equal(await runCli(["build", "talk.md", "--theme-file", "theme.json"], io), 0);

  const html = io.files.get("talk.html") ?? "";
  assert.match(html, /\/\* custom theme: Acme \*\//);
  assert.ok(html.includes(".slide h1 { letter-spacing: 3px; }"));
  // Custom CSS comes after the built-in stylesheet, so it can override it.
  assert.ok(html.indexOf("--slide-bg") < html.indexOf("letter-spacing: 3px"));
});

test("build --theme-file works with --theme and --out", async () => {
  const io = fakeIO();
  io.files.set("talk.md", "# Talk\n");
  io.files.set("theme.json", '{"css":"h1 { color: red; }"}');
  assert.equal(await runCli(["build", "talk.md", "--theme", "paper", "--out", "out/talk.html", "--theme-file=theme.json"], io), 0);
  const html = io.files.get("out/talk.html") ?? "";
  assert.ok(html.includes("h1 { color: red; }"));
  assert.ok(html.includes("#f7f2e8")); // the paper background
});

test("build --theme-file with a missing file exits 1", async () => {
  const io = fakeIO();
  io.files.set("talk.md", "# Talk\n");
  assert.equal(await runCli(["build", "talk.md", "--theme-file", "missing.json"], io), 1);
  assert.match(io.err.join(""), /cannot read missing\.json: file not found/);
});

test("build --theme-file with invalid JSON exits 2", async () => {
  const io = fakeIO();
  io.files.set("talk.md", "# Talk\n");
  io.files.set("theme.json", "{ nope");
  assert.equal(await runCli(["build", "talk.md", "--theme-file", "theme.json"], io), 2);
  assert.match(io.err.join(""), /invalid JSON in theme file "theme\.json"/);
});

test("--theme-file needs a value", async () => {
  const io = fakeIO();
  io.files.set("talk.md", "# Talk\n");
  assert.equal(await runCli(["build", "talk.md", "--theme-file", "--watch"], io), 2);
  assert.match(io.err.join(""), /--theme-file needs a value/);
});

test("--help documents --theme-file", async () => {
  const io = fakeIO();
  assert.equal(await runCli(["--help"], io), 0);
  assert.match(io.out.join(""), /--theme-file/);
});

/**
 * Custom theme files: a small JSON document with extra CSS appended after the
 * built-in theme. The built-in themes are CSS custom properties, so a few
 * overrides restyle everything without touching the renderer.
 */

export interface ThemeFile {
  name?: string;
  css: string;
}

const KNOWN_KEYS = ["name", "css"];

export class ThemeFileError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ThemeFileError";
  }
}

/**
 * Parses a theme file. `path` is only used for error messages.
 * `</style` is rejected so the CSS cannot close the style block and inject
 * markup into the generated deck by accident.
 */
export function parseThemeFile(source: string, path: string): ThemeFile {
  let parsed: unknown;
  try {
    parsed = JSON.parse(source);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new ThemeFileError(`invalid JSON in theme file "${path}": ${message}`);
  }
  if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new ThemeFileError(`theme file "${path}" must be a JSON object`);
  }
  const record = parsed as Record<string, unknown>;
  for (const key of Object.keys(record)) {
    if (!KNOWN_KEYS.includes(key)) {
      throw new ThemeFileError(`unknown key "${key}" in theme file "${path}" (known: ${KNOWN_KEYS.join(", ")})`);
    }
  }
  if (record.name !== undefined && (typeof record.name !== "string" || record.name.trim() === "")) {
    throw new ThemeFileError(`theme file "${path}": "name" must be a non-empty string`);
  }
  if (typeof record.css !== "string" || record.css.trim() === "") {
    throw new ThemeFileError(`theme file "${path}": "css" must be a non-empty string`);
  }
  if (/<\/style/i.test(record.css)) {
    throw new ThemeFileError(`theme file "${path}": "css" must not contain "</style"`);
  }
  return {
    name: record.name === undefined ? undefined : (record.name as string).trim(),
    css: record.css,
  };
}

// Built-in themes. Everything is a CSS custom property, so a theme is
// just a palette plus font stacks - no external font files anywhere.

export type ThemeName = "dark" | "light" | "paper";

export interface ThemeColors {
  bg: string;
  surface: string;
  text: string;
  muted: string;
  heading: string;
  border: string;
  codeBg: string;
  codeText: string;
}

export interface Theme {
  name: ThemeName;
  label: string;
  accent: string;
  colors: ThemeColors;
  fontSans: string;
  fontHeading: string;
  fontMono: string;
}

const SANS = '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';
const MONO = 'ui-monospace, SFMono-Regular, "SF Mono", Menlo, Consolas, "Liberation Mono", monospace';
const SERIF = 'Georgia, "Iowan Old Style", "Times New Roman", serif';

export const THEME_NAMES: readonly ThemeName[] = ["dark", "light", "paper"];

export const THEMES: Record<ThemeName, Theme> = {
  dark: {
    name: "dark",
    label: "Dark",
    accent: "#6ea8fe",
    colors: {
      bg: "#0f1115",
      surface: "#161a21",
      text: "#e7e9ee",
      muted: "#9aa3b2",
      heading: "#ffffff",
      border: "#2a3140",
      codeBg: "#11161f",
      codeText: "#d7e0ee",
    },
    fontSans: SANS,
    fontHeading: SANS,
    fontMono: MONO,
  },
  light: {
    name: "light",
    label: "Light",
    accent: "#2563eb",
    colors: {
      bg: "#ffffff",
      surface: "#f5f7fa",
      text: "#1f2733",
      muted: "#5b6675",
      heading: "#0b1220",
      border: "#dde3ec",
      codeBg: "#f0f3f8",
      codeText: "#1f2733",
    },
    fontSans: SANS,
    fontHeading: SANS,
    fontMono: MONO,
  },
  paper: {
    name: "paper",
    label: "Paper",
    accent: "#b45309",
    colors: {
      bg: "#f7f2e8",
      surface: "#efe7d8",
      text: "#2b2620",
      muted: "#6f6555",
      heading: "#1d1913",
      border: "#d9cfbd",
      codeBg: "#ece2cf",
      codeText: "#2b2620",
    },
    fontSans: SANS,
    fontHeading: SERIF,
    fontMono: MONO,
  },
};

export function isThemeName(value: string): value is ThemeName {
  return (THEME_NAMES as readonly string[]).includes(value);
}

export function resolveTheme(value: string): Theme | null {
  return isThemeName(value) ? THEMES[value] : null;
}

// Accepts #rgb or #rrggbb and normalises to lowercase #rrggbb.
export function normalizeAccent(raw: string): string | null {
  const value = raw.trim().toLowerCase();
  const match = /^#([0-9a-f]{3}|[0-9a-f]{6})$/.exec(value);
  if (!match) return null;
  const hex = match[1] ?? "";
  if (hex.length === 3) {
    return `#${[...hex].map((ch) => ch + ch).join("")}`;
  }
  return `#${hex}`;
}

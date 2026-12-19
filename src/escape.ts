// HTML escaping and URL sanitising shared by every renderer.

const HTML_ESCAPES: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};

export function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (ch) => HTML_ESCAPES[ch] ?? ch);
}

export function escapeAttr(text: string): string {
  return escapeHtml(text);
}

const SAFE_SCHEME = /^(https?|mailto):/i;
const HAS_SCHEME = /^[a-z][a-z0-9+.-]*:/i;

// Returns the URL when it is safe to put in href/src, null otherwise.
// Relative paths are allowed; any scheme other than http(s)/mailto is not.
export function safeUrl(raw: string): string | null {
  const url = raw.trim();
  if (url === "") return null;
  // Browsers ignore control characters when they parse a scheme, so drop
  // them before deciding - otherwise "java\nscript:" slips through.
  const cleaned = url.replace(/[\u0000-\u001f\u007f]/g, "");
  if (HAS_SCHEME.test(cleaned)) {
    return SAFE_SCHEME.test(cleaned) ? cleaned : null;
  }
  if (cleaned.startsWith("//")) return null;
  return cleaned;
}

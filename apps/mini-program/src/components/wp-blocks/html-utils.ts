/**
 * String helpers for blocks that only ship `renderedHtml`.
 *
 * The mini-program has no DOMParser; these regex helpers keep the parse
 * deterministic and cheap. They are shared by CoreVerse / CoreAudio /
 * CoreMediaText only (the data layer stays untouched).
 */

const NAMED_ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  hellip: "…",
  mdash: "—",
  ndash: "–",
  lsquo: "‘",
  rsquo: "’",
  ldquo: "“",
  rdquo: "”",
  middot: "·",
};

/** Decode one level of HTML entities (never double-decodes `&amp;lt;`). */
export function decodeEntities(input: string): string {
  if (!input) return "";
  return input.replace(
    /&(#x?[0-9a-f]+|[a-z][a-z0-9]+);/gi,
    (match: string, body: string) => {
      if (body[0] === "#") {
        const hex = body[1]?.toLowerCase() === "x";
        const code = Number.parseInt(body.slice(hex ? 2 : 1), hex ? 16 : 10);
        return Number.isFinite(code) ? String.fromCodePoint(code) : match;
      }
      return NAMED_ENTITIES[body.toLowerCase()] ?? match;
    },
  );
}

/** Read an attribute from a raw opening-tag attribute string. */
export function readAttr(attrs: string, name: string): string | null {
  if (!attrs) return null;
  const match = new RegExp(
    `\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`,
    "i",
  ).exec(attrs);
  return match ? (match[1] ?? match[2] ?? match[3] ?? null) : null;
}

/** Class list from a raw opening-tag attribute string. */
export function readClasses(attrs: string): string[] {
  return (readAttr(attrs, "class") || "")
    .split(/\s+/)
    .map((name) => name.trim())
    .filter(Boolean);
}

/** Tags -> text, keeping `<br>` as a real newline. Entities stay encoded. */
export function htmlToText(html: string): string {
  return html.replace(/<br\s*\/?>/gi, "\n").replace(/<[^>]*>/g, "");
}

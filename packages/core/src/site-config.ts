// Site-level configuration and announcement models shared by the layout
// (ADR-0043: author card + announcement timeline in the left rail).

export interface SocialLink {
  label: string;
  url: string;
  /** "url" = image URL, "iconify" = iconify icon code (e.g. mdi:github). */
  iconType: "url" | "iconify";
  icon: string;
}

export interface SiteOwner {
  name?: string | null;
  description?: string | null;
  avatar?: { url?: string | null } | null;
  url?: string | null;
}

export interface LeftSidebarModule {
  id: string;
  type: string;
  enabled?: boolean;
  title?: string;
  html?: string;
}

export interface SiteConfig {
  socialLinks?: SocialLink[] | null;
  owner?: SiteOwner | null;
  customHeadHtml?: string | null;
  footerCopyright?: string | null;
  footerHtml?: string | null;
  leftSidebarModules?: LeftSidebarModule[] | null;
}

export interface Announcement {
  id: string;
  date: string;
  modified?: string | null;
  content?: string | null;
  sticky?: boolean | null;
}

/** Sticky announcements first, then newest first (ISO date strings). */
export function sortAnnouncements(list: Announcement[]): Announcement[] {
  return [...list].sort((a, b) => {
    const sa = a.sticky ? 1 : 0;
    const sb = b.sticky ? 1 : 0;
    if (sa !== sb) return sb - sa;
    return (b.date ?? "").localeCompare(a.date ?? "");
  });
}

/** "2026-11-19T12:34:56" → "2026-11-19" (falls back to the raw value). */
export function formatAnnouncementDate(value: string): string {
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return value;
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${mm}-${dd}`;
}

/** Named entities we expect in WordPress text fields (one decode pass). */
const NAMED_ENTITIES: Record<string, string> = {
  amp: "&",
  apos: "'",
  gt: ">",
  lt: "<",
  nbsp: " ",
  quot: '"',
};

/**
 * Decode one level of HTML entities without decoding replacement output again
 * (`&amp;amp;` → `&amp;`). WordPress stores plain-text profile fields through
 * KSES, which encodes bare `&` as `&amp;`; render/edit paths must decode once.
 */
export function decodeHtmlEntities(text: string): string {
  return text.replace(
    /&(#x[0-9a-f]+|#[0-9]+|[a-z][a-z0-9]+);/gi,
    (match, entity: string) => {
      if (entity.startsWith("#")) {
        const hex = entity[1]?.toLowerCase() === "x";
        const raw = hex ? entity.slice(2) : entity.slice(1);
        const code = Number.parseInt(raw, hex ? 16 : 10);
        if (!Number.isFinite(code) || code <= 0 || code > 0x10ffff) {
          return match;
        }
        try {
          return String.fromCodePoint(code);
        } catch {
          return match;
        }
      }
      return NAMED_ENTITIES[entity.toLowerCase()] ?? match;
    },
  );
}

/** Strip HTML tags, decode one entity level and collapse whitespace. */
export function toPlainText(text: string): string {
  return decodeHtmlEntities(text.replace(/<[^>]*>/g, " "))
    .replace(/\s+/g, " ")
    .trim();
}

/** Strip HTML tags and collapse whitespace, capped at `max` chars. */
export function stripHtml(text: string, max = 80): string {
  const plain = toPlainText(text);
  if (plain.length <= max) return plain;
  return `${plain.slice(0, max - 1).trimEnd()}…`;
}

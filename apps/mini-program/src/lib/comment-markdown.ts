import { marked } from "marked";
import xss from "xss";
import { reverseWpautop } from "@maltose/core/wpautop";

const WHITE_LIST: Record<string, string[]> = {
  a: ["href", "target", "rel", "title", "class"],
  img: ["src", "alt", "title", "class"],
  p: [],
  br: [],
  b: [],
  i: [],
  em: [],
  strong: [],
  u: [],
  s: [],
  del: [],
  ins: [],
  code: ["class"],
  pre: ["class"],
  blockquote: [],
  hr: [],
  ul: [],
  ol: [],
  li: [],
  h1: [],
  h2: [],
  h3: [],
  h4: [],
  h5: [],
  h6: [],
  table: [],
  thead: [],
  tbody: [],
  tr: [],
  th: ["align"],
  td: ["align"],
  span: ["class"],
  div: ["class"],
  figure: [],
  figcaption: [],
};

/**
 * Render a WordPress comment body to sanitized HTML.
 *
 * Comments are stored after wpautop; reverse it before marked, then whitelist
 * the output because DOMPurify needs a DOM that mini-programs do not have.
 */
export function renderCommentMd(md: string): string {
  const raw = reverseWpautop(md);
  const html = marked.parse(raw, { async: false }) as string;
  return xss(html, {
    whiteList: WHITE_LIST,
    stripIgnoreTag: true,
    stripIgnoreTagBody: ["script", "style", "iframe"],
    css: false,
    onTagAttr(tag, name, value) {
      if ((name === "href" || name === "src") && /^\s*javascript:/i.test(value)) {
        return "";
      }
      return undefined;
    },
  });
}

import { createElement } from "react";
import type { BlockRendererProps } from "@lib/blocks/types";
import { parseShortcodes } from "@maltose/core/shortcodes";
import { resolveShortcode } from "@/lib/shortcodes/registry";
import { markScriptsForRerun } from "@/lib/wp-html";

export default function CoreShortcode({
  block,
  className,
}: BlockRendererProps) {
  const content = (block.attributes as any)?.content || "";
  const renderedHtml = (block as any)?.renderedHtml || "";

  const raw = content || renderedHtml;
  if (!raw) return null;

  const shortcodes = parseShortcodes(raw);

  if (shortcodes.length === 0) {
    return (
      <div className={className} dangerouslySetInnerHTML={{ __html: markScriptsForRerun(raw) }} />
    );
  }

  // Render each shortcode; unrecognized tags rendered as raw HTML
  return (
    <div className={className}>
      {shortcodes.map((sc, i) => {
        const resolved = resolveShortcode(sc.tag, sc.attrs, sc.content);
        return resolved !== null ? (
          <div key={i}>{resolved}</div>
        ) : (
          <div key={i} dangerouslySetInnerHTML={{ __html: markScriptsForRerun(sc.raw) }} />
        );
      })}
    </div>
  );
}


CoreShortcode.displayName = "CoreShortcode";

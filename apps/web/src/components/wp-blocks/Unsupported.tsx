import type { BlockRendererProps } from "@lib/blocks/types";
import { sanitizeHtml } from "@/lib/sanitize";

/**
 * Last-resort renderer. WordPress blocks we do not model still ship their
 * server-rendered markup, so show that instead of a placeholder card: layout
 * survives, and the generic `.wp-block-legacy` styles keep it readable.
 */
export default function Unsupported({
  block,
  className,
  fallbackHtml,
}: BlockRendererProps & { fallbackHtml?: string }) {
  // Shortcode-only blocks (e.g. NextGEN) are pre-rendered by the document
  // slots endpoint; GraphQL only exposes the raw shortcode text.
  const html = (fallbackHtml || block.renderedHtml || "").trim();

  if (!html) {
    return (
      <div
        className={[className, "wp-block-legacy", "wp-block-legacy--empty"]
          .filter(Boolean)
          .join(" ")}
        data-block-type={block.type}
      >
        <span className="text-sm text-muted-foreground">
          暂不支持的内容块（{block.type}）
        </span>
      </div>
    );
  }

  return (
    <div
      className={[className, "wp-block-legacy"].filter(Boolean).join(" ")}
      data-block-type={block.type}
      dangerouslySetInnerHTML={{ __html: sanitizeHtml(html) }}
    />
  );
}

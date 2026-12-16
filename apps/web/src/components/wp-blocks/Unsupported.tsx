import type { BlockRendererProps } from "@lib/blocks/types";
import { sanitizeHtml } from "@/lib/sanitize";
import { segmentUnsupportedHtml } from "@/lib/block-segments";

/**
 * Last-resort renderer. WordPress blocks we do not model still ship their
 * server-rendered markup, so show that instead of a placeholder card: layout
 * survives, and the generic `.wp-block-legacy` styles keep it readable.
 *
 * Two comment paths (plugin block inner comments):
 *  - Safe real innerBlocks render as normal child blocks.
 *  - Otherwise raw HTML gets synthetic anchors injected into its block-level
 *    content segments (no wrapper elements added; original data untouched).
 */
export default function Unsupported({
  block,
  className,
  fallbackHtml,
  children,
  commentsByBlock,
  enableBlockComments = true,
  renderInnerBlocks = false,
}: BlockRendererProps & { fallbackHtml?: string }) {
  if (renderInnerBlocks && children) {
    return (
      <div
        className={[className, "wp-block-legacy", "wp-block-legacy--inner"]
          .filter(Boolean)
          .join(" ")}
        data-block-type={block.type}
      >
        {children}
      </div>
    );
  }

  // Shortcode-only blocks (e.g. NextGEN) are pre-rendered by the document
  // slots endpoint; GraphQL only exposes the raw shortcode text.
  const rawHtml = (fallbackHtml || block.renderedHtml || "").trim();

  if (!rawHtml) {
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

  const sanitized = sanitizeHtml(rawHtml);
  const segmented =
    enableBlockComments && block.clientId
      ? segmentUnsupportedHtml(sanitized, block.clientId, {
          commentsByBlock,
        })
      : null;
  const html = segmented?.segmented ? segmented.html : sanitized;

  return (
    <div
      className={[className, "wp-block-legacy"].filter(Boolean).join(" ")}
      data-block-type={block.type}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}

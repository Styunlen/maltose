import type { BlockRendererProps } from "@lib/blocks/types";
import { messages as content } from "@/lib/i18n/content";
import { segmentUnsupportedHtml } from "@/lib/block-segments";
import { markScriptsForRerun } from "@/lib/wp-html";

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
          {content.t("unsupportedBlock", { type: block.type })}
        </span>
      </div>
    );
  }

  const segmented =
    enableBlockComments && block.clientId
      ? segmentUnsupportedHtml(rawHtml, block.clientId, {
          commentsByBlock,
        })
      : null;
  const html = markScriptsForRerun(segmented?.segmented ? segmented.html : rawHtml);

  return (
    <div
      className={[className, "wp-block-legacy"].filter(Boolean).join(" ")}
      data-block-type={block.type}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}

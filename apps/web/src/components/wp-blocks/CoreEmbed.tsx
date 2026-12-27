import React from "react";
import type { EmbedBlock, BlockRendererProps } from "@lib/blocks/types";
import { markScriptsForRerun } from "@/lib/wp-html";
import { messages as content } from "@/lib/i18n/content";

export default function CoreEmbed({ block, className }: BlockRendererProps) {
  const embedBlock = block as EmbedBlock;
  const { url, caption, allowResponsive } = embedBlock.attributes;

  const embedClass = [
    className,
    "wp-block-embed",
    allowResponsive ? "is-responsive" : "",
  ]
    .filter(Boolean)
    .join(" ");

  // For security, we'll use a simple iframe approach
  // In production, you might want to use a more sophisticated embed system
  // that validates URLs and uses oEmbed

  return (
    <figure className={embedClass}>
      <div className="wp-block-embed__wrapper">
        <iframe src={url} allowFullScreen title={content.t("embeddedContent")} />
      </div>
      {caption && (
        <figcaption
          className="wp-element-caption"
          dangerouslySetInnerHTML={{ __html: markScriptsForRerun(caption) }}
        />
      )}
    </figure>
  );
}


CoreEmbed.displayName = "CoreEmbed";

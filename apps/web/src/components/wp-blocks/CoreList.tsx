import React from "react";
import type { ListBlock, BlockRendererProps } from "@lib/blocks/types";
import { markScriptsForRerun } from "@/lib/wp-html";

export default function CoreList({
  block,
  className,
  children,
}: BlockRendererProps) {
  const listBlock = block as ListBlock;
  // console.log(JSON.stringify(listBlock, null, 2));
  // console.log(listBlock);
  // console.log(className);
  const { ordered, values } = listBlock.attributes;

  const Tag = ordered ? "ol" : "ul";

  // If there are innerBlocks (passed as children), render them instead of using dangerous HTML
  if (children) {
    return <Tag className={className}>{children}</Tag>;
  }

  // Parse the values string into list items
  // WordPress stores list as HTML string in values attribute
  return (
    <Tag
      className={className}
      dangerouslySetInnerHTML={{ __html: markScriptsForRerun(listBlock.renderedHtml) }}
    />
  );
}


CoreList.displayName = "CoreList";

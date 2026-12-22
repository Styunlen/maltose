import type { BlockRendererProps } from "@/lib/blocks/types";
import { cn } from "@/lib/utils";
import { markScriptsForRerun } from "@/lib/wp-html";

export default function CoreHtml({ block, className }: BlockRendererProps) {
  const content = block.attributes?.content || "";

  return (
    <div
      className={cn(className, "wp-block-html")}
      dangerouslySetInnerHTML={{ __html: markScriptsForRerun(content) }}
    />
  );
}

CoreHtml.displayName = ["CoreHtml", "CoreFreeform", "CoreGallery"];

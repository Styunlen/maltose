import type { SupportedBlock } from "@lib/blocks/types";
import { mergeBlockClasses } from "@maltose/blocks";
import BlockRenderer from "./BlockRenderer";

interface WordPressBlocksProps {
  blocks: SupportedBlock[];
  className?: string;
  noWrapper?: boolean;
  commentsByBlock?: Record<string, number>;
  onCommentClick?: (clientId: string) => void;
}

export default function WordPressBlocks({
  blocks,
  className,
  noWrapper = false,
  commentsByBlock,
  onCommentClick,
}: WordPressBlocksProps) {
  // console.log("Rendering WordPressBlocks with blocks:", blocks);
  if (!blocks || blocks.length === 0) {
    return <></>;
  }
  // console.log("WordPressBlocks rendering blocks:", blocks);

  const content = blocks.map((block) => {
    const merged = mergeBlockClasses(block);
    return (
      <BlockRenderer
        key={block.clientId}
        block={block}
        className={merged}
        noWrapper={noWrapper}
        dataBlockId={block.clientId}
        commentsByBlock={commentsByBlock}
        onCommentClick={onCommentClick}
      />
    );
  });

  if (noWrapper) {
    return <>{content}</>;
  }

  return (
    <div className={`wp-blocks-container ${className || ""}`}>{content}</div>
  );
}

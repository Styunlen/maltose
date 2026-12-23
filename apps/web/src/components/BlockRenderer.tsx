import React, { useEffect } from "react";
import type { SupportedBlock, BlockRendererProps } from "@lib/blocks/types";
import { COMMENTABLE_BLOCK_TYPES, INLINE_TAIL_BLOCK_TYPES } from "@maltose/blocks";
import { canRenderUnsupportedInnerBlocks } from "@/lib/block-segments";
import WordPressBlocks from "./WordPressBlocks";
import { messages as content } from "@/lib/i18n/content";

// Core block components
import wpBlocks from "./wp-blocks/";
import UnsupportedBlock from "./wp-blocks/Unsupported";
interface BlockRendererMap {
  [key: string]: React.ComponentType<any>;
}

const blockRendererMap: BlockRendererMap = {};
const inVisibleBlockTypes = [
  // Add block types here to hide them from the block renderer
  // e.g., "CoreSeparator", "CoreMore"
  "CoreMore",
  "CoreNextpage",
];
// Leave empty to render all block types
// Or add specific block types to debug
// const debugFilterBlockTypes = new Set(["CoreList", "CoreListItem"]);
const debugFilterBlockTypes = new Set([]);

Object.entries(wpBlocks).forEach(([key, Component]: [string, any]) => {
  if (
    debugFilterBlockTypes.size > 0 &&
    (Array.isArray(Component?.displayName ?? undefined)
      ? (Component.displayName as string[]).every(
          (item) => !debugFilterBlockTypes.has(item),
        )
      : !debugFilterBlockTypes.has(Component.displayName ?? key))
  ) {
    return;
  }
  // Support multiple display names for a single component
  if (Array.isArray(Component.displayName)) {
    Component.displayName.forEach((name: string) => {
      blockRendererMap[name] = Component;
    });
  } else {
    const displayName = (Component.displayName as string) || key;
    blockRendererMap[displayName] = Component;
  }
});

/** True when no dedicated React renderer exists for the block type. */
export function isUnsupportedBlockType(type: string): boolean {
  return !blockRendererMap[type];
}

export default function BlockRenderer({
  block,
  className,
  noWrapper = false,
  dataBlockId,
  commentsByBlock,
  onCommentClick,
  shortcodesHtml,
  enableBlockComments = true,
}: BlockRendererProps & { shortcodesHtml?: Record<string, string> }) {
  if (inVisibleBlockTypes.includes(block.type)) {
    return <></>;
  }

  const Component = blockRendererMap[block.type] || UnsupportedBlock;
  const shortcodeHtml = shortcodesHtml?.[block.clientId];

  // Handle nested blocks
  let children: React.ReactNode = null;
  if (block.innerBlocks && block.innerBlocks.length > 0) {
    children = (
      <WordPressBlocks
        blocks={block.innerBlocks}
        noWrapper={true}
        commentsByBlock={commentsByBlock}
        onCommentClick={onCommentClick}
        shortcodesHtml={shortcodesHtml}
        enableBlockComments={enableBlockComments}
      />
    );
  }

  // Paragraph-comment anchor (ADR-0036 P3): commentable block types get a
  // data-block-id hook + hover affordance + count badge. Anchor lives on the
  // wrapper so nested list items are also targetable.
  // Leaf/composite blocks (paragraph, list item) anchor per-instance; blocks
  // whose content is a raw HTML string (quote value / html content / table /
  // code / preformatted) anchor as a whole block. Nested CoreParagraph inside
  // a quote becomes independently anchorable once parentClientId is fixed.
  // Unsupported blocks (plugin blocks without a dedicated renderer, e.g.
  // OrigamiNotebox / ArgonGithub) render raw HTML as a whole block. Treat them
  // as commentable too so they get data-block-id, count, chip and panel
  // targeting through the whole-block host path (never inline-tail).
  const isUnsupported = Component === UnsupportedBlock;
  const useInnerBlocks =
    isUnsupported &&
    Boolean(block.innerBlocks?.length) &&
    canRenderUnsupportedInnerBlocks(block);
  const commentable = Boolean(
    enableBlockComments &&
      dataBlockId &&
      (COMMENTABLE_BLOCK_TYPES.has(block.type) || isUnsupported),
  );
  const count = commentable && commentsByBlock ? (commentsByBlock[dataBlockId] ?? 0) : 0;

  // Leaf text blocks with a clean React text flow (CoreParagraph) get the
  // affordance rendered as an inline tail inside their own text (end-of-last-
  // line placement, all devices — ADR-0036 2026-09). Container blocks whose
  // content is a raw HTML string (quote/table/code/html/pre…) are commented on
  // as a WHOLE: their chip stays as an overlay at the host's top-right, and
  // showing the chip also outlines the whole container so the user sees the
  // comment applies to the entire block (ADR-0036 2026-09-07).
  const useInlineTail = commentable && INLINE_TAIL_BLOCK_TYPES.has(block.type);

  const wrapperProps = commentable
    ? {
        "data-block-id": dataBlockId,
        "data-comment-count": count > 0 ? String(count) : undefined,
      }
    : {};

  // Whole-block hosts (quote/table/code/html/pre…) need a positioned div
  // container for their overlay chip + highlight frame — the block's own
  // content (raw HTML string) has no in-flow insertion point. These hosts
  // keep the comment classes on the wrapper div.
  // Inline-tail leaf blocks (paragraph / list item) SELF-HOST instead: the
  // block element itself (<p>/<li>) carries data-block-id + host class, so
  // nested blocks inside a container need no wrapper at all (ADR-0036 rev B —
  // kills the invalid span>p / ul>span wrappers). At top level their layout
  // wrapper div drops back to the plain wp-block-wrapper used by every block.
  const isWholeBlockHost = commentable && !useInlineTail;
  const wrapperClass = !commentable
    ? "wp-block-wrapper my-8"
    : isWholeBlockHost
      ? "wp-block-wrapper my-8 block-comment-host block-comment-host--block"
      : "wp-block-wrapper my-8";
  // Self-host class handed to inline-tail leaves via the className channel.
  const leafHostClass = useInlineTail
    ? "block-comment-host block-comment-host--inline-tail"
    : "";
  const rootProps = useInlineTail ? wrapperProps : undefined;

  const chipClass = useInlineTail
    ? "block-comment-trigger block-comment-trigger--inline"
    : "block-comment-trigger";

  // Unified affordance bubble (ADR-0036 2026-09-07). ONE shape for both the
  // inline-tail chip and the whole-block overlay chip: a message-square bubble
  // whose viewBox widens with the digit count, so the count text always stays
  // inside the bubble no matter how many digits. Both entry points call this.
  const commentBubble = (count: number) => {
    const digits = count > 0 ? String(count) : null;
    // 24-wide bubble + extra per digit beyond the first; keeps ~4 units of
    // horizontal padding around the text at fontSize 9 (one digit ~5 wide).
    const width = 24 + Math.max(0, (digits?.length ?? 1) - 1) * 5;
    return (
      <svg
        viewBox={`0 0 ${width} 24`}
        width="15"
        height="15"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
        style={{ overflow: "visible" }}
      >
        {/* Rounded-square bubble, widened on the RIGHT only as digits grow:
            left edge, bottom-run H7, and the bottom-left tail stay exactly as
            the original 24-wide message-square; only the right column and the
            top-run length track the viewBox width. Keeping the left side fixed
            preserves the square proportions (a naive width spread deforms it
            into a trapezoid). */}
        <path
          d={`M${width - 3} 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h${width - 10}a2 2 0 0 1 2 2z`}
        />
        {digits && (
          <text
            x={width / 2}
            y="10.5"
            textAnchor="middle"
            dominantBaseline="central"
            fontSize={digits.length >= 3 ? 6.5 : digits.length === 2 ? 7.5 : 9}
            fontWeight="600"
            fill="currentColor"
            stroke="none"
            style={{ fontFamily: "inherit" }}
          >
            {digits}
          </text>
        )}
      </svg>
    );
  };

  const chipButton = commentable ? (
    <button
      type="button"
      className={chipClass}
      aria-label={content.t("paragraphCommentLabel", {
        count: count > 0 ? content.t("paragraphCommentCount", { count }) : "",
      })}
      data-comment-trigger
      // No React onClick here: ParagraphComments handles the click via
      // document-level delegation so the affordance works even if this block
      // renders outside the ParagraphComments island subtree.
    >
      {commentBubble(count)}
    </button>
  ) : null;

  // Inline-tail chips sit inside a zero-width inline-block anchor: the line
  // box measures the anchor as 0 wide, so a full text line never pushes the
  // chip to its own line; the chip paints just right of the anchor (the text
  // end) and may overflow the container a few px. Whole-block/list chips are
  // used directly (they are not text-flow members).
  const commentAffordance = useInlineTail ? (
    <span className="block-comment-anchor">{chipButton}</span>
  ) : (
    chipButton
  );

  // Inline-tail leaf blocks (paragraph / list item) consume the affordance as
  // their endAdornment inside their own text flow; whole-block hosts render it
  // as a wrapper sibling overlay. rootProps rides the same path so the leaf
  // self-hosts the block-interaction DOM contract (ADR-0036 rev B).
  const componentProps = {
    block,
    endAdornment: useInlineTail ? commentAffordance : undefined,
    rootProps,
    fallbackHtml: shortcodeHtml,
    ...(isUnsupported
      ? {
          commentsByBlock,
          enableBlockComments,
          renderInnerBlocks: useInnerBlocks,
        }
      : {}),
  };

  if (noWrapper && commentable) {
    // Nested in a container block (columns, group, …).
    if (useInlineTail) {
      // Self-host: the leaf block element (<p>/<li>) carries the interaction
      // contract — no wrapper element, so no span>p / ul>span (ADR-0036 rev B).
      return (
        <Component
          block={block}
          className={[className, "wp-block-no-wrapper", "my-2", leafHostClass]
            .filter(Boolean)
            .join(" ")}
          endAdornment={commentAffordance}
          rootProps={wrapperProps}
        >
          {children}
        </Component>
      );
    }
    // Whole-block types (quote/table/code/image/…) must still get the --block
    // div host even when nested — otherwise they lose the top-right chip and
    // the highlight frame (ADR-0036 2026-09-07).
    return (
      <div
        className="block-comment-host block-comment-host--block"
        {...wrapperProps}
      >
        {commentAffordance}
        <Component
          block={block}
          className={[className, "wp-block-no-wrapper", "my-2"]
            .filter(Boolean)
            .join(" ")}
          fallbackHtml={shortcodeHtml}
        >
          {children}
        </Component>
      </div>
    );
  }

  return noWrapper ? (
    <Component
      block={block}
      className={[className, "wp-block-no-wrapper", "my-2"]
        .filter(Boolean)
        .join(" ")}
      {...componentProps}
    >
      {children}
    </Component>
  ) : (
    <div className={wrapperClass} {...(isWholeBlockHost ? wrapperProps : {})}>
      {/* Whole-block hosts (--block) show their chip as an absolute overlay at
          the host's top-right; inline-tail leaf blocks consumed theirs via
          endAdornment inside the leaf, so nothing extra renders for them. */}
      {isWholeBlockHost ? commentAffordance : null}
      <Component
        block={block}
        className={[className, leafHostClass].filter(Boolean).join(" ")}
        {...componentProps}
      >
        {children}
      </Component>
    </div>
  );
}

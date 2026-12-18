import type { ReactNode } from "react";
import type { BlockRendererCommonProps } from "@maltose/blocks";

export type * from "@maltose/blocks";

/** React renderer props: platform-specific slots on top of the shared model. */
export interface BlockRendererProps extends BlockRendererCommonProps {
  children?: ReactNode;
  onCommentClick?: (clientId: string) => void;
  endAdornment?: ReactNode;
  /** Render block-comment hosts/chips (default true). */
  enableBlockComments?: boolean;
  /** Unsupported blocks only: render safe real innerBlocks instead of raw HTML. */
  renderInnerBlocks?: boolean;
}

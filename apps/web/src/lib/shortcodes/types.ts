// Shortcode type definitions
// To add a new shortcode: add a handler function that returns a React element
// and register it in the shortcode registry (index.ts).

import type { ReactNode } from "react";
import type { ShortcodeAttrs } from "@maltose/core/shortcodes";

export type { ShortcodeAttrs };

export interface ShortcodeHandler {
  (node: {
    tag: string;
    attrs: ShortcodeAttrs;
    content: string;
  }): ReactNode;
}

export interface ShortcodeRegistry {
  [tag: string]: ShortcodeHandler;
}

import type { BlockDefinition } from "../types";

export const shortcodeDefinition: BlockDefinition = {
  type: "CoreShortcode",
  aliases: ["CoreShortcode"],
  fragment: {
    key: "ShortcodeBlockFragment",
    entry: `
    fragment ShortcodeBlockFragment on CoreShortcode {
      attributes {
        text
      }
    }
  `,
  },
};

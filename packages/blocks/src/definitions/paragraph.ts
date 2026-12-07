import type { BlockDefinition } from "../types";

export const paragraphDefinition: BlockDefinition = {
  type: "CoreParagraph",
  aliases: ["CoreParagraph"],
  commentable: true,
  inlineTail: true,
  fragment: {
    key: "ParagraphBlockFragment",
    entry: `
    fragment ParagraphBlockFragment on CoreParagraph {
      attributes {
        cssClassName
        content
        dropCap
      }
    }
  `,
  },
};

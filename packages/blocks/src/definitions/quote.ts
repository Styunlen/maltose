import type { BlockDefinition } from "../types";

export const quoteDefinition: BlockDefinition = {
  type: "CoreQuote",
  aliases: ["CoreQuote", "CorePullquote"],
  commentable: true,
  fragment: {
    key: "QuoteBlockFragment",
    entry: `
    fragment QuoteBlockFragment on CoreQuote {
      attributes {
        cssClassName
        value
        citation
        textAlign
      }
    }
  `,
  },
};

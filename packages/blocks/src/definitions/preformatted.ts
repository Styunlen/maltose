import type { BlockDefinition } from "../types";

export const preformattedDefinition: BlockDefinition = {
  type: "CorePreformatted",
  aliases: ["CorePreformatted"],
  commentable: true,
  fragment: {
    key: "PreformattedBlockFragment",
    entry: `
    fragment PreformattedBlockFragment on CorePreformatted {
      attributes {
        content
        fontFamily
        fontSize
        style
      }
    }
  `,
  },
};

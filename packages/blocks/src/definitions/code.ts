import type { BlockDefinition } from "../types";

export const codeDefinition: BlockDefinition = {
  type: "CoreCode",
  aliases: ["CoreCode"],
  commentable: true,
  fragment: {
    key: "CoreCodeBlockFragment",
    entry: `
    fragment CoreCodeBlockFragment on CoreCode {
      attributes {
        content
        cssClassName
      }
    }
  `,
  },
};

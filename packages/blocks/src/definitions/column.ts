import type { BlockDefinition } from "../types";

export const columnDefinition: BlockDefinition = {
  type: "CoreColumn",
  aliases: ["CoreColumn"],
  fragment: {
    key: "ColumnBlockFragment",
    entry: `
    fragment ColumnBlockFragment on CoreColumn {
      attributes {
        cssClassName
        width
        style
        verticalAlignment
      }
    }
  `,
  },
};

import type { BlockDefinition } from "../types";

export const tableDefinition: BlockDefinition = {
  type: "CoreTable",
  aliases: ["CoreTable"],
  commentable: true,
  fragment: {
    key: "TableBlockFragment",
    entry: `
    fragment TableBlockFragment on CoreTable {
      attributes {
        caption
        align
        head {
          cells {
            align
            content
            colspan
            rowspan
            scope
            tag
          }
        }
        foot {
          cells {
            align
            colspan
            content
            rowspan
            scope
            tag
          }
        }
        fontSize
        fontFamily
        className
        body {
          cells {
            align
            colspan
            content
            scope
            rowspan
            tag
          }
        }
        backgroundColor
        align
      }
    }
  `,
  },
};

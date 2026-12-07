import type { BlockDefinition } from "../types";

export const columnsDefinition: BlockDefinition = {
  type: "CoreColumns",
  aliases: ["CoreColumns"],
  fragment: {
    key: "ColumnsBlockFragment",
    entry: `
    fragment ColumnsBlockFragment on CoreColumns {
      attributes {
        cssClassName
        isStackedOnMobile
        verticalAlignment
        style
      }
    }
  `,
  },
};

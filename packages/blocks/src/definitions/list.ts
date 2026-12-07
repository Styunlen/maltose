import type { BlockDefinition } from "../types";

export const listDefinition: BlockDefinition = {
  type: "CoreList",
  aliases: ["CoreList"],
  fragment: {
    key: "ListBlockFragment",
    entry: `
    fragment ListBlockFragment on CoreList {
      attributes {
        cssClassName
        ordered
        values
        reversed
        start
        type
      }
    }
  `,
  },
};

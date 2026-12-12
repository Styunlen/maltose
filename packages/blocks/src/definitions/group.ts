import type { BlockDefinition } from "../types";

export const groupDefinition: BlockDefinition = {
  type: "CoreGroup",
  aliases: ["CoreGroup"],
  fragment: {
    key: "GroupBlockFragment",
    entry: `
    fragment GroupBlockFragment on CoreGroup {
      attributes {
        cssClassName
        tagName
        layout
        style
      }
    }
  `,
  },
};

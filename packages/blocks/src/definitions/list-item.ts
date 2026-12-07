import type { BlockDefinition } from "../types";

export const listItemDefinition: BlockDefinition = {
  type: "CoreListItem",
  aliases: ["CoreListItem"],
  commentable: true,
  inlineTail: true,
  fragment: {
    key: "ListItemBlockFragment",
    entry: `
    fragment ListItemBlockFragment on CoreListItem {
      attributes {
        content
      }
    }
  `,
  },
};

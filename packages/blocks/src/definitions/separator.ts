import type { BlockDefinition } from "../types";

export const separatorDefinition: BlockDefinition = {
  type: "CoreSeparator",
  aliases: ["CoreSeparator"],
  fragment: {
    key: "SeparatorBlockFragment",
    entry: `
    fragment SeparatorBlockFragment on CoreSeparator {
      attributes {
        opacity
        cssClassName
      }
    }
  `,
  },
};

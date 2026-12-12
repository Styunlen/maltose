import type { BlockDefinition } from "../types";

export const headingDefinition: BlockDefinition = {
  type: "CoreHeading",
  aliases: ["CoreHeading"],
  fragment: {
    key: "HeadingBlockFragment",
    entry: `
    fragment HeadingBlockFragment on CoreHeading {
      attributes {
        cssClassName
        content
        level
        align
      }
    }
  `,
  },
};

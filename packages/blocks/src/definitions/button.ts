import type { BlockDefinition } from "../types";

export const buttonDefinition: BlockDefinition = {
  type: "CoreButton",
  aliases: ["CoreButton"],
  fragment: {
    key: "ButtonBlockFragment",
    entry: `
    fragment ButtonBlockFragment on CoreButton {
      attributes {
        text
        url
        linkTarget
        rel
        cssClassName
      }
    }
  `,
  },
};

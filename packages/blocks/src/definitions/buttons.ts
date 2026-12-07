import type { BlockDefinition } from "../types";

export const buttonsDefinition: BlockDefinition = {
  type: "CoreButtons",
  aliases: ["CoreButtons"],
  fragment: {
    key: "ButtonsBlockFragment",
    entry: `
    fragment ButtonsBlockFragment on CoreButtons {
      attributes {
        cssClassName
      }
    }
  `,
  },
};

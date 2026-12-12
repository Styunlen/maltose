import type { BlockDefinition } from "../types";

export const spacerDefinition: BlockDefinition = {
  type: "CoreSpacer",
  aliases: ["CoreSpacer"],
  fragment: {
    key: "SpacerBlockFragment",
    entry: `
    fragment SpacerBlockFragment on CoreSpacer {
      attributes {
        spacerHeight: height
        # Alias to solve conflict with image block height attribute
      }
    }
  `,
  },
};

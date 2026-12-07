import type { BlockDefinition } from "../types";

export const embedDefinition: BlockDefinition = {
  type: "CoreEmbed",
  aliases: ["CoreEmbed"],
  fragment: {
    key: "EmbedBlockFragment",
    entry: `
    fragment EmbedBlockFragment on CoreEmbed {
      attributes {
        url
        type
        providerNameSlug
        caption
        allowResponsive
      }
    }
  `,
  },
};

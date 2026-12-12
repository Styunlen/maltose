import type { BlockDefinition } from "../types";

export const imageDefinition: BlockDefinition = {
  type: "CoreImage",
  aliases: ["CoreImage"],
  commentable: true,
  fragment: {
    key: "ImageBlockFragment",
    entry: `
    fragment ImageBlockFragment on CoreImage {
      attributes {
        cssClassName
        url
        alt
        caption
        href
        width
        height
        sizeSlug
        id
      }
    }
  `,
  },
};

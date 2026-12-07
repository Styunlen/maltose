import type { BlockDefinition } from "../types";

export const videoDefinition: BlockDefinition = {
  type: "CoreVideo",
  aliases: ["CoreVideo"],
  fragment: {
    key: "VideoBlockFragment",
    entry: `
    fragment VideoBlockFragment on CoreVideo {
      attributes {
        src
        id
        poster
        caption
        autoplay
        loop
        muted
        controls
        preload
        playsInline
      }
    }
  `,
  },
};

import type { BlockDefinition } from "../types";

export const fileDefinition: BlockDefinition = {
  type: "CoreFile",
  aliases: ["CoreFile"],
  fragment: {
    key: "FileBlockFragment",
    entry: `
    fragment FileBlockFragment on CoreFile {
      attributes {
        id
        href
        fileName
        textLinkHref
        textLinkTarget
        showDownloadButton
        downloadButtonText
      }
    }
  `,
  },
};

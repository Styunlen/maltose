import { describe, expect, it } from "vitest";
import { customEmojiLookup, resolveReactionVisual } from "./reaction-packs";
import { normalizeReactionKeys } from "./reaction-history";
import { normalizeFavoriteKeys } from "./reaction-favorites";
import type { ReactionEmojiPack } from "./reactions";

const packs: ReactionEmojiPack[] = [
  {
    id: 1,
    name: "日常",
    sortOrder: 0,
    emojis: [
      {
        id: 10,
        packId: 1,
        packName: "日常",
        key: "custom:cat_ok",
        emojiKey: "cat_ok",
        name: "猫猫点赞",
        keywords: "cat good",
        url: "https://example.test/cat.png",
        enabled: true,
        sortOrder: 0,
      },
    ],
  },
];

describe("reaction packs visual helpers", () => {
  it("builds a lookup keyed by full reaction key", () => {
    const map = customEmojiLookup(packs);
    expect(map.get("custom:cat_ok")?.name).toBe("猫猫点赞");
    expect(map.get("custom:cat_ok")?.url).toBe(
      "https://example.test/cat.png",
    );
  });

  it("resolves unicode, embedded metadata and catalog lookups", () => {
    expect(resolveReactionVisual("unicode:👍")).toMatchObject({
      kind: "unicode",
      text: "👍",
      url: "",
    });
    expect(
      resolveReactionVisual("custom:cat_ok", {
        id: 10,
        key: "custom:cat_ok",
        name: "内联名",
        url: "/inline.png",
      }),
    ).toMatchObject({ kind: "custom", name: "内联名", url: "/inline.png" });
    const map = customEmojiLookup(packs);
    expect(resolveReactionVisual("custom:cat_ok", null, map)).toMatchObject({
      kind: "custom",
      name: "猫猫点赞",
      url: "https://example.test/cat.png",
    });
    expect(resolveReactionVisual("custom:missing", null, map)).toMatchObject({
      kind: "custom",
      name: "自定义表情",
      url: "",
    });
  });

  it("normalizes recent/favorite lists", () => {
    const keys = [
      "unicode:👍",
      "bad",
      "custom:cat_ok",
      "unicode:👍",
      "custom:Bad!Key",
      "unicode:❤️",
    ];
    expect(normalizeReactionKeys(keys, 3)).toEqual([
      "unicode:👍",
      "custom:cat_ok",
      "unicode:❤️",
    ]);
    expect(normalizeFavoriteKeys(keys)).toEqual([
      "unicode:👍",
      "custom:cat_ok",
      "unicode:❤️",
    ]);
  });
});

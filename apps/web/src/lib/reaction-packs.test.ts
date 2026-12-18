import { describe, expect, it } from "vitest";
import {
  customEmojiLookup,
  normalizePickerScale,
  packEmojiScaleLookup,
  PICKER_SCALE_DEFAULT,
  PICKER_SCALE_MAX,
  PICKER_SCALE_MIN,
  resolveReactionVisual,
} from "./reaction-packs";
import { normalizeReactionKeys } from "./reaction-history";
import { normalizeFavoriteKeys } from "./reaction-favorites";
import type { ReactionEmojiPack } from "@/api/shared/reactions";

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

  it("normalizes per-pack picker scales and builds the scale lookup", () => {
    expect(PICKER_SCALE_DEFAULT).toBe(100);
    expect(normalizePickerScale(undefined)).toBe(100);
    expect(normalizePickerScale(null)).toBe(100);
    expect(normalizePickerScale("bad")).toBe(100);
    expect(normalizePickerScale(120)).toBe(120);
    expect(normalizePickerScale("140")).toBe(140);
    expect(normalizePickerScale(128.6)).toBe(129);
    expect(normalizePickerScale(PICKER_SCALE_MIN - 1)).toBe(80);
    expect(normalizePickerScale(PICKER_SCALE_MAX + 10)).toBe(200);
    const lookup = packEmojiScaleLookup([
      { ...packs[0], pickerScale: 150 },
      {
        id: 2,
        name: "摸鱼",
        sortOrder: 1,
        pickerScale: 999,
        emojis: [
          {
            ...packs[0].emojis[0],
            id: 11,
            key: "custom:fish",
            emojiKey: "fish",
          },
        ],
      },
    ]);
    expect(lookup.get("custom:cat_ok")).toBe(1.5);
    expect(lookup.get("custom:fish")).toBe(2);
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

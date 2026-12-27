import { describe, expect, it } from "vitest";
import {
  customEmojiLookup,
  normalizePickerScale,
  normalizePickerSizePx,
  packEmojiSizingLookup,
  PICKER_SCALE_DEFAULT,
  PICKER_SCALE_MAX,
  PICKER_SCALE_MIN,
  PICKER_SIZE_PX_MAX,
  PICKER_SIZE_PX_MIN,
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
        originalUrl: "https://example.test/cat-original.png",
        enabled: true,
        sortOrder: 0,
      },
    ],
  },
];

describe("reaction packs visual helpers", () => {
  it("builds a lookup keyed by full reaction key with original url", () => {
    const map = customEmojiLookup(packs);
    expect(map.get("custom:cat_ok")?.name).toBe("猫猫点赞");
    expect(map.get("custom:cat_ok")?.url).toBe(
      "https://example.test/cat.png",
    );
    expect(map.get("custom:cat_ok")?.originalUrl).toBe(
      "https://example.test/cat-original.png",
    );
  });

  it("resolves unicode, embedded metadata and catalog lookups", () => {
    expect(resolveReactionVisual("unicode:👍")).toMatchObject({
      kind: "unicode",
      text: "👍",
      url: "",
      originalUrl: "",
    });
    expect(
      resolveReactionVisual("custom:cat_ok", {
        id: 10,
        key: "custom:cat_ok",
        name: "内联名",
        url: "/inline.png",
      }),
    ).toMatchObject({
      kind: "custom",
      name: "内联名",
      url: "/inline.png",
      originalUrl: "/inline.png",
    });
    const map = customEmojiLookup(packs);
    expect(resolveReactionVisual("custom:cat_ok", null, map)).toMatchObject({
      kind: "custom",
      name: "猫猫点赞",
      url: "https://example.test/cat.png",
      originalUrl: "https://example.test/cat-original.png",
    });
    expect(resolveReactionVisual("custom:missing", null, map)).toMatchObject({
      kind: "custom",
      name: "自定义表情",
      url: "",
      originalUrl: "",
    });
  });

  it("normalizes per-pack picker scales and builds the sizing lookup", () => {
    expect(PICKER_SCALE_DEFAULT).toBe(100);
    expect(normalizePickerScale(undefined)).toBe(100);
    expect(normalizePickerScale(null)).toBe(100);
    expect(normalizePickerScale("bad")).toBe(100);
    expect(normalizePickerScale(120)).toBe(120);
    expect(normalizePickerScale("140")).toBe(140);
    expect(normalizePickerScale(128.6)).toBe(129);
    expect(normalizePickerScale(PICKER_SCALE_MIN - 1)).toBe(80);
    expect(normalizePickerScale(399)).toBe(399);
    expect(normalizePickerScale(PICKER_SCALE_MAX + 10)).toBe(400);
    const lookup = packEmojiSizingLookup([
      { ...packs[0], pickerScale: 150 },
      {
        id: 2,
        name: "摸鱼",
        sortOrder: 1,
        pickerScale: 999,
        pickerSizePx: 64,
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
    expect(lookup.get("custom:cat_ok")).toEqual({ scale: 1.5, sizePx: null });
    expect(lookup.get("custom:fish")).toEqual({ scale: 4, sizePx: 64 });
  });

  it("normalizes optional fixed pixel sizes to 16–200 or null", () => {
    expect(PICKER_SIZE_PX_MIN).toBe(16);
    expect(PICKER_SIZE_PX_MAX).toBe(200);
    expect(normalizePickerSizePx(undefined)).toBeNull();
    expect(normalizePickerSizePx(null)).toBeNull();
    expect(normalizePickerSizePx("")).toBeNull();
    expect(normalizePickerSizePx("bad")).toBeNull();
    expect(normalizePickerSizePx(48)).toBe(48);
    expect(normalizePickerSizePx("64")).toBe(64);
    expect(normalizePickerSizePx(48.6)).toBe(49);
    expect(normalizePickerSizePx(1)).toBe(16);
    expect(normalizePickerSizePx(999)).toBe(200);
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

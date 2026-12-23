import { describe, expect, it } from "vitest";
import { messages, t } from "./discussion";

describe("discussion messages", () => {
  it("contains Chinese and English values for every key", () => {
    expect(Object.keys(messages).length).toBeGreaterThan(0);
    for (const [key, value] of Object.entries(messages)) {
      expect(value, key).toHaveLength(2);
      expect(value[0].trim(), `${key} Chinese`).not.toBe("");
      expect(value[1].trim(), `${key} English`).not.toBe("");
    }
  });

  it("uses dedicated fallback labels for custom emoji names and pack selectors", () => {
    expect(t("reactionCustomEmoji", undefined, "zh")).toBe("自定义表情");
    expect(t("reactionCustomEmoji", undefined, "en")).toBe("Custom emoji");
    expect(t("reactionCustom", undefined, "en")).toBe("Custom");
    expect(t("reactionPackSelectorLabel", undefined, "en")).toBe("Emoji packs");
  });

  it("interpolates variables for an explicitly selected language", () => {
    expect(t("versionMany", { count: 3 }, "en")).toBe("3 versions");
    expect(t("replyTo", { name: "Ada" }, "en")).toBe("Reply to Ada");
    expect(t("versionOne", { count: 1 }, "en")).toBe("1 version");
    expect(t("memberCountMany", { count: 2 }, "en")).toBe("2 members");
    expect(t("versionMany", { count: 3 }, "zh")).toBe("3 个版本");
  });
});

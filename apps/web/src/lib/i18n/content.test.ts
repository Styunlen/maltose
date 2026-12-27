import { describe, expect, it } from "vitest";
import { dictionary, messages } from "./content";

describe("content i18n dictionary", () => {
  it("provides non-empty Chinese and English text for every content key", () => {
    for (const key of Object.keys(dictionary) as Array<keyof typeof dictionary>) {
      expect(messages.t(key, { count: 2, date: "date", title: "title", author: "author", published: "date", days: 3, type: "block", index: 2 }, "zh")).not.toBe("");
      expect(messages.t(key, { count: 2, date: "date", title: "title", author: "author", published: "date", days: 3, type: "block", index: 2 }, "en")).not.toMatch(/[\p{Script=Han}]/u);
    }
  });

  it("interpolates count values", () => {
    expect(messages.t("commentCount", { count: 4 }, "en")).toBe("4 comments");
    expect(messages.t("commentCount", { count: 4 }, "zh")).toBe("4 条评论");
  });

  it("uses singular English forms when the count is one", () => {
    expect(messages.t("commentCountOne", { count: 1 }, "en")).toBe("1 comment");
    expect(messages.t("commentLabelOne", { count: 1 }, "en")).toBe("1 comment");
    expect(messages.t("articleCountOne", { count: 1 }, "en")).toBe("1 post");
    expect(messages.t("viewCountOne", { count: 1 }, "en")).toBe("1 view");
    expect(messages.t("viewCountFullOne", { count: 1 }, "en")).toBe("1 view");
    expect(messages.t("wordCountOne", { count: 1 }, "en")).toBe("1 word");
    expect(messages.t("readingTimeOne", { count: 1 }, "en")).toBe("1 min read");
  });
});

import { describe, expect, it } from "vitest";
import {
  decorationPackName,
  formatLocalizedDate,
  messages,
  t,
  translatedNavLabel,
} from "./chrome";
import { languageRequest } from "../i18n-request";

describe("chrome i18n dictionary", () => {
  it("provides Chinese and English text for every key", () => {
    expect(Object.keys(messages).length).toBeGreaterThan(0);
    for (const [key, pair] of Object.entries(messages)) {
      expect(pair[0], `${key} Chinese`).toBeTruthy();
      expect(pair[1], `${key} English`).toBeTruthy();
    }
  });

  it("localizes day text without shifting the site date", () => {
    expect(
      languageRequest.run({ lang: "en", origin: "https://blog.example" }, () =>
        formatLocalizedDate("2026-11-19T23:30:00"),
      ),
    ).toBe("Nov 19, 2026");
    expect(
      languageRequest.run({ lang: "zh", origin: "https://blog.example" }, () =>
        formatLocalizedDate("2026-11-19T00:10:00"),
      ),
    ).toContain("2026");
  });

  it("interpolates values and resolves the request language", () => {
    expect(t("chrome.viewCommentsCount", { count: 3 }, "zh")).toContain("3");
    expect(t("chrome.maxFps", { fps: 60 }, "en")).toBe("Up to 60 fps");
    expect(
      languageRequest.run(
        { lang: "en", origin: "https://blog.example" },
        () => t("chrome.languageToEnglish"),
      ),
    ).toBe("Switch language to English");
  });
});

describe("decorationPackName", () => {
  it("maps ice-snow to English in English mode", () => {
    expect(
      languageRequest.run({ lang: "en", origin: "https://blog.example" }, () =>
        decorationPackName("ice-snow", "冰雪"),
      ),
    ).toBe("Ice & Snow");
  });

  it("keeps manifest names in Chinese mode and unknown packs in English", () => {
    expect(
      languageRequest.run({ lang: "zh", origin: "https://blog.example" }, () =>
        decorationPackName("ice-snow", "冰雪原稿"),
      ),
    ).toBe("冰雪原稿");
    expect(
      languageRequest.run({ lang: "en", origin: "https://blog.example" }, () =>
        decorationPackName("unknown-pack", "未知装饰"),
      ),
    ).toBe("未知装饰");
    expect(
      languageRequest.run({ lang: "en", origin: "https://blog.example" }, () =>
        decorationPackName(undefined, "No active decoration"),
      ),
    ).toBe("No active decoration");
  });
});

describe("translatedNavLabel", () => {
  const inEnglish = (uri: string, label: string) =>
    languageRequest.run(
      { lang: "en", origin: "https://blog.example" },
      () => translatedNavLabel(uri, label),
    );

  it("translates only matching default Chinese labels on default site paths", () => {
    const defaults: Array<[string, string, string]> = [
      ["/", "首页", "Home"],
      ["/archives", "文章", "Posts"],
      ["/archives/", "文章", "Posts"],
      ["/moments/", "说说", "Moments"],
      ["/search", "搜索", "Search"],
      ["/me/", "我的", "Me"],
      ["/categories", "分类", "Categories"],
      ["/tags", "标签", "Tags"],
      ["/friends/", "友链", "Friends"],
      ["/timeline?page=2", "时间轴", "Timeline"],
      ["/stats#top", "网站统计", "Site stats"],
      ["/stats", "统计", "Site stats"],
      ["/about", "关于", "About"],
    ];
    for (const [uri, label, expected] of defaults) {
      expect(inEnglish(uri, label), `${uri} ${label}`).toBe(expected);
    }
  });

  it("leaves custom labels, custom paths, and zh values untouched", () => {
    expect(inEnglish("/archives/", "我的文章")).toBe("我的文章");
    expect(inEnglish("/custom", "文章")).toBe("文章");
    expect(inEnglish("/friends", "朋友")).toBe("朋友");
    expect(inEnglish("https://example.com/archives", "文章")).toBe("文章");
    expect(inEnglish("/", "首页")).toBe("Home");
    expect(translatedNavLabel("/", "首页")).toBe("首页");
  });
});

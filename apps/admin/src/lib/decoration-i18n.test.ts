// @ts-expect-error vitest is run by the optional workspace test runner, outside app deps.
import { describe, expect, it } from "vitest";
import {
  decorationMessages,
  decorationPackName,
  decorationOptionLabel,
  formatLunarEndpointLabel,
  localizeDecorationError,
} from "./decoration-i18n";
import { setAdminLanguage } from "./i18n";

describe("decoration admin copy", () => {
  it("keeps the original Chinese lunar endpoint wording", () => {
    setAdminLanguage("zh");
    expect(
      formatLunarEndpointLabel({
        month: 1,
        day: 1,
        leap: "common",
        minute: 0,
      }),
    ).toBe("普通月正月1日 00:00");
    expect(
      formatLunarEndpointLabel({
        month: 12,
        day: "last",
        leap: "both",
        minute: 23 * 60 + 59,
      }),
    ).toBe("普通/闰月腊月月末 23:59");
  });

  it("orders the English lunar endpoint naturally", () => {
    setAdminLanguage("en");
    expect(
      formatLunarEndpointLabel({
        month: 1,
        day: 1,
        leap: "common",
        minute: 0,
      }),
    ).toBe("First lunar month, day 1 (Regular month) at 00:00");
    expect(
      formatLunarEndpointLabel({
        month: 12,
        day: "last",
        leap: "both",
        minute: 23 * 60 + 59,
      }),
    ).toBe(
      "Twelfth lunar month, last day of month (Regular or leap month) at 23:59",
    );
  });

  it("switch language for validation errors immediately", () => {
    setAdminLanguage("zh");
    expect(localizeDecorationError("飘雪必须是开关值")).toBe("飘雪必须是开关值");
    setAdminLanguage("en");
    expect(localizeDecorationError("飘雪必须是开关值")).toBe(
      "Falling snow must be a boolean",
    );
    expect(
      localizeDecorationError("每次持续时长必须短于重复间隔，避免规则自身重叠"),
    ).toBe(
      "Each duration must be shorter than the repeat interval to avoid overlapping rules",
    );
  });

  it("keeps English dictionary free of Chinese characters", () => {
    for (const [key, pair] of Object.entries(decorationMessages)) {
      expect(pair[1], key).not.toMatch(/[\u3400-\u9fff（）；，。：！？、]/u);
    }
  });

  it("falls back to manifest copy for unknown packs and options", () => {
    setAdminLanguage("en");
    expect(
      decorationPackName({
        id: "future-pack",
        name: "未来装饰",
        description: "未来装饰介绍",
        version: 1,
        renderer: "future-pack",
        fields: [],
      }),
    ).toBe("未来装饰");
    expect(decorationOptionLabel("ice-snow", "intensity", "future", "未知")).toBe(
      "未知",
    );
  });
});

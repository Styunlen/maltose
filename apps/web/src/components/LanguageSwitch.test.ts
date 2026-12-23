import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import LanguageSwitch from "./LanguageSwitch";
import { languageRequest } from "@/lib/i18n-request";

describe("LanguageSwitch", () => {
  it("shows EN with an accessible English-switch name in Chinese mode", () => {
    const html = languageRequest.run(
      { lang: "zh", origin: "https://blog.example" },
      () => renderToStaticMarkup(React.createElement(LanguageSwitch)),
    );
    expect(html).toContain(">EN</button>");
    expect(html).toContain('aria-label="切换语言为英文"');
  });

  it("shows 中 with an accessible Chinese-switch name in English mode", () => {
    const html = languageRequest.run(
      { lang: "en", origin: "https://blog.example" },
      () => renderToStaticMarkup(React.createElement(LanguageSwitch)),
    );
    expect(html).toContain(">中</button>");
    expect(html).toContain('aria-label="Switch language to Chinese"');
  });
});

import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import AuthProvider from "./AuthProvider";
import MobileChrome from "./MobileChrome";
import SiteHeader from "./SiteHeader";
import { languageRequest } from "@/lib/i18n-request";

const menu = {
  menuItems: {
    nodes: [
      { uri: "/", url: "https://blog.example/", order: 1, label: "首页" },
      { uri: "/archives/", url: "https://blog.example/archives/", order: 2, label: "文章" },
      { uri: "/friends", url: "https://blog.example/friends", order: 3, label: "友链" },
      { uri: "/custom", url: "https://blog.example/custom", order: 4, label: "首页" },
      { uri: "/archives/", url: "https://blog.example/archives/", order: 5, label: "我的文章" },
      { uri: "/timeline", url: "https://blog.example/timeline", order: 4, label: "时间轴" },
    ],
  },
};

function renderEnglish(element: React.ReactElement) {
  return languageRequest.run({ lang: "en", origin: "https://blog.example" }, () =>
    renderToStaticMarkup(React.createElement(AuthProvider, null, element)),
  );
}

describe("desktop and mobile chrome language switch", () => {
  it("renders the target-language switch beside both theme toggles and localizes site chrome", () => {
    const desktop = renderEnglish(React.createElement(SiteHeader, { menu }));
    const mobile = renderEnglish(React.createElement(MobileChrome, { pathname: "/friends" }));

    for (const html of [desktop, mobile]) {
      expect(html).toContain(">中</button>");
      expect(html).toContain('aria-label="Switch language to Chinese"');
    }
    expect(desktop.indexOf('aria-label="Toggle theme"')).toBeLessThan(
      desktop.indexOf('aria-label="Switch language to Chinese"'),
    );
    expect(desktop).toContain('href="/?lang=en"');
    expect(desktop).toContain('href="/friends?lang=en"');
    expect(desktop).toContain(">Home</a>");
    expect(desktop).toContain(">Friends</a>");
    expect(desktop).toContain(">Timeline</a>");
    expect(desktop).toContain(">首页</a>");
    expect(desktop).toContain(">我的文章</a>");
    expect(desktop).toContain(">Posts</a>");
    expect(desktop.match(/>Home<\/a>/g)).toHaveLength(1);

    expect(mobile).toContain('aria-label="Back"');
    expect(mobile).toContain('href="/archives/?lang=en"');
    expect(mobile).toContain(">Moments</span>");
    expect(mobile.indexOf('aria-label="Toggle theme"')).toBeLessThan(
      mobile.indexOf('aria-label="Switch language to Chinese"'),
    );
    expect(mobile).toContain('aria-label="Bottom navigation"');
  });

  it("keeps zh pages unprefixed and offers EN as the target", () => {
    const desktop = languageRequest.run({ lang: "zh", origin: "https://blog.example" }, () =>
      renderToStaticMarkup(React.createElement(AuthProvider, null, React.createElement(SiteHeader, { menu }))),
    );
    expect(desktop).toContain(">EN</button>");
    expect(desktop).toContain('aria-label="切换语言为英文"');
    expect(desktop).toContain('href="/archives/"');
    expect(desktop).not.toContain("lang=en");
    expect(desktop).toContain(">文章</a>");
  });
});

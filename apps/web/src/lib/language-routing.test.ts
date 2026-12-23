import { describe, expect, it } from "vitest";
import { createI18n, languageCookie, readLanguageCookie, type UiLang } from "@maltose/shared";
import { getLang, localizedHref, messages, t } from "./i18n";
import { languageRequest } from "./i18n-request";
import { languageUrl, pageHref, privateLanguageResponse, resolveLanguage } from "./language-routing";
import { formatCommentTime, formatPostRelative, formatRelativeTime, localizedDayLabel } from "./relative-time";

const origin = "https://blog.example";
const resolve = (path: string, cookie?: string, method = "GET") =>
  resolveLanguage(new URL(path, origin), cookie, method);

describe("language negotiation", () => {
  it("prefers an explicit choice over the host cookie, otherwise defaults to Chinese", () => {
    expect(resolve("/")).toMatchObject({ lang: "zh", redirect: false, remember: false, privateResponse: false });
    expect(resolve("/?lang=zh", "en")).toMatchObject({ lang: "zh", redirect: false, remember: true, privateResponse: true });
    expect(resolve("/?lang=en", "zh")).toMatchObject({ lang: "en", redirect: false, remember: true, privateResponse: true });
    expect(resolve("/?lang=en", "en").remember).toBe(false);
    expect(resolve("/?lang=fr", "de").lang).toBe("zh");
    expect(resolve("/?lang=fr", "en")).toMatchObject({ lang: "en", redirect: true, remember: false });
    expect(resolve("/?lang=en", "zh", "HEAD").remember).toBe(false);
    expect(resolve("/search", "en", "POST").redirect).toBe(false);
  });

  it.each(["/", "/archives/post-38.html", "/moments/post-5.html", "/page/2", "/登录"])(
    "only redirects a page once: %s", (path) => {
      expect(resolve(path, "en", "HEAD")).toMatchObject({ redirect: true, privateResponse: true });
      const url = languageUrl(new URL(path, origin), "en");
      expect(resolve(url.href, "en").redirect).toBe(false);
    },
  );

  it.each(["/api", "/api/health", "/api/events/stream", "/api/auth/callback", "/auth/callback",
    "/_astro/bundle.js", "/_image", "/wp-admin/", "/wp-json/maltose", "/download/file.pdf", "/robots.txt", "/video.mp4"])(
    "leaves non-pages alone: %s", (path) => {
      expect(resolve(path + "?lang=en", "en")).toMatchObject({ page: false, redirect: false, remember: false, privateResponse: false });
      expect(pageHref(path, "en", origin)).toBe(path);
    },
  );

  it("keeps the same path, filters, repeated values, preview token and anchor", () => {
    const url = new URL("/search?q=a%26b&tag=a&tag=b&maltose_customize_preview=abc#comment-28", origin);
    const en = languageUrl(url, "en");
    expect(en.searchParams.get("lang")).toBe("en");
    expect(languageUrl(en, "zh").href).toBe(url.href);
    expect(pageHref("/search?q=two%20words#results", "en", origin)).toBe("/search?q=two%20words&lang=en#results");
    expect(pageHref(`${origin}/archives/`, "en", origin)).toBe(`${origin}/archives/?lang=en`);
    for (const href of ["#title", "mailto:name@example.com", "//other.example/page", "https://other.example/", "/?lang=zh"]) {
      expect(pageHref(href, "en", origin)).toBe(href);
    }
  });

  it("shares the preference only on this host", () => {
    expect(readLanguageCookie("x_maltose_lang=en; maltose_lang=zh")).toBe("zh");
    expect(readLanguageCookie("maltose_lang=en-US")).toBeUndefined();
    expect(readLanguageCookie("a=b; maltose_lang=en; c=d")).toBe("en");
    expect(languageCookie("en", true)).toMatch(/Path=\/; Max-Age=\d+; SameSite=Lax; Secure$/);
    expect(languageCookie("zh", false)).not.toMatch(/domain|secure/i);
    expect(languageCookie("en", true)).not.toMatch(/domain/i);
  });

  it("keeps the response streaming and preserves preview and vary headers", async () => {
    const source = new Response("draft", {
      headers: { Vary: "Accept-Encoding, Origin", "Cache-Control": "public", "X-Robots-Tag": "noindex" },
    });
    const result = privateLanguageResponse(privateLanguageResponse(source));
    expect(result.headers.get("vary")).toBe("Accept-Encoding, Origin, Cookie");
    expect(result.headers.get("cache-control")).toBe("private, no-store");
    expect(result.headers.get("x-robots-tag")).toBe("noindex");
    expect(result.body).toBe(source.body);
    expect(await result.text()).toBe("draft");
    const redirect = privateLanguageResponse(Response.redirect(`${origin}/?lang=en`, 302));
    expect(redirect.status).toBe(302);
    expect(redirect.headers.get("location")).toBe(`${origin}/?lang=en`);
  });
});

describe("localized rendering", () => {
  it("retains site-time cutoffs, calendar labels and absolute dates", () => {
    languageRequest.run({ lang: "en", origin }, () => {
      const now = new Date("2026-12-23T04:00:00Z");
      expect(formatPostRelative("2026-12-23T11:00:00", now)).toBe("1 hour ago");
      expect(formatCommentTime({ dateGmt: "2026-12-22T03:00:00" }, now).display).toMatch(/^Yesterday at \d\d:\d\d$/);
      expect(localizedDayLabel("今天")).toBe("Today");
      expect(localizedDayLabel("4 天前")).toBe("4 days ago");
      expect(localizedDayLabel("2025-06-30")).toBe("2025-06-30");
    });
  });
  it("supports literal substitutions, explicit overrides and a Chinese fallback", () => {
    const translate = createI18n({ status: ["{name} {n}", "{n} by {name}"], fallback: ["原文", ""] }, () => "en");
    expect(translate("status", { name: "$&", n: 0 })).toBe("0 by $&");
    expect(translate("status", { n: 4 }, "zh")).toBe("{name} 4");
    expect(translate("fallback")).toBe("原文");
    expect(t("changelog.title", undefined, "en")).toBe(messages["changelog.title"][1]);
  });

  it("isolates concurrent async renders, including links and relative dates", async () => {
    const render = (lang: UiLang) => languageRequest.run({ lang, origin }, async () => {
      await Promise.resolve();
      return [
        getLang(), t("common.close"), localizedHref("/me"),
        formatRelativeTime(new Date(0), new Date(60_000)),
        formatRelativeTime(new Date(0), new Date(120_000)),
      ];
    });
    expect(await Promise.all([render("en"), render("zh")])).toEqual([
      ["en", "Close", "/me?lang=en", "1 minute ago", "2 minutes ago"],
      ["zh", "关闭", "/me", "1 分钟前", "2 分钟前"],
    ]);
    expect(getLang()).toBe("zh");
  });
});

import { createI18n, languageCookie, type Messages, type UiLang } from "@maltose/shared";
import { languageUrl, pageHref } from "./language-routing";

export type { UiLang } from "@maltose/shared";

// Vite removes this branch from browser builds. Do not use a process-wide
// current language: multiple visitors can be rendering the same island at once.
const request = import.meta.env?.SSR ? (await import("./i18n-request")).languageRequest : null;

export function getLang(): UiLang {
  if (request) return request.getStore()?.lang ?? "zh";
  return typeof document !== "undefined" && document.documentElement.lang === "en" ? "en" : "zh";
}

export function defineMessages<const M extends Messages>(messages: M) {
  return createI18n(messages, getLang);
}

export function localizedHref(href: string): string {
  const origin = request ? request.getStore()?.origin : globalThis.location?.origin;
  return origin ? pageHref(href, getLang(), origin) : href;
}

export function switchLanguage(lang: UiLang): void {
  const target = languageUrl(new URL(location.href), lang);
  document.cookie = languageCookie(lang, target.protocol === "https:");
  // A language switch must also recreate client-only and persistent islands.
  location.assign(target.href);
}

export const messages = {
  "common.loading": ["加载中…", "Loading…"],
  "common.close": ["关闭", "Close"],
  "common.cancel": ["取消", "Cancel"],
  "common.retry": ["重试", "Retry"],
  "common.more": ["更多", "More"],
  "common.notFound": ["未找到页面", "Page not found"],
  "common.notFoundHint": ["未找到所请求的内容。", "The requested content could not be found."],

  "home.categoryAll": ["全部", "All"],
  "home.categoryNavLabel": ["文章分类", "Post categories"],
  "home.categoryDirectory": ["目录", "Categories"],
  "home.categorySheetTitle": ["文章目录", "Post categories"],
  "home.categoryEmpty": ["暂无分类", "No categories yet"],

  "reactions.add": ["添加表情", "Add a reaction"],
  "reactions.barLabel": ["表情回应", "Reactions"],
  "reactions.count": ["{emoji}，{count} 个回应", "{emoji} · Reactions: {count}"],
  "reactions.more": ["更多表情", "More emoji"],
  "reactions.moreShort": ["更多", "More"],
  "reactions.pickerTitle": ["选择表情", "Choose an emoji"],
  "reactions.pickerSearch": ["搜索表情", "Search emoji"],
  "reactions.recent": ["最近", "Recent"],
  "reactions.all": ["全部", "All"],
  "reactions.builtin": ["表情", "Emoji"],
  "reactions.custom": ["自定义", "Custom"],
  "reactions.packSelectorLabel": ["表情包", "Emoji packs"],
  "reactions.packEmojiCount": ["{count} 个表情", "{count} emoji"],
  "reactions.customEmpty": ["还没有可用的自定义表情", "No custom emoji available"],
  "reactions.favorites": ["收藏", "Favorites"],
  "reactions.favoriteAdd": ["收藏", "Add to favorites"],
  "reactions.favoriteRemove": ["取消收藏", "Remove from favorites"],
  "reactions.viewOriginal": ["查看原图", "View original"],
  "reactions.originalTitle": ["{name} 原图", "{name} · Original"],
  "reactions.longPressHint": ["长按表情查看原图", "Press and hold an emoji to view the original"],
  "reactions.recentEmpty": ["还没有最近使用的表情", "No recent emoji"],
  "reactions.favoritesEmpty": ["还没有收藏表情", "No favorites yet"],
  "reactions.noResults": ["没有匹配的表情", "No matching emoji"],
  "reactions.toggleFailed": ["表情操作失败，请稍后重试", "Could not update your reaction. Try again later."],
  "reactions.loadFailed": ["表情加载失败", "Could not load emoji"],

  "comments.newCount": ["{count} 条新评论，点击查看", "View new comments ({count})"],
  "comments.newOne": ["有 1 条新评论，点击查看", "View 1 new comment"],
  "comments.newMany": ["有 {count} 条新评论，点击查看", "View {count} new comments"],
  "comments.paragraph": ["评论这段", "Comment on this paragraph"],
  "comments.paragraphCount": ["评论这段（{count} 条）", "Comment on this paragraph ({count})"],

  "dev.siteNotice": ["这里是开发站点", "Development site"],
  "dev.inProgressTitle": ["正在开发的功能", "Work in progress"],
  "dev.inProgressEmpty": ["暂无正在开发的功能", "Nothing in progress right now"],
  "changelog.entry": ["版本日志", "Changelog"],
  "changelog.title": ["版本日志", "Changelog"],
  "changelog.kicker": ["Changelog", "Releases"],
  "changelog.viewAll": ["查看全部", "View all"],
  "changelog.empty": ["暂无版本日志", "No releases yet"],
  "changelog.pageDescription": ["主题版本更新记录", "Theme release history"],
  "changelog.settingsTitle": ["关于", "About"],
  "changelog.settingsDescription": ["查看主题版本更新记录。", "See what changed in each release."],
  "maintenance.title": ["站点维护中", "Site maintenance"],
  "maintenance.message": ["当前站点正在维护中，请稍后再来访问。", "This site is under maintenance. Please check back later."],
  "auth.expired": ["登录已失效，请重新登录", "Your session has expired. Please sign in again."],
  "auth.expiredHint": ["登录状态已过期，请重新登录后继续操作", "Sign in again to continue."],
} as const;

export type TranslationKey = keyof typeof messages;
export const t = defineMessages(messages);

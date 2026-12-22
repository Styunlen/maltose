/**
 * UI copy dictionary (P1 skeleton).
 *
 * The public site defaults to Chinese. P3 adds `?lang=en` + cookie and fills
 * the `en` dictionary; new P1 components should read strings from here instead
 * of hardcoding mixed Chinese/English.
 */

export type UiLang = "zh" | "en";

const zh = {
  "common.loading": "加载中…",
  "common.close": "关闭",
  "common.cancel": "取消",
  "common.retry": "重试",
  "common.more": "更多",

  "home.categoryAll": "全部",
  "home.categoryNavLabel": "文章分类",
  "home.categoryDirectory": "目录",
  "home.categorySheetTitle": "文章目录",
  "home.categoryEmpty": "暂无分类",

  "reactions.add": "添加表情",
  "reactions.barLabel": "表情回应",
  "reactions.count": "{emoji}，{count} 个回应",
  "reactions.more": "更多表情",
  "reactions.moreShort": "更多",
  "reactions.pickerTitle": "选择表情",
  "reactions.pickerSearch": "搜索表情",
  "reactions.recent": "最近",
  "reactions.all": "全部",
  "reactions.builtin": "表情",
  "reactions.custom": "自定义",
  "reactions.packSelectorLabel": "表情包",
  "reactions.packEmojiCount": "{count} 个表情",
  "reactions.customEmpty": "还没有可用的自定义表情",
  "reactions.favorites": "收藏",
  "reactions.favoriteAdd": "收藏",
  "reactions.favoriteRemove": "取消收藏",
  "reactions.viewOriginal": "查看原图",
  "reactions.originalTitle": "{name} 原图",
  "reactions.longPressHint": "长按表情查看原图",
  "reactions.recentEmpty": "还没有最近使用的表情",
  "reactions.favoritesEmpty": "还没有收藏表情",
  "reactions.noResults": "没有匹配的表情",
  "reactions.toggleFailed": "表情操作失败，请稍后重试",
  "reactions.loadFailed": "表情加载失败",

  "comments.newCount": "{count} 条新评论，点击查看",
  "comments.newOne": "有 1 条新评论，点击查看",
  "comments.newMany": "有 {count} 条新评论，点击查看",

  "dev.siteNotice": "这里是开发站点",
  "dev.inProgressTitle": "正在开发的功能",
  "dev.inProgressEmpty": "暂无正在开发的功能",

  "changelog.entry": "版本日志",
  "changelog.title": "版本日志",
  "changelog.kicker": "Changelog",
  "changelog.viewAll": "查看全部",
  "changelog.empty": "暂无版本日志",
  "changelog.pageDescription": "主题版本更新记录",
  "changelog.settingsTitle": "关于",
  "changelog.settingsDescription": "查看主题版本更新记录。",
} as const;

export type CopyKey = keyof typeof zh;

const dictionaries: Record<UiLang, Partial<Record<CopyKey, string>>> = {
  zh,
  // English dictionary lands with the P3 `?lang=en` switch.
  en: {},
};

export function t(
  key: CopyKey,
  vars?: Record<string, string | number>,
  lang: UiLang = "zh",
): string {
  const template = dictionaries[lang]?.[key] ?? zh[key] ?? key;
  if (!vars) return template;
  return template.replace(/\{(\w+)\}/g, (match, name: string) =>
    name in vars ? String(vars[name]) : match,
  );
}

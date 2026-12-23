import { defineMessages, getLang } from "@/lib/i18n";

export const messages = {
  "chrome.home": ["首页", "Home"],
  "chrome.navigation": ["导航", "Navigation"],
  "chrome.articles": ["文章", "Posts"],
  "chrome.moments": ["说说", "Moments"],
  "chrome.friends": ["友链", "Friends"],
  "chrome.timeline": ["时间轴", "Timeline"],
  "chrome.stats": ["网站统计", "Site stats"],
  "chrome.search": ["搜索", "Search"],
  "chrome.me": ["我的", "Me"],
  "chrome.categories": ["分类", "Categories"],
  "chrome.tags": ["标签", "Tags"],
  "chrome.back": ["返回", "Back"],
  "chrome.bottomNav": ["底部导航", "Bottom navigation"],
  "chrome.skipSplash": ["跳过开屏", "Skip intro"],
  "chrome.splashHint": ["轻触任意位置跳过", "Tap anywhere to skip"],
  "chrome.slogan": ["严于律己，宽以待人，\n深自警省，讷言敏行", "Be strict with yourself, kind to others; reflect deeply, speak modestly, act decisively."],
  "chrome.openSearch": ["搜索", "Search"],
  "chrome.openRightRail": ["展开右侧栏", "Open right sidebar"],
  "chrome.rightRail": ["右侧栏", "Right sidebar"],
  "chrome.languageToEnglish": ["切换语言为英文", "Switch language to English"],
  "chrome.languageToChinese": ["切换语言为中文", "Switch language to Chinese"],
  "chrome.themeToLight": ["切换到浅色模式", "Switch to light mode"],
  "chrome.themeToDark": ["切换到深色模式", "Switch to dark mode"],
  "chrome.themeLight": ["浅色模式", "Light mode"],
  "chrome.themeDark": ["深色模式", "Dark mode"],
  "chrome.theme": ["切换主题", "Toggle theme"],
  "chrome.settingsOpen": ["打开设置", "Open settings"],
  "chrome.settings": ["设置", "Settings"],
  "chrome.closeSettings": ["关闭设置", "Close settings"],
  "chrome.tools": ["工具", "Tools"],
  "chrome.rss": ["RSS 订阅", "RSS feed"],
  "chrome.aboutMe": ["关于我", "About me"],
  "chrome.about": ["关于", "About"],
  "chrome.announcementShort": ["公告", "Announcement"],
  "chrome.login": ["登录", "Sign in"],
  "chrome.loginHint": ["点击登录你的账号", "Sign in to your account"],
  "chrome.registerPrompt": ["还没有账号？注册", "No account yet? Sign up"],
  "chrome.myComments": ["我的评论", "My comments"],
  "chrome.profile": ["个人资料", "Profile"],
  "chrome.wpChecking": ["检查中…", "Checking…"],
  "chrome.wpConnected": ["✓ WordPress 已连接", "✓ WordPress connected"],
  "chrome.wpConnect": ["连接 WordPress 账号", "Connect WordPress account"],
  "chrome.logout": ["退出登录", "Sign out"],
  "chrome.calendar": ["日历", "Calendar"],
  "chrome.activity": ["动态", "Activity"],
  "chrome.latestPosts": ["最新文章", "Latest posts"],
  "chrome.latestComments": ["最新评论", "Latest comments"],
  "chrome.postCategories": ["文章分类", "Categories"],
  "chrome.postArchive": ["文章归档", "Archives"],
  "chrome.selectMonth": ["选择月份", "Select month"],
  "chrome.tagCloud": ["标签云", "Tag cloud"],
  "chrome.viewCommentsCount": ["查看评论（{count}）", "View comments ({count})"],
  "chrome.postCount": ["文章", "Posts"],
  "chrome.categoryCount": ["分类", "Categories"],
  "chrome.tagCount": ["标签", "Tags"],
  "chrome.commentCountLabel": ["评论", "Comments"],
  "chrome.siteStats": ["网站统计", "Site stats"],
  "chrome.settingsDescription": ["调整站点界面偏好。阅读设置也会同步到文章页的浮动工具栏。", "Adjust site preferences. Reading settings are also available from the floating toolbar on posts."],
  "chrome.reading": ["阅读", "Reading"],
  "chrome.readingDescription": ["字体、滤镜、圆角与主题色对所有页面生效；阅读进度只在文章页显示。", "Font, filters, corners, and accent color apply across the site; reading progress appears on posts."],
  "chrome.display": ["显示", "Display"],
  "chrome.displayDescription": ["控制首页的视觉特效与页面角落的 Minecraft 皮肤看板娘。", "Control homepage effects and the Minecraft skin viewer in the page corner."],
  "chrome.homeEffects": ["首页视觉特效", "Homepage visual effects"],
  "chrome.homeEffectsDescription": ["控制首页欢迎层与品牌 Banner 的光束、点阵和装饰动画。默认开启，系统减弱动效时会自动降低效果。", "Control beams, dots, and decorative motion in the homepage introduction. Enabled by default and reduced automatically when motion is reduced."],
  "chrome.mcViewer": ["MC 看板娘", "Minecraft skin viewer"],
  "chrome.mcViewerDescription": ["关闭后不会加载 3D 皮肤查看器，下一次打开网站也会保持关闭。", "When off, the 3D skin viewer is not loaded and stays off on your next visit."],
  "chrome.showMcViewer": ["显示 MC 看板娘", "Show Minecraft skin viewer"],
  "chrome.enableEffects": ["启用首页视觉特效", "Enable homepage visual effects"],
  "chrome.close": ["关闭", "Close"],
  "chrome.announcement": ["站点公告", "Announcements"],
  "chrome.pinned": ["置顶", "Pinned"],
  "chrome.externalTitle": ["即将离开本站", "Leaving this site"],
  "chrome.externalMessage": ["您即将访问外部网站：", "You are about to visit an external website:"],
  "chrome.externalWarning": ["请注意信息安全，谨慎操作。", "For your security, make sure you trust this website."],
  "chrome.continue": ["继续访问", "Continue"],
  "chrome.cancel": ["取消", "Cancel"],
  "chrome.confirm": ["确定", "Confirm"],
  "chrome.commentError": ["评论区加载出错了，刷新页面重试", "Could not load comments. Refresh the page to try again."],
  "chrome.nightMode": ["夜间模式", "Dark mode"],
  "chrome.dark": ["深", "Dark"],
  "chrome.light": ["浅", "Light"],
  "chrome.darkColor": ["深色", "Dark"],
  "chrome.lightColor": ["浅色", "Light"],
  "chrome.font": ["字体", "Font"],
  "chrome.sans": ["无衬线", "Sans serif"],
  "chrome.serif": ["衬线", "Serif"],
  "chrome.shadow": ["阴影", "Shadow"],
  "chrome.filter": ["滤镜", "Filter"],
  "chrome.radius": ["圆角", "Corner radius"],
  "chrome.accent": ["主题色", "Accent color"],
  "chrome.foregroundAuto": ["前景自动：{color}字", "Text color: {color}"],
  "chrome.black": ["黑", "black"],
  "chrome.white": ["白", "white"],
  "chrome.seasonalActive": ["本次节日配色生效中；新选择的个人色将在本次装饰结束后生效。", "Seasonal colors are active. Your new accent color will take effect after this decoration ends."],
  "chrome.seasonal": ["节日装饰", "Seasonal decoration"],
  "chrome.decorationIceSnow": ["冰雪", "Ice & Snow"],
  "chrome.thisDisplayOnly": ["仅本次展示", "This display only"],
  "chrome.decorationPreference": ["节日装饰偏好", "Seasonal decoration preference"],
  "chrome.followSite": ["跟随站点", "Follow site"],
  "chrome.staticOnly": ["仅静态", "Static only"],
  "chrome.off": ["关闭", "Off"],
  "chrome.sunset": ["日落", "Sunset"],
  "chrome.darken": ["暗化", "Dim"],
  "chrome.grayscale": ["灰度", "Grayscale"],
  "chrome.decorationHint": ["只记到本次展示结束；下一轮开始会重新跟随站点。仅静态会停下飘雪，保留积雪和配色；关闭会退出本次全部节日装饰。", "Your choice lasts until this display ends; the next one follows the site again. Static only stops snowfall but keeps snow and colors. Off exits all seasonal effects."],
  "chrome.previewNotSaved": ["（预览模式不会保存访客偏好）", "(Visitor preferences are not saved in preview mode.)"],
  "chrome.scrollFps": ["滚动帧率上限", "Scroll frame-rate limit"],
  "chrome.followRefresh": ["跟随屏幕刷新率", "Match display refresh rate"],
  "chrome.maxFps": ["最高 {fps}fps", "Up to {fps} fps"],
  "chrome.reset": ["恢复默认", "Reset to defaults"],
  "chrome.readingContents": ["文章目录", "Contents"],
  "chrome.contentsShort": ["目录", "Contents"],
  "chrome.viewComments": ["查看评论", "View comments"],
  "chrome.commentsShort": ["评论", "Comments"],
  "chrome.readingSettings": ["阅读设置", "Reading settings"],
  "chrome.top": ["回到顶部", "Back to top"],
  "chrome.readingProgress": ["阅读进度", "Reading progress"],
  "chrome.returnReadingPosition": ["返回阅读位置", "Return to reading position"],
  "chrome.returnReading": ["返回阅读", "Resume reading"],
  "chrome.closeContents": ["关闭目录", "Close contents"],
  "chrome.noContents": ["暂无目录", "No contents"],
  "chrome.closeReadingSettings": ["关闭阅读设置", "Close reading settings"],
  "chrome.previewDev": ["开发站试运行", "Development preview"],
  "chrome.previewProduction": ["正式站草稿", "Production draft"],
  "chrome.noDecoration": ["无生效装饰", "No active decoration"],
  "chrome.preview": ["预览", "Preview"],
  "chrome.simulatedTime": ["模拟时间", "Simulated time"],
  "chrome.currentTime": ["当前时间", "Current time"],
  "chrome.forcedPack": ["指定装饰包", "Selected decoration pack"],
  "chrome.draftOnly": ["仅草稿，不影响访客", "Draft only; visitors are not affected"],
  "chrome.previewUnavailable": ["预览不可用", "Preview unavailable"],
  "chrome.previewExpired": ["预览草稿已过期，请返回后台重新生成预览。", "This preview draft has expired. Return to the admin and generate it again."],
  "chrome.previewInvalid": ["预览参数无效，请返回后台调整。", "Preview settings are invalid. Return to the admin and adjust them."],
  "chrome.previewReadError": ["无法读取预览草稿，请返回后台重试。", "Could not load the preview draft. Return to the admin and try again."],
} as const;

export const t = defineMessages(messages);

/** Locale-aware day text for site dates stored in the site timezone. */
export function formatLocalizedDate(value: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  const date = match
    ? new Date(`${match[1]}-${match[2]}-${match[3]}T12:00:00+08:00`)
    : new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat(getLang() === "en" ? "en-US" : "zh-CN", {
    dateStyle: "medium",
    timeZone: "Asia/Shanghai",
  }).format(date);
}

/** Display-only name for known decoration packs; manifest names stay intact in zh. */
export function decorationPackName(
  packId: string | null | undefined,
  fallback: string,
): string {
  if (packId === "ice-snow" && getLang() === "en") {
    return t("chrome.decorationIceSnow");
  }
  return fallback;
}

const defaultNavLabels: Record<string, Record<string, keyof typeof messages>> = {
  "/": { 首页: "chrome.home" },
  "/archives": { 文章: "chrome.articles" },
  "/moments": { 说说: "chrome.moments" },
  "/search": { 搜索: "chrome.search" },
  "/me": { 我的: "chrome.me" },
  "/categories": { 分类: "chrome.categories" },
  "/tags": { 标签: "chrome.tags" },
  "/friends": { 友链: "chrome.friends" },
  "/timeline": { 时间轴: "chrome.timeline" },
  "/stats": { 网站统计: "chrome.stats", 统计: "chrome.stats" },
  "/about": { 关于: "chrome.about", 关于我: "chrome.aboutMe" },
};

/** Translate only a known site route whose WP label is still the default. */
export function translatedNavLabel(uri: string, label: string): string {
  const rawPath = uri.split(/[?#]/, 1)[0] || "/";
  const path = rawPath === "/" ? "/" : rawPath.replace(/\/+$/, "");
  const key = defaultNavLabels[path]?.[label];
  return key ? t(key) : label;
}

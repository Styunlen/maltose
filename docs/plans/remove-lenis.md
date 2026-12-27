# 全站移除 Lenis，统一使用原生滚动

- 状态：done（已提交推送并部署 dev，Chromium 验证通过；随 1.6.0 待生产发版）
- 计划批准：2026-12-27（用户审核批准）
- 关联：ADR-0041；首页纯 CSS Scroll Snap 已保留。

## 目标

移除 Lenis 依赖、引擎和所有配套逻辑，全站使用浏览器原生滚动：Safari 走原生合成线程滚动；首页保留纯 CSS Scroll Snap；程序化滚动/锚点使用原生 `window.scrollTo` 并尊重 `prefers-reduced-motion`。

## 范围

- 删除 `scripts/smooth-scroll.ts`、`lib/nested-scroll.ts` + 测试、`lib/reading-scroll-fps.ts`。
- `MainLayout.astro` 移除 `initSmoothScroll()` 与 `window.__lenis` 分支，保留 `.smooth-scroll` 的 ClientRouter 原生导航平滑回顶。
- `lib/scroll.ts` 改原生实现；`ReadingTools.tsx` 清理 Lenis 专用 `duration` 参数；`scroll-activity.ts` 保留仅更新注释。
- 阅读设置移除「滚动帧率上限」：`reading-settings-store.ts`（保留 `READING_SETTINGS_KEY`）、`ReadingSettingsPanel.tsx`、`i18n/chrome.ts`、单测；旧 `scrollFps` 字段忽略。
- 移除 `env.d.ts` 的 `Window.__lenis`、`CenteredModal`/`AnnouncementDialog`/`ArticleImageLightbox` 的 `__lenis` 启停（保留滚动锁），清理组件 `data-lenis-prevent*` 属性及过时注释。
- `global.scss` 删除 `html.lenis.lenis-smooth iframe` 规则；`apps/web/package.json` 移除 `lenis` 依赖并更新 `bun.lock`。
- 文档：ADR-0041 追加最终更新，更新 `CONTEXT.md`、`DESIGN.md`、`docs/glossary/welcome-banner.md`、`docs/wiki/performance.md`。

## 不做项

- 不改首页纯 CSS Scroll Snap 行为、不恢复 `banner-snap`、不改视觉/布局/内容、不动生产/WordPress/数据；不在本计划内提交、推送或部署。

## 验证与验收

- `bun --bun run test`、`bun --bun run build`、`bunx tsc --noEmit -p apps/web/tsconfig.json`（既有 41 条基线无新增）、`git diff --check`。
- 全局搜索确认 `apps/web/src`、`apps/web/package.json`、`bun.lock` 无 `lenis` / `__lenis` / `nested-scroll` / `reading-scroll-fps` 残留（历史文档除外）。
- 本地构建 + mock WordPress Playwright（Chromium）：原生滚动、首页 CSS Snap、文章/首页/说说、键盘、目录/返回顶部/评论跳转、灯箱、弹窗滚动锁、嵌套滚动、ClientRouter `.smooth-scroll` 切换、`?lang=en`、阅读设置面板、reduced-motion、移动 390px、`/page/2` 均正常；无 console/page error；记录滚动帧/长任务。
- WebKit/Safari 本地不可用时明确列为 dev/真机待验收项。

## 实施摘要

- 删除 `apps/web/src/scripts/smooth-scroll.ts`、`apps/web/src/lib/nested-scroll.ts` + 测试、`apps/web/src/lib/reading-scroll-fps.ts`；`apps/web/package.json` 与 `bun.lock` 移除 `lenis`。
- `MainLayout.astro` 移除 `initSmoothScroll()` 和 `window.__lenis` 分支；保留 `.smooth-scroll` 的 ClientRouter 原生导航回顶逻辑。
- `lib/scroll.ts` 纯原生实现；`ReadingTools.tsx` 清理 `duration` 调用；`scroll-activity.ts` 保留并更新注释。
- 阅读设置移除滚动帧率上限（`reading-settings-store.ts` / `ReadingSettingsPanel.tsx` / `i18n/chrome.ts` / 测试）；`READING_SETTINGS_KEY` 移到 `reading-settings-store.ts`；旧 `scrollFps` 归一化时忽略。
- 移除 `env.d.ts` 的 `Window.__lenis`；`CenteredModal` / `AnnouncementDialog` / `ArticleImageLightbox` 去掉 `__lenis` 启停（保留滚动锁与灯箱逻辑）；清理 17 个组件中的 `data-lenis-prevent*` 属性；删除 `global.scss` 的 `html.lenis...` 规则与相关过时注释。
- 文档更新：ADR-0041 追加 2026-12-27 全站移除更新；更新 `CONTEXT.md`、`DESIGN.md`、`docs/glossary/welcome-banner.md`、`docs/wiki/performance.md`，并在旧首页计划追加后续指针。

## 本地验证记录

- 全量测试：`bun --bun run test`：Web 60 文件 / 335 项、core 11 / 65、blocks 3 / 12 全部通过（`.omo/tmp/remove-lenis-test.log`；减少来自已删除的嵌套滚动/帧率测试）。
- `bun --bun run build` exit 0（`.omo/tmp/remove-lenis-build.log`）；`bunx tsc --noEmit -p apps/web/tsconfig.json` 仍为既有 41 条基线、无新增；`git diff --check` 通过。
- 残留检查：`apps/web/src`、`apps/web/package.json`、`bun.lock` 及 `apps/web/dist` 无 `lenis` / `__lenis` / `nested-scroll` / `reading-scroll-fps` 引用；DOM 中 `data-lenis-prevent*` 数量为 0。
- 本地构建 + mock WordPress Playwright（Chromium，1440×900）：
  - 首页：`data-home-snap=true`、`scroll-snap-type: y mandatory`、`window.__lenis` 不存在；`wheel 600` → `y=900`；无页面错误。
  - 文章页：`window.__lenis` 不存在；原生 `wheel 800` → `scrollY=800`；点击回到顶部 → `scrollY=0`；代码块文章 `/archives/post-1562.html` 4 个代码块正常、无错误。
  - 设置面板：不再出现「滚动帧率上限」，其余设置可见；公告弹窗打开时 `body.style.overflow=hidden`、关闭后恢复为空。
  - 说说详情 `/moments/post-1593.html`：图片灯箱可打开、Esc 可关闭，无错误。
  - ClientRouter：首页 → 文章 → 返回首页期间 `html.smooth-scroll` 观察到 false→true→false；返回后首页仍是 `data-home-snap=true`、`y mandatory`、无 `__lenis`。
  - 断点/路由：移动 390×844 snap=none、无 `__lenis`；`/page/2` snap=none、无 `__lenis`；`prefers-reduced-motion: reduce` 仍保留首页 snap 且无错误；`?lang=en` 无错误。
  - 性能采样 1.4s：113 帧、最大间隔 25ms、0 个 longtask、无页面错误。
  - 本地 `tmux maltose:web` 预览刷新后 HTTP 200。
- 未执行：WebKit/Safari 本地实测（环境无可用浏览器），待 dev/真实 Safari 验收。

## 变更日志

- 2026-12-27：计划获批准并记录到本文件；完成 Lenis 依赖/引擎/属性/阅读设置清理与文档更新，完成单测、构建、类型检查与 Chromium 验证。

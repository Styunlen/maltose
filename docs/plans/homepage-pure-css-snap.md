# 首页分页改为纯 CSS Scroll Snap（无 JS 守卫）

- 状态：done（已提交并部署 dev，Chromium 验证通过；随 1.6.0 待生产发版）
- 计划批准：2026-12-27（用户审核批准）
- 后续：2026-12-27 全站 Lenis 已移除，见 `docs/plans/remove-lenis.md`。
- 关联：ADR-0041；上一版 JS 守卫方案已回滚。

## 已确认决策

- 桌面首页第 1 页（`min-width: 768px`）停用 Lenis 与手动 `banner-snap`，只使用纯 CSS Scroll Snap：`html[data-home-snap] { scroll-snap-type: y mandatory }`，`.homepage-intro` 与 `[data-slot="sidebar-wrapper"]` 设置 `scroll-snap-align: start; scroll-snap-stop: always`。
- 不注册任何 wheel/keydown 守卫，不调用程序化翻页 `scrollTo`，不做反方向取消、吸收瞬时跳转或 `postSwitchLocked` 拦截；吸附/惯性/滚动全交给浏览器。
- 移动端 `≤767px`、`/page/2+`、其他页面保持原行为；其他页面继续 Lenis。
- 明确接受行为差异：只有 `0`/`H` 两个静止点，慢滚不能停在 Hero 半路；大滚轮可能越过 H 停在内容区；内容深处向上大增量可能直接回 Hero；键盘交回浏览器原生行为；reduced-motion 仍保留原生吸附；不支持 CSS Scroll Snap 的浏览器退回普通滚动且不启用 Lenis。

## 兼容性

- CSS Scroll Snap：Chrome/Android Chrome 69+（2018）、Edge 79+（2020；旧 EdgeHTML 仅旧规范部分支持）、Firefox 68+（2019）、Safari/iOS Safari 11+（2017；Safari 9–10 仅旧规范部分支持）、Opera 64+、三星 10.1+；IE 10/11 仅旧规范/部分支持，按普通滚动降级。Can I Use 全球支持率约 97%。
- 本站现有 `oklch()` / `color-mix()` / `100dvh` 已要求约 Chrome/Edge 111+、Safari 16.2+、Firefox 113+，能完整看到当前设计的浏览器必然支持 CSS Scroll Snap。
- `scroll-snap-stop: always` 为渐进增强，不支持时忽略但不影响基础吸附。
- 不依赖 `scrollend` 等较新事件 API；旧浏览器无 JS 报错、无布局锁死；仅功能降级为普通滚动。
- 本地以 Chromium 验证并尽量做 WebKit/Firefox；真实桌面浏览器与 dev 验收需另行复核。

## 改动范围

1. `apps/web/src/layouts/MainLayout.astro`：首页第 1 页在 `<html>` 标记 `data-home-snap`；桌面媒体查询下设置 root 与两个吸附点 CSS；移动端不生效。
2. `apps/web/src/scripts/smooth-scroll.ts`：桌面首页第 1 页跳过/销毁 Lenis，其他页面保留；在 `astro:after-swap`、`astro:page-load`、桌面断点变化时同步；移除旧 `banner-snap` 的导入与 Lenis `virtualScroll` 钩子（保留 nested-scroll handoff 逻辑）。
3. 删除 `apps/web/src/scripts/banner-snap.ts`、`apps/web/src/lib/banner-snap.ts`、`apps/web/src/lib/banner-snap.test.ts`；不新增 `home-snap` JS/测试。
4. 文档：更新 ADR-0041、`docs/glossary/welcome-banner.md`、`DESIGN.md`、`CONTEXT.md`，记录纯 CSS 方案与兼容性/行为差异。

## 不做项

- 不做任何 JS 边界守卫/手势拦截/程序化翻页 smooth scroll。
- 不做独立双屏嵌套滚动容器、不使用 View Transitions、不改 Hero 视觉、移动端、`/page/2+`、其他页面、生产/WP/数据。
- 不处理工作树中既有 CoreCode 修复、changelog RC、blocks 测试、Vitest 配置与未跟踪研究文档；不提交、不推送、不部署。

## 验证与验收

- 回滚基线：本地首页无 `data-home-snap`、`window.__lenis` 存在、无滚动错误。
- 实现后：`bun --bun run test`、`bun --bun run build`、`bunx tsc --noEmit -p apps/web/tsconfig.json`（既有 41 条基线无新增）、`git diff --check` 通过。
- 本地构建 + mock WordPress Playwright（Chromium，尽量用连续小滚轮/反向抖动/快速大滚轮/内容区自由滚动/边界上下滚动/键盘）：断言无自动回弹、无卡死、无 console/page error；记录与旧行为的实际差异。
- 断点/路由：1440/1280 桌面首页启用 snap 且 `__lenis=null`；767/390 不启用；`/page/2` 与文章页不启用且 Lenis 正常；ClientRouter 首页↔文章往返正确；设置面板嵌套滚动不受影响；`?lang=en` 无回归。
- 视觉联动：Hero 背景 opacity、rail opacity、header 背景随 `window.scrollY` 正常变化；记录滚动帧间隔/长任务，确认无上一版的强制卡顿/瞬时回弹。
- WebKit/Firefox 及真实桌面浏览器可用时复核，否则明确列为待 dev 验收。

## 风险与回滚

- 风险：纯 CSS 吸附在 Safari/Firefox 边界行为与 Chromium 不同；大滚轮越过 H、到顶吸收不严格；`scroll-snap-stop` 兼容差异。必须如实汇报。
- 回滚：撤回 `MainLayout.astro`/`smooth-scroll.ts` 首页标记与 Lenis 开关、恢复 `banner-snap` 文件与文档，回到当前 Lenis 基线。

## 本地验证记录

- `bun --bun run test`：Web 61 文件 / 343 项、core 11 / 65、blocks 3 / 12，全部通过（删除旧 `banner-snap` 3 个测试文件后减少 16 项；`.omo/tmp/pure-css-fulltest.log`）。
- `bun --bun run build` exit 0（`.omo/tmp/pure-css-build.log`）；`bunx tsc --noEmit -p apps/web/tsconfig.json` 仍为既有 41 条基线、无新增；`git diff --check` 通过。
- 本地构建 + mock WordPress（4322/8787）Playwright（Chromium，1440×900）：
  - 初始：`data-home-snap=true`、`scroll-snap-type=y mandatory`、intro/shell `scroll-snap-align=start`、`__lenis=null`；H=900、shell top=900。
  - 单次小增量：Hero `wheel 100` / `wheel 300` 原生回吸到 0（符合纯 CSS 硬吸附）；`wheel 600` 吸附到 H=900；`wheel 1200` 停在内容区 1200（记录为已知大滚轮越过 H 差异）。
  - 到达 H 后微小反向 jitter（连续 `wheel -1`）仍保持 900，不再出现上一版“回跳到第一页”；内容区 `wheel 400` 自由到 1300；连续小步向上回到 900；深处大增量 `wheel -3000` 直接回 0（记录为已知差异）。
  - 键盘 PageDown/PageUp 原生从 0→900→0；无 wheel/keydown 拦截。
  - 性能采样 1.6s：107 帧、最大帧间隔 17ms、0 个 longtask、无 console/page error；Hero backdrop opacity 1→0、rail opacity 0→1 随 `window.scrollY` 正常更新。
  - 断点/路由：767px `snap=none`、`lenis=true`、Hero 隐藏；768px `snap=y mandatory`、`lenis=false`；移动 390×844（isMobile/hasTouch）`snap=none`、`lenis=false`；`/page/2` 与文章页 `data-home-snap=false`、`snap=none`、`lenis=true`；`prefers-reduced-motion: reduce` 下保留 `y mandatory` 且无 Lenis；`?lang=en` 无错误。
  - ClientRouter：首页 → 文章 → 返回首页，属性/snap/Lenis 正确切换，返回后 `scrollY=900` 且无错误。
  - 设置面板嵌套滚动：页面保持 900、面板内部 0→100，不被 root snap 干扰。
- **部署（2026-12-27）**：提交 `621b158` 随 `develop@c3eb244` 推送；Deploy Staging `52070354077` 成功，`dev.styunlen.cn/api/health` 指向 `c3eb244`。dev 桌面首页实测 `data-home-snap=true`、`scroll-snap-type: y mandatory`、`window.__lenis=null`、内容壳顶部 900。
- 未执行：WebKit / Firefox 与真实桌面浏览器验收，待实际环境复核。

## 变更日志

- 2026-12-27：计划获批准并记录到本文件；实现纯 CSS Scroll Snap、首页 Lenis 关闭、清理旧 `banner-snap` 文件与文档更新；完成测试、构建、类型检查与 Chromium 真实交互验证。

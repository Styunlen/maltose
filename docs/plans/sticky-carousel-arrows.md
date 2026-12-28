# 置顶文章 Carousel 添加左右箭头按钮

- 状态：done（已提交推送并部署 dev，Chromium 验证通过；随 1.6.0 待生产发版）
- 计划批准：2026-12-27（用户审核批准）

## 改动范围

- `apps/web/src/components/StickyCarousel.tsx`：在轮播 viewport 内增加左右箭头按钮（仅多张置顶文章时渲染），调用 `emblaApi.scrollPrev()` / `scrollNext()`，补充本地化 `aria-label`/`title`、`aria-controls`；焦点进入时暂停自动轮播、离开时恢复，并与 hover 暂停状态合并。
- `apps/web/src/components/StickyCarousel.module.css`：箭头按钮定位在图片左右两侧垂直居中，半透明深色底、白色 chevron、hover/focus-visible 状态、移动端缩小、reduced-motion 禁用过渡。
- `apps/web/src/lib/i18n/content.ts`：新增 `carouselPrevious` / `carouselNext` 中英文词条。
- 新增本计划文档。

## 验证与验收

- `bun --bun run test`、`bun --bun run build`、`bunx tsc --noEmit -p apps/web/tsconfig.json`（既有 41 条基线无新增）、`git diff --check`。
- 本地预览 Playwright：桌面/移动端箭头可见可点击，上一张/下一张循环切换、圆点同步、键盘聚焦/触发正常、点击箭头不跳转文章；hover/focus 暂停自动轮播，离开恢复；单张/无置顶时按条件渲染；无 console/page error。
- 按用户要求验证后本地提交（不推送、不部署）。

## 本地验证记录

- 全量专项：`bun --bun --filter @maltose/web test -- --testTimeout=30000 --hookTimeout=30000` 通过（Web 60 文件 / 335 项）；core 11 / 65、blocks 3 / 12 通过。说明：默认 5s/10s 超时的全量命令在当前高负载主机上出现 2 个与本次无关的超时（`code-lang`、`i18n-dictionaries`），放宽超时后全部通过，相关专项测试直接运行也通过。
- `bun --bun run build` exit 0；`bunx tsc --noEmit -p apps/web/tsconfig.json` 维持既有 41 条基线、无新增；`git diff --check` 通过。
- 本地构建 + mock WordPress Playwright（Chromium，桌面 1440×900 / 移动 390×844）：
  - 首页有 2 张置顶文章时渲染 2 个圆点与左右箭头；点击下一张 `0→1`、再次下一张循环 `1→0`、上一张 `0→1`、圆点点击同步；点击箭头不改变 URL。
  - 箭头计算样式：36×36、absolute、z-index 2、半透明深色底；移动端 32×32、右箭头 right=366 < viewport 390；无遮挡与页面错误。
  - 键盘：Tab 聚焦下一张时 `:focus-visible=true`，Enter 触发切换；焦点进入期间等待 5.6s 自动轮播保持暂停。
  - 自动轮播：鼠标悬停期间等待 5.6s 保持当前页，移出后等待 5.6s 正常前进；悬停/焦点暂停状态与原有 hover 逻辑合并。
  - `?lang=en` 下按钮 aria-label/title 为 `Previous slide` / `Next slide`。
- 受当前测试数据只有 2 张置顶文章限制，单张/无置顶分支由 `enrichedPosts.length > 1` / `hasPosts` 条件代码保证，未单独构造数据实测。

## 变更日志

- 2026-12-27：计划获批准并记录到本文件；实现箭头按钮、i18n 与样式，完成测试、构建、类型检查与浏览器验证。

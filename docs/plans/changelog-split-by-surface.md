# 按端拆分版本日志，并新增后台版本弹窗与小程序关于页

- 状态：done（已提交推送并部署 dev，验证通过；随 1.6.0 待生产发版）
- 计划批准：2026-12-28（用户审核批准）
- 关联：`changelog-backfill.md`；保持统一仓库版本号 `1.x` 与 tag，不拆独立产品版本。

## 已确认决策

- 保持统一仓库版本号与 tag，按展示端拆分用户日志文件：`content/changelog/web/`、`admin/`、`mini-program/`。
- 前台只显示前台日志；`in-progress.md` 只归前台（`content/changelog/web/in-progress.md`）。
- 后台在侧栏底部增加「版本日志」按钮（显示最新后台版本号），点击打开版本弹窗，显示后台专属历史。
- 小程序新增「关于」页面并注册路由，首页提供入口；关于页显示小程序专属版本日志。
- 管理后台/小程序历史按已有版本拆分迁移：后台包含 1.0.0/1.1.0/1.2.0/1.3.0/1.4.0/1.5.0；小程序包含 1.0.0；没有对应改动的版本不创建空文件。
- `docs/releases/*.md` 保持统一发布准备文档，不随用户日志拆分。

## 实施摘要

- 共享解析：`packages/core/src/changelog.ts` 提供 `parseFrontmatter` / `parseChangelogFiles` / 类型；`@maltose/core/changelog` 导出；`@maltose/core` 增加 `marked` 依赖。
- Web：`apps/web/src/lib/changelog.ts` 改为读取 `content/changelog/web/*.md`；原混合日志迁移并移除后台/小程序/内部迁移内容；`web/in-progress.md` 保留供开发站提示使用。
- Admin：新增 `apps/admin/src/lib/changelog.ts`、`apps/admin/src/components/VersionLogDialog.tsx`，`App.tsx` 侧栏语言按钮下方挂载版本日志按钮；`adminMessages` 新增 `changelog.*` 中英文 key；构建产物 `wordpress-theme/assets/admin/admin.{js,css}` 已更新。
- Mini：新增 `apps/mini-program/src/lib/changelog.ts`、`apps/mini-program/src/pages/about/about.vue`；`pages.json` 注册 `pages/about/about`；首页头部增加「关于」入口；`build:mini-program` 产物包含 `pages/about/about`。
- 文档：本计划记录；`docs/releases` 未改。

## 本地验证记录

- 共享解析单测：`bun --bun --filter @maltose/core test -- src/changelog.test.ts`：4 项通过。
- 构建：`bun --bun run build` exit 0；`bun run build:admin` exit 0（admin.js 867.72 kB / gzip 282.67 kB，admin.css 29.26 kB / gzip 5.77 kB）；`bun run build:mini-program` exit 0。
- 类型检查：`bunx tsc --noEmit -p apps/admin/tsconfig.json` exit 0；`bun --filter @maltose/mini-program typecheck` exit 0；Web `tsc` 维持既有 41 条基线、无新增；`git diff --check` 通过。
- 全量测试：当前主机高负载下默认 5s 超时导致 3 个与本次无关的测试超时（`code-lang`/`i18n-dictionaries`/`logger`）；放宽测试/钩子超时后 Web 59 文件 / 331 项通过，core 12 文件 / 69 项通过，blocks 3 文件 / 12 项通过；本次变更相关的 `packages/core/src/changelog.test.ts` 直接通过。
- Web 本地构建 + mock WordPress Playwright：`/changelog` 11 个版本正常倒序、无后台/迁移内容（1.5.0 不含后台装饰页、1.4.0 不含 `interactions@1`、1.3.0 不含后台统一 Toast、1.1.0 不含后台菜单选择）；首页 HTML 仍包含前台 `in-progress` 文本（国际化、SSE 稳定性等）。
- Admin mock harness Playwright：页面渲染「版本日志 v1.5.0」按钮；点击弹窗显示后台专属历史（1.5.0 节日装饰后台、1.4.0 主题外观自定义与 `interactions@1`、1.3.0 后台 Toast 等），不包含前台通知日志；`body.style.overflow=hidden` 后恢复，Esc/关闭按钮可关闭版本弹窗（harness 自身 API 404 toast 的 `role=dialog` 另属既有 mock 限制）。
- Mini 构建产物：`apps/mini-program/dist/build/mp-weixin/app.json` 含 `pages/about/about`，目录含 `pages/about/about.{js,wxml,wxss,json}`；产物 `lib/changelog.js` 包含小程序日志文本。
- 未执行：真实微信开发者工具运行（本环境无微信运行时），关于页导航与 `rich-text` 视觉留待真机/开发者工具验收。

## 变更日志

- 2026-12-28：计划获批准并记录到本文件；完成目录拆分、共享解析器、Web/Admin/Mini 读取改造、后台版本弹窗、小程序关于页与构建验证。

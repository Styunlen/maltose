# Maltose 1.6.0 发版总结与 release 准备计划

- 状态：done（本地发版准备完成并已提交；`release/1.6.0` 已推送，draft PR #18 已创建；未合并、未部署；2026-12-28 验收补充记录见下）
- 计划批准：2026-12-27（用户审核批准；原批准记录 `~/.local/share/plannotator/plans/maltose-160-release-2026-12-27-approved.md`）
- 分支：`release/1.6.0`（基于 `develop@34b1943`）
- 关联：`next-stage-roadmap.md`、`docs/releases/1.6.0.md`、`wordpress-theme/MIGRATIONS.md`

## 目标

准备 Maltose 1.6.0 发版总结与本地 release 内容：版本号、三端版本日志、发版文档、单一发布数据迁移与计划状态同步。发布审批与生产操作另行进行。

## 已确认范围与决策

- 目标版本 `1.6.0`（semver minor），统一仓库版本号与 `v1.6.0` tag，三端不拆版本。
- 基线：`main@eab1dca`（`v1.5.0`）；候选：`develop@34b1943`（已部署 `dev.styunlen.cn`）。
- 按端生成 1.6.0 版本日志：Web、Admin、Mini 各自只包含本端内容；清理 Web 的 `in-progress.md` 已完成项。
- 数据迁移合并口径：以上一正式版本 `v1.5.0`（`eab1dca`）的数据与迁移注册表为迁移前参考（`block-client-ids@1`、`comment-notifications@1`、`interactions@1`、`moments-cache@1`、`reaction-packs-picker-size@1`）；自 v1.5.0 后开发期唯一新增迁移为 `moment-tags@1`，release 中移除该开发期条目，合并为单一发布迁移 `release-1-6@1`（回调 `MaltoseMomentTags::migrateExisting()`，幂等）。不把基线已发布的迁移重复并入。
- 原计划非目标：commit、push、PR、部署、生产迁移、生产 WordPress/nginx/EdgeOne 修改、小程序上传；后续按用户逐项审批执行（本地提交、`release/1.6.0` 推送与 draft PR 已获审批）。

## 阶段与任务

- [x] 创建本地 `release/1.6.0` 分支与计划记录
- [x] 根 `package.json` bump 到 `1.6.0`
- [x] 新增 `content/changelog/{web,admin,mini-program}/1.6.0.md`；删除 `web/in-progress.md`
- [x] 新增 `docs/releases/1.6.0.md`
- [x] 迁移合并：`class-migrations.php` 移除 `moment-tags@1` 并注册唯一发布迁移 `release-1-6@1`；更新 `MIGRATIONS.md` 与英文词条
- [x] 更新 `docs/plans/next-stage-roadmap.md` 与相关计划状态
- [x] 运行验证并记录证据（见下）
- [x] 汇总并本地提交 release 准备改动；按审批推送 release 分支并创建 draft PR（未合并、未部署）

## 验证与验收标准

- `bun run check:php` 通过。
- `bun --bun run test`（高负载下放宽超时）通过。
- `bun --bun run build`、`bunx tsc --noEmit -p apps/admin/tsconfig.json` 通过。
- `git diff --check` 通过。
- 核对 `class-migrations.php` 相对 `v1.5.0` 仅新增单一发布迁移 `release-1-6@1`，且其幂等逻辑覆盖从 `v1.5.0` 数据状态升级。
- 核对三端 1.6.0 版本日志各端隔离，并检查构建产物中的三端版本日志内容。

## 验证记录（2026-12-28）

- `bun --bun --filter @maltose/core test`：12 文件 / 69 项通过（`exit 0`，`.omo/tmp/release160-core-test.log`）。
- `bun --bun --filter @maltose/blocks test`：3 文件 / 12 项通过（`exit 0`，`.omo/tmp/release160-blocks-test.log`）。
- `bun --bun --filter @maltose/web test -- --testTimeout=30000 --hookTimeout=30000`：59 文件 / 331 项通过（`exit 0`，`.omo/tmp/release160-web-test.log`；高负载下默认 5s 超时需放宽）。
- `bun --bun run build`：`exit 0`（`.omo/tmp/release160-web-build.log`）。
- `bun run build:admin`：`exit 0`，`wordpress-theme/assets/admin/admin.js` 868.62 kB / gzip 283.08 kB，`admin.css` 29.26 kB / gzip 5.77 kB（`.omo/tmp/release160-admin-build.log`）；已包含后台 1.6.0 版本日志条目。
- `bun run build:mini-program`：`exit 0`（`.omo/tmp/release160-mini-build.log`）；`apps/mini-program/dist/build/mp-weixin/lib/changelog.js` 含 Mini 1.6.0 条目。
- `bunx tsc --noEmit -p apps/admin/tsconfig.json`：`exit 0`（`.omo/tmp/release160-admin-tsc.log`）。
- Web `tsc`：既有 41 条基线，无新增（`.omo/tmp/release160-web-tsc.log`）。
- `bun run check:php`：OK（48 files，`exit 0`）。
- `git diff --check`：`exit 0`。
- 产物按端隔离：`wordpress-theme/assets/admin/admin.js` 含「后台中英文切换与版本日志」及 `1.6.0`，不含 Web/Mini 1.6.0 标题；`apps/web/dist` 仅含 Web 1.6.0 文案；小程序 `lib/changelog.js` 仅含 Mini 1.6.0 文案。
- 迁移合并核对：`class-migrations.php` 相对 `v1.5.0` 仅新增 `release-1-6@1`，开发期 `moment-tags@1` 已移除；基线五项保留；`MIGRATIONS.md` 已登记 1.6.0 迁移口径。

## 发版前验收门（2026-12-28 更新）

- [x] **阶段 5 SSE**：本地构建 + mock WordPress 的两个 WebKit 上下文，签名内部事件模拟 `comment.created`（未向共享生产 WordPress 写入评论）；页面实时出现「有 1 条新评论，点击查看」并能点击回最新，另一页触发刷新请求；阻断 SSE 后约 30s 轮询触发；SSE 返回正确响应头并收到 `: connected` 与 10.0s `: ping`。
- [x] **小程序关于页**：微信开发者工具 automator 验证首页「关于」入口跳转 `pages/about/about`，关于页 `v1.6.0` / `v1.0.0` 卡片及 `rich-text` 正常渲染，无异常；截图 `.omo/tmp/mini-home.png`、`.omo/tmp/mini-about.png`。
- [x] **WebKit**：Playwright WebKit 27.2 验证首页 Snap/原生滚动/轮播箭头、`/changelog`、设置版本弹窗、i18n 切换与 cookie 跳转、文章代码块、说说灯箱、说说/标签/搜索页及 390×844 移动端；无页面错误。
- [x] **dev 缓存头**：中文默认 public s-maxage；`?lang=en` 返回 `private, no-store` + `Vary: Cookie`；cookie-only 请求 302 到 `?lang=en`；`<html lang="en">`。
- [ ] **生产 EdgeOne 英文缓存隔离**：生产当前仍为 `v1.5.0`，需 1.6.0 部署后实测。
- [ ] **Safari.app 实机**：WebKit 已覆盖；Safari 未开启「允许远程自动化」，`safaridriver` 未能创建会话。
- [ ] **真实评论写入生产 WordPress 的端到端**：避免写入共享生产数据；如需真写入需指定测试文章并授权。
- [ ] **生产 WordPress 最新 `admin.{js,css}` 备份同步、`release-1-6@1` 执行与 `maltose_migrations_applied` 规范化**（发布审批后）。
- [ ] **生产 nginx 备份、SSE 专用 location 与 `/api/internal/events` deny 写入、`nginx -t` 后 reload**（发布审批后）。
- [x] **推送 `release/1.6.0` 并创建 draft PR #18**（未合并、未打 tag、未部署）。
- [ ] **合并 `main`、`v1.6.0` tag、`main → develop` 回合并与 Deploy Production**（逐项单独审批）。
- [ ] **小程序真机/上传发布**（开发者工具验收通过，上传另行审批）。

## 变更日志

- 2026-12-27/28：计划获批准并记录到本文件（迁移口径按反馈改为以上一正式版 `v1.5.0` 数据为迁移前参考，开发期迁移合并为单一 `release-1-6@1`）。
- 2026-12-28：完成本地 `release/1.6.0` 准备、构建与验证；按用户「提交」批准在本地提交，未推送、未部署。
- 2026-12-28：推送前敏感检查发现路线图中历史爬虫 IP，已脱敏为 `<redacted>`（仅当前树，不重写公开历史）；按审批推送 `release/1.6.0` 并创建到 `main` 的 draft PR #18，未合并、未部署。
- 2026-12-28：完成本地 release 构建的 Playwright WebKit 验收、双上下文 SSE/30s 轮询降级验收、dev 缓存头核查与微信开发者工具小程序关于页验收（用户扫码登录后），证据已回填 `docs/releases/1.6.0.md` 与本文件；验收文档改动已本地提交，待推送至 draft PR。

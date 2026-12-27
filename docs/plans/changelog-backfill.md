# 补充最近所有版本的版本日志

- 状态：done（已完成 `v1.0.0-rc.1` 补录并部署 dev；随 1.6.0 待生产发版）
- 计划批准：2026-12-24（经用户审核批准；补录计划同日批准）
- 范围：`content/changelog/` 新增近期已发布版本日志，并补录预发布 tag；不改配置、数据或发布状态。

## 目标

依据 `docs/releases/`、Git tag 与提交记录，在 `content/changelog/` 补齐当前版本日志页缺失的近期稳定版本，使 `/changelog` 按版本倒序展示 `1.5.0` 至 `1.0.0`。现有 `1.4.1.md` 与 `in-progress.md` 保持不变。

## 已批准范围与不做项

- 新增 `1.5.0.md`、`1.4.0.md`、`1.3.1.md`、`1.3.0.md`、`1.2.2.md`、`1.2.1.md`、`1.2.0.md`、`1.1.0.md`、`1.0.0.md`。
- 使用现有 frontmatter（`version` / `date` / `title`）与面向读者的简洁中文；不写内部提交号、服务器路径或阶段 2–5 未发布内容（继续保留在 `in-progress.md`）。
- 不做项：不修改现有 `1.4.1.md`、页面组件、解析逻辑、阶段 2–5 版本号或发布配置；不提交、不推送、不部署。

## 阶段与任务

| 阶段 | 状态 | 说明 |
| --- | --- | --- |
| 核对发布资料与日期 | done | 已读取 `docs/releases/1.0.0` 至 `1.5.0`、`content/changelog/1.4.1.md`、各版本 tag 与提交记录；发布日期采用 tag / 发布记录日期。 |
| 新增版本日志文件 | done | 补齐 `1.5.0`、`1.4.0`、`1.3.1`、`1.3.0`、`1.2.2`、`1.2.1`、`1.2.0`、`1.1.0`、`1.0.0`；`1.4.1.md` 与 `in-progress.md` 未改动。 |
| 本地验证 | done | changelog 单测 3/3 通过；`bun --bun run build` exit 0；本地构建页面 `/changelog` HTTP 200，Playwright 确认 10 个版本按倒序渲染、标题与日期正常且无页面错误；`git diff --check` exit 0。 |
| 交付与后续审批 | done（dev 已部署） | 版本日志提交 `8acdbb6` 已推送 `develop`；Deploy Staging `51417979371` 成功（部署后 health 指向 `8acdbb6`），dev `/changelog` HTTP 200 且 10 个版本倒序渲染正常。生产发版另行审批。 |

## 验证与验收标准

- `bun --bun run test -- src/lib/changelog.test.ts` 或 Web 对应测试通过。
- `bun --bun run build` 通过；构建产物或本地页面渲染确认 `/changelog` 按 `1.5.0` → `1.0.0` 倒序包含全部条目且无 markdown 解析异常。
- `git diff --check` 通过；`content/changelog/1.4.1.md` 与 `in-progress.md` 无改动。

## 本地验证记录

- `bun --bun --filter @maltose/web test -- src/lib/changelog.test.ts`：1 个文件 / 3 项通过，exit 0。
- `bun --bun run build`：exit 0（日志 `.omo/tmp/changelog-build.log`）。
- 本地构建 + mock WordPress（4322/8787）：`GET /changelog` HTTP 200；Playwright 读取版本顺序 `v1.5.0`、`v1.4.1`、`v1.4.0`、`v1.3.1`、`v1.3.0`、`v1.2.2`、`v1.2.1`、`v1.2.0`、`v1.1.0`、`v1.0.0`，共 10 张卡片；首张可见，无页面错误；临时服务已停止。产物检查 `.omo/tmp/changelog-page.html`。
- `git diff --check`：exit 0；工作树仅新增 9 个版本日志、本计划与既有未跟踪研究文档。

## 变更日志

- 2026-12-24：计划获批准并记录到本文件；核对 `docs/releases/`、tag 与提交日期后补齐 `1.0.0`–`1.5.0` 版本日志（保留 `1.4.1`），完成本地测试、构建与页面渲染验证。
- 2026-12-24：按用户「推送」指令提交 `8acdbb6` 并推送 `develop`；Deploy Staging `51417979371` 成功（部署后 `dev.styunlen.cn/api/health` 指向 `8acdbb6`）。dev 实测 `/changelog` HTTP 200，Playwright 确认 10 个版本按 `v1.5.0` → `v1.0.0` 倒序可见渲染、无页面错误。生产未变更，最终统一发版另行审批。

## 补录 `v1.0.0-rc.1` 与预发布排序（2026-12-24）

- **批准与范围**：用户希望所有 tag 都有记录，计划获批后补充 `v1.0.0-rc.1` 日志并修正版本比较，不新增 tag、不改页面样式。
- **已核实**：本地 / 远端 tag 共 10 个，唯一缺口为 `v1.0.0-rc.1`（2026-09-01，PR #1，根 `src` + pnpm 的预发布基线）；`v1.0.0` 无 tag，但既有正式发布记录保留。原 `compareVersions()` 将 `1.0.0-rc.1` 解析为 `[1, 0, 0, 1]`，误排在 `1.0.0` 前。
- **改动**：`apps/web/src/lib/changelog.ts` 实现语义化版本比较（正式版高于同核心版本预发布版；预发布标识按数字 / 字母规则逐段比较；忽略构建元数据；异常版本回退 `localeCompare`）；`apps/web/src/lib/changelog.test.ts` 新增预发布排序用例；新增 `content/changelog/1.0.0-rc.1.md`。
- **本地验证**：
  - `bun --bun --filter @maltose/web test -- src/lib/changelog.test.ts`：1 个文件 / 4 项通过，exit 0。
  - `bun --bun run build`：exit 0（日志 `.omo/tmp/changelog-rc-build.log`）。
  - 本地构建 + mock WordPress：`/changelog` HTTP 200；Playwright 确认 11 张卡片按 `v1.5.0`、`v1.4.1`、`v1.4.0`、`v1.3.1`、`v1.3.0`、`v1.2.2`、`v1.2.1`、`v1.2.0`、`v1.1.0`、`v1.0.0`、`v1.0.0-rc.1` 倒序可见；RC 日期 `2026年9月1日`、标题与正文正常；无页面错误。抓取页 `.omo/tmp/changelog-rc-page.html`，临时服务已停止。
  - 全部 10 个 Git tag 均有对应 `content/changelog/<version>.md`（检查无 `MISSING`）；既有 `1.4.1.md`、`in-progress.md` 与其余日志未改动。
  - `git diff --check` 通过；工作树改动限于上述源文件、测试、RC 日志、本计划，及既有未跟踪研究文档。
- **部署（2026-12-27）**：提交 `052e0a1` 随 `develop@c3eb244` 推送；Deploy Staging `52070354077` 成功，`dev.styunlen.cn/api/health` 指向 `c3eb244`。dev 实测 `/changelog` HTTP 200，Playwright 确认 11 个版本按 `v1.5.0` → … → `v1.0.0` → `v1.0.0-rc.1` 渲染、无页面错误。

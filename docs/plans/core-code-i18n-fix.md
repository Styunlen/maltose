# 修复文章详情页 CoreCode SSR 崩溃并补真实渲染回归测试

- 状态：done（已提交并部署 dev，验证通过；随 1.6.0 待生产发版）
- 计划批准：2026-12-24（用户审核批准；按反馈将范围扩大为全部 `wp-blocks` 真实 SSR 测试）
- 关联：阶段 2 i18n 提交 `c1a214e`；dev 站点当前运行 `df1a563`。

## 现象与根因

- dev `/archives/post-1562.html`（含 `core/code` 代码块）返回 HTTP 200 后连接中断（`curl` exit 18，响应尾部 `Internal server error`）；本地 `localhost:4321` 同一文章在 SSR 日志报 `content.t is not a function`，位置 `apps/web/src/components/wp-blocks/CoreCode.tsx`。不含代码块的文章（`post-1469`、`post-1591`）正常。
- 根因：i18n 提交 `c1a214e` 在 `CoreCode.tsx` 新增 `import { messages as content } from "@/lib/i18n/content"`，但组件内部原本已有 `const content = useMemo(...)` 表示代码文本；局部变量遮蔽 i18n 对象，`content.t(...)` 实际是对字符串调用 `.t()`，含代码块的文章 SSR 必然抛错。
- 为何单测没拦住：现有测试未导入并渲染 `CoreCode`/其他 `wp-blocks` React 组件；`coverage.test.ts` 只扫描源码组件名；`tsc` 因 `block.attributes` 为 `any` 把局部 `content` 推断为 `any`，未报 `.t` 不存在；阶段 2 验收未覆盖含代码块文章。不能以构建通过或静态扫描替代组件真实渲染验证。

## 批准范围

1. `apps/web/src/components/wp-blocks/CoreCode.tsx`
   - 将局部代码文本变量 `content` 重命名为 `sourceCode`（`useMemo`、语言解析、Shiki 高亮、复制/降级、模板输出与依赖数组），保留 i18n 导入的 `content` 专用于 `content.t(...)`。
   - 不改 UI、Shiki 逻辑、样式或词典内容。
2. 新增 `apps/web/src/components/wp-blocks/blocks.test.ts`，并在 `apps/web/vitest.config.ts` 补齐 `@components` 别名以便测试导入组件
   - 用 `react-dom/server` 的 `renderToStaticMarkup` 做表驱动 SSR 测试，覆盖 `wp-blocks/index.ts` 导出的全部 24 个 block 组件及 `Unsupported` 兜底组件；每个组件使用最小有效 fixture，断言 SSR 不抛错且输出关键内容/结构。
   - `CoreCode` 用例断言代码内容输出与中文 i18n 按钮 `title`（如 `复制代码`）；按 TDD 先确认当前代码下红灯（`content.t is not a function`）再修复转绿。
   - 增加 `BlockRenderer` 对 `WEB_RENDERED_TYPES` 各类型（含别名）的分发检查；保留 `coverage.test.ts` 静态扫描。
   - 若个别 block 依赖浏览器全局，先确认其生产 SSR 安全边界并在测试中显式处理，不跳过覆盖。
3. 审计 `messages as content` 的其他使用点，确认有无同类局部 `content` 遮蔽；目前排查未发现第二处，实现后复核记录。
4. 记录本计划、红灯→绿灯证据、全部 block 覆盖清单与后续测试策略。

## 不做项

- 不修改生产环境、共享 WordPress、数据或部署配置；不处理工作树中既有未提交 changelog RC 改动与未跟踪研究文档。
- 不在本计划内提交、推送或部署；不进行 i18n 文案改写或块渲染器架构重构。

## 验证与验收

- 先运行新增 blocks SSR 测试确认 `CoreCode` 用例在当前代码下失败。
- 修复后：
  - `bun --bun --filter @maltose/web test -- src/components/wp-blocks`（全部 block SSR 测试）通过。
  - `bun --bun run test`（Web/core/blocks）通过。
  - `bun --bun run build` 通过。
  - 本地真实文章 `/archives/post-1562.html`（含代码块）SSR 不再报错、返回完整代码块；`/archives/post-1469.html` 无回归。
  - `bunx tsc --noEmit -p apps/web/tsconfig.json` 维持既有 41 条基线、无新增；`git diff --check` 通过。
- 提交/推送/dev 部署与远程验收另按 Release gate 确认；届时验证 dev 含代码块文章 HTTP 200 完整响应、Playwright 页面正常与 `?lang=en` 场景。

## 风险与回滚

- 改动限 `CoreCode` 局部变量命名与新增测试，回滚只需撤回对应文件；不改变数据或配置。

## 本地实现与验证记录

- **红灯（修复前）**：`bun --bun --filter @maltose/web test -- src/components/wp-blocks/blocks.test.ts` 首次运行因 `CoreQuote` 的 `@components` 别名缺失未能加载；补齐 `apps/web/vitest.config.ts` 别名后 28 项中 2 项失败，`CoreCode` 精确报 `TypeError: content.t is not a function`（`CoreCode.tsx:206`），其余 24 个组件 SSR smoke 通过。
- **修复**：`CoreCode.tsx` 局部 `content` 全部改名为 `sourceCode`（含语言解析 `content: sourceCode` 键、Shiki、复制与降级、模板输出与依赖），i18n `content` 只用于 `.t(...)`。
- **绿灯（修复后）**：
  - 目标测试：`bun --bun --filter @maltose/web test -- src/components/wp-blocks/blocks.test.ts`：1 个文件 / 28 项通过（25 个组件/兜底 fixture + 覆盖校验 + 本地化空态 + 27 个 `WEB_RENDERED_TYPES` 分发）。
  - 全量测试：`bun --bun run test`：Web 62 文件 / 361 项、core 11 文件 / 65 项、blocks 3 文件 / 12 项，均通过（日志 `.omo/tmp/corecode-full-test.log`）。
  - 构建：`bun --bun run build` exit 0（日志 `.omo/tmp/corecode-build.log`）。
  - 本地构建 + mock WordPress（4322/8787）：`/archives/post-1562.html` 与 `?lang=en` 均 HTTP 200、完整返回、无 `Internal server error`；包含 `shiki-code-block`，中文页含 `title="复制代码"`、英文页含 `title="Copy code"`。Playwright 打开文章页 HTTP 200，无页面错误，4 个代码块复制按钮，页面标题正常；临时服务已停止。
  - 本地 dev `/archives/post-1562.html?verify=corecode-fix` HTTP 200、完整返回、无 `content.t` 错误，tmux 日志无新错误；`post-1469` 正常。
  - `bunx tsc --noEmit -p apps/web/tsconfig.json`：exit 2，41 条既有基线（无新增）；`git diff --check` 通过。
- **同类审计**：全部 `messages as content` 使用点中，`StickyCarousel.tsx` 仅 `firstImageFromContent(content?: string)` 参数同名（helper 内未使用 `.t`），无第二处组件作用域遮蔽；其余组件不再有局部 `content` 冲突。
- **后续测试策略**：保留静态 `coverage.test.ts`，新增真实 SSR 表驱动测试作为渲染期崩溃护栏；未来新增 `wp-blocks` 组件必须同步加入 fixture 列表（测试会强制导出一致），并补充交互/浏览器场景验证。
- **部署（2026-12-27）**：提交 `d4d3f6a` 随 `develop@c3eb244` 推送；Deploy Staging `52070354077` 成功，`dev.styunlen.cn/api/health` 指向 `c3eb244`。dev 实测 `/archives/post-1562.html` HTTP 200、响应完整、无 `Internal server error`，包含 `shiki-code-block` 与 `title="复制代码"`。

## 变更日志

- 2026-12-24：计划获批准；按 TDD 先写全部 blocks 的真实 SSR 测试并复现红灯，修复 `CoreCode` 变量遮蔽，补充 `@components` 测试别名；完成全量测试、构建、中英文构建页与 Playwright 验证。

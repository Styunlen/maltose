# 下一阶段方案：线上 bug hotfix + 8 项需求分阶段交付

- 状态：执行中（in progress）
- 计划批准：2026-12-21（经用户审核批准）
- 最近同步：2026-12-28
- 验收/发版约定：各阶段先合入 `develop` 并部署 `dev.styunlen.cn` 验收；全部阶段经用户本人验收审核批准后，统一发版到生产。

## 进度总览

| 阶段 | 状态 | 当前进展 |
|---|---|---|
| 阶段 0：两个线上 bug 修复 | done | 已在生产 WordPress 同步并验证；媒体库后续修复已同步生产主题、待仓库提交 |
| 阶段 1：开发站点提示与版本日志 | done | 已合并 `develop`（`908c4fc`）并部署 `dev.styunlen.cn`，Playwright 验收通过 |
| 阶段 2：i18n 一期（中文默认 + 英文） | done（本地/dev 验收通过，待统一发版） | 用户于 2026-12-23 确认验收通过（「验证通过」）。提交 `c1a214e` 合并 `develop@40b8795` 并推送，Deploy Staging `51257765711` 成功；共享 WordPress 已备份并同步。生产 Web 仍为 `v1.5.0`，最终统一发版及 EdgeOne 实测另审。详见 §3。 |
| 阶段 3：顶栏/左侧栏自定义编辑与实时预览 | done（dev/用户验收通过，待统一发版） | 用户于 2026-12-23 确认「验收完毕, 没有问题」。提交 `49c2bd5` 合并 `develop@64486b4` 并推送，共享 WordPress 主题文件已备份同步；真实 Customizer 预览经临时上传 develop Web 验证（标题/排序/隐藏即时更新），随后已恢复生产 Web `v1.5.0`（`eab1dca`）。详见 §4。 |
| 阶段 4：说说独立标签、归档页与搜索 | done（用户验收通过，待统一发版） | 用户于 2026-12-24 确认阶段 4 本地验收通过；提交 `7754f88`/`a4bb8a3`/`eaf1a32` 合并 `develop@a412c76` 并部署 dev；共享 WordPress 已备份同步，`moment-tags@1` 已执行（2 个说说均无底部标签，0 词条）；说说详情灯箱补充修复 `acf974f` 已随阶段 5 合并 `develop@32fb0a4` 部署 dev 并验证。详见 §5。 |
| 阶段 5：SSE 稳定性修复 | in progress（dev 已部署并更新 dev nginx；本地构建验收通过，待生产 nginx/最终确认） | 提交 `acf974f`/`f039ec2` 合并 `develop@32fb0a4` 并部署 dev；dev nginx 已备份 `/home/styunlen/nginx.conf.bak-20261224-023519`、`nginx -t` 通过并 reload；dev 185s 双频道 SSE 均 18 次 10s 心跳无中断，`/api/internal/events` 公网 403。2026-12-28 本地构建双 WebKit 上下文 SSE/30s 轮询/10s 心跳验收通过（签名内部事件模拟，未写共享生产 WordPress）；生产 nginx 与真实评论写入留待最终发版/另行授权。详见 §6 与 `docs/plans/release-1.6.0.md`。 |
| 追加批次 A（2026-12-22）：dev nginx 仅域名访问 | done | 已备份并写回 dev nginx（备份 `~/nginx.conf.bak-20261222-221058`），经 ops tmux root reload；域名 200、IP 无 SNI 握手拒绝、SNI 域名+伪造 Host 返回 444 |
| 追加批次 B（2026-12-22）：`/分页测试` 插件区块修复 | done | 已合并 `develop`（`9d6471e`）并部署 `dev.styunlen.cn`；Playwright 直接/ClientRouter/重复进入验证通过（NextGEN 幻灯片 500px/11 slides；Kadence Posts 3 个 `.loop-entry`、缩略图 219×146）；待你本人验收后统一发版 |
| 追加批次 C（2026-12-22）：表情包尺寸设置与原图查看 | done | 已合并 `develop`（`9d6471e`、`4d7e572`）并部署 dev；WP 主题已同步并执行迁移（备份 `/root/maltose-size-backup-20261222-221259/`）；dev Playwright 验证尺寸/原图/长按/Escape 保留选择器；待你本人验收后统一发版 |
| 独立加急功能（2026-12-23）：节日限定装饰「冰雪」 | done（生产） | `v1.5.0`，PR #17 → `main@eab1dca`，生产部署及冒烟验证通过。正式站手动冰雪已生效；未捆绑待验收的其他 Web 功能，未执行迁移。 |
| 跨阶段：dev 验收、用户审核、统一发版 | in progress | `release/1.6.0` 本地发版准备中（版本号、三端 1.6.0 日志、发版文档、单一发布迁移 `release-1-6@1`）；待阶段 5 完整验收与逐项发布审批 |

### 历史工作区快照（2026-12-22）

- 分支：`develop` @ `be2a35c`（本地领先 `origin/develop` 1 个提交）。
- 已提交内容：`2eff9c4`（admin bundle IIFE + 1593 缓存修复）、`3bc0761`（开发站点提示与版本日志）、`908c4fc`（合并到 develop）、`be2a35c`（本计划文档）；全局 `AGENTS.md` 工作流规则另有 dotfiles 提交 `6f48cb2`。
- 未提交改动：
  - `apps/admin/src/pages/ReactionPacksPage.tsx`（媒体库 Pexels 默认标签/确认按钮修复）
  - `wordpress-theme/assets/admin/admin.js`（上述修复的构建产物，已同步生产主题并验证）
  - `docs/research/graphql-proxy-cache-evaluation.md`（proxy 缓存评估记录）

### 实施备注（与批准方案的差异/补充）

- 阶段 0 媒体库修复：最初尝试 `rollupOptions.output.format = "iife"`，但 Vite 会把 Tailwind CSS 内联进 JS 并删除 `admin.css`；最终改为保持正常 ESM 构建（继续输出独立 `admin.css`）+ Vite `closeBundle` 插件 `wrapAdminBundleIife` 在产物外层包裹 IIFE。
- 阶段 0 媒体库后续修复（2026-12-21 线上验收时发现）：Kadence Blocks 注入的 Pexels 标签页会抢占默认路由，打开媒体帧时自动切回 `#menu-item-browse` 使「使用这张图片」按钮可见；WordPress 7.2 在点击确认时 `close` 事件先于 `select`，将 `close` 取消兜底延后（`setTimeout(..., 0)`）以保留选中图片。Playwright 已验证，未写入测试数据。
- 阶段 0 说说 1593：生产已执行 `moments-cache@1`（`checked=2, deleted=1`，重复执行 `already=true`）；`get_post(1593)` 返回 `moment`，REST/GraphQL/详情页/`/moments` 均恢复。
- 生产主题备份：`/root/maltose-bugfix-backup-20261221173335/`。
- 阶段 1：`dev.styunlen.cn` 的 Astro 使用生产 WordPress（`WORDPRESS_API_URL=https://styunlen.cn`），dev 服务器无独立 WordPress；阶段 0 的 WordPress 侧修复已验证于生产 WordPress。
- 2026-12-22 线上「自定义表情加载失败」为事故排查记录（只读）：爬虫 `<redacted>` 高频抓取 SSR 页面导致 PHP-FPM 打满、WPGraphQL 慢查询和 EdgeOne 554；停止后已恢复，未修改配置/数据，根因治理（WAF/限流、重页面保护）待单独审批。proxy 缓存评估见 `docs/research/graphql-proxy-cache-evaluation.md`，暂不实施。

## 执行记录 / 变更日志

- 2026-12-28：在 `release/1.6.0` 准备 1.6.0 本地发版内容：根版本号 `1.6.0`、三端 1.6.0 用户版本日志（清理 Web `in-progress.md`）、`docs/releases/1.6.0.md`、以上一正式版 `v1.5.0` 数据为迁移前参考的唯一发布迁移 `release-1-6@1`（替代开发期 `moment-tags@1`）；未提交、未推送、未部署。详见 `docs/plans/release-1.6.0.md`。
- 2026-12-23：冰雪独立发布 `v1.5.0`，含最新文章配色与首屏修复。`main → develop` 保留 dev 提示、版本日志和原有待验功能。另批清理生产单个超大 PM2 输出文件并启用每 5 分钟检查、每路 50 MiB × 7 份的轮转（见 `holiday-decoration.md`）。此前“不清理日志”约束仅对本次明确授权范围解除。后续阶段 2–5、统一验收和 WP 迁移整合仍按原计划。

- 2026-12-21：批准本阶段方案。
- 2026-12-21：提交 `2eff9c4`、`3bc0761`，合并并推送 `develop`（`908c4fc`）；Deploy Staging 成功，`dev.styunlen.cn` 验收阶段 1。
- 2026-12-21：同步生产 WordPress 主题阶段 0 文件；执行 `moments-cache@1`；验证 1593 修复与媒体库脚本加载。
- 2026-12-21：线上验收发现媒体库确认按钮问题，修复 `ReactionPacksPage.tsx` 与 `admin.js` 并同步生产，Playwright 验证通过（未提交）。
- 2026-12-22：排查线上自定义表情加载失败事故；记录 proxy 缓存评估（未实施）。
- 2026-12-22：按全局 AGENTS.md 新流程补录本计划与实时进度到仓库；提交 `be2a35c`（本文件）；dotfiles 提交 `6f48cb2` 同步全局工作流规则。
- 2026-12-22：用户追加 3 项需求（dev nginx 限制 IP、`/分页测试` 插件区块显示异常、表情包自定义像素与原图查看），经澄清后批准追加批次方案；更新本文件进度与 §8 记录，开始本地实现。
- 2026-12-22：dev nginx 备份 `~/nginx.conf.bak-20261222-221058` 后写回补丁并经 ops tmux root reload 验证；生产 WP 主题备份 `/root/maltose-size-backup-20261222-221259/` 后同步 4 个文件并执行 `reaction-packs-picker-size@1`；提交 `0f1238e`/`bb4c95e`/`11c797c` 合并 `9d6471e` 推送 develop，Deploy Staging 成功，dev 验收通过。
- 2026-12-22：修复原图灯箱 Escape 同时关闭选择器：`175c3c1` 合并 `4d7e572` 推送 develop，Deploy Staging 成功，dev 复验通过。用户指示开发期 WP 侧变更与数据迁移在最终发版时统一整合为一个数据迁移（已登记 §8 WP 变更台账）。

---

## 0. 已确认决策与边界

- **交付顺序与验收**：先完成两个线上 bug 修复与开发站点提示/版本日志（便于 dev 验收），再按 **i18n → 顶栏/左侧栏实时预览 → 说说标签/标签页/搜索 → SSE 稳定性** 顺序开发；所有阶段先合入 `develop` 并部署到测试站 **`dev.styunlen.cn`** 验收（可按阶段验收，也可整包验收）；dev 验收通过后必须经**你本人亲自验收审核批准**，再**最后统一发版**到生产，不按阶段单独上线生产。
- **开发站点提示与版本日志**：仅开发站点 `dev.styunlen.cn` 在 Header 顶部显示可点击文字「这里是开发站点」，点击弹窗展示正在开发的功能；开发站点 Header 顶部右侧工具栏提供「版本日志」文字入口，线上站点在设置抽屉 `SettingsDrawer` 提供「版本日志」文字入口，点击均弹窗展示最新日志（含「查看全部」链接到 `/changelog`）；版本日志维护在 `content/changelog/*.md`，完整历史页为 `/changelog`。
- **i18n**：中文默认 + 英文；`?lang=en` + `maltose_lang` cookie；文章/说说/评论正文保持原语言，不做机器翻译；一期覆盖 Astro 公开页面、共享 UI、`apps/admin` React 后台、主题自有后台文案；WordPress 原生后台框架/第三方插件用 WordPress 自带语言包，邮件模板暂不翻译。
- **顶栏/左侧栏**：保留现有模块化左侧栏编辑与预览；顶栏只编辑 `primary` 菜单的选择/显隐；在 WordPress Customizer 菜单面板编辑分配给顶栏的菜单项（增删改、排序）时 Astro 预览实时刷新；站点标题、右侧图标/按钮、整体布局不变；删除未使用的 `footer` 菜单位置。
- **说说标签**：独立 `moment_tag` taxonomy；标签写在**正文底部**（如 `#标签1 #标签2`）；`/moments` 顶部不加标签 chips；需要独立标签归档页 `/moments/tag/<slug>` 和全部标签索引页 `/moments/tags`；编辑页提供标签面板并与正文底部标签同步；历史说说回填。
- **内容接口路线**：不做全站内容抽象重构。保留 `post`/`moment` 各自 CPT、GraphQL 查询与模板；只补 `/search` 的 `moment` 类型、`moment_tag` 和标签筛选；评论/reactions/SSE 复用现有 `objectType: post|comment|moment` 交互层。
- **SSE**：先修稳现有 SSE（nginx 专用 location + 心跳约 10s + EdgeOne/HTTP2 长连接验证），保留 30s 轮询兜底；不直接重写传输层。只有仍不稳定时，才在同一订阅接口下增加 WebSocket 作为主传输（另行评估/审批），保留 SSE/轮询降级。
- **不做**：不删测试数据（757 条分页测试数据、测试页、3 个测试表情包等）；不动业务数据；不清理生产 PM2 日志（另行确认）；不做公共讨论室 UI。

---

## 1. 阶段 0：两个线上 bug 修复（先完成，随统一发版上线）

### 1.1 表情包媒体库报错

**根因**：`apps/admin` 由 Vite 按 ES module 语义打包（无外层 IIFE），但 `MaltoseAdminApp::enqueueAssets()` 用 `wp_enqueue_script()` 以经典脚本加载。bundle 顶层的 `var wp = !1`（打包进来的库内部变量）在经典脚本里变成全局赋值，覆盖了先前加载的 `window.wp`，导致 `wp.hooks`/`wp.i18n`/`wp.element` 全部丢失。随后 `media-views.min.js` 在注册 `wp.media.view.AttachmentsBrowser` 前读取 `wp.i18n.__` 抛错，media-views 初始化中断；但 `MediaFrame.Select.browseContent` 已注册。点击“从媒体库选择”时 `browseContent` 执行 `new wp.media.view.AttachmentsBrowser(...)`，因该构造函数未注册而报 `is not a constructor`。已用生产完整脚本序列在本地浏览器复现该链路。

**改动**：
1. `apps/admin/vite.config.ts`：将构建输出改为单文件 IIFE（`rollupOptions.output.format = "iife"`，如涉及动态 chunk 设置 `inlineDynamicImports: true`/`modulePreload: false`），确保所有顶层变量（包括 `wp`）被函数作用域包裹，不再污染全局。
2. `wordpress-theme/includes/class-admin-app.php`：先调用 `wp_enqueue_media()`，再入队后台脚本；给 `maltose-admin-app` 声明 `media-editor` 依赖，保证媒体脚本与 `_wpMediaViewsL10n` 先于后台脚本执行；保留 `wp_localize_script(MaltoseAdminConfig)`。
3. 重新构建 `wordpress-theme/assets/admin/admin.js`（以及改变的 CSS）；可加一条轻量构建回归检查（确认输出以 IIFE 开头、无顶层 `var wp` 声明）。

**验证**：`bun run build:admin`；检查 `admin.js` 顶层无泄漏；在浏览器加载后台页确认 `typeof wp.i18n === "object"` 且 `typeof wp.media.view.AttachmentsBrowser === "function"`；打开表情包新增表情 → 「从媒体库选择」→ 选择图片并保存成功；其它 wp-admin 页面和媒体库正常。

**回滚**：恢复上一版 `admin.js`/`admin.css` 与 `class-admin-app.php`；无数据库变更。

### 1.2 说说 1593 编辑无效

**根因**：数据库 `wp_posts` 中 ID 1593 已是 `post_type=moment`（标题「鬼天气」），但 Memcached 对象缓存 `posts` 组仍保留迁移前的旧对象（`post_type=shuoshuo` 的 `stdClass`）。`get_post(1593)` 命中旧缓存后返回 `shuoshuo`，而 1591 的缓存为 `moment` 正常。因此后台编辑页按未注册的 `shuoshuo` 类型处理而无效，REST `/wp/v2/moment/1593` 为 404，GraphQL `moment(id:1593)` 返回 null，前台 `/moments` 只显示 1591。WPJAM Memcached drop-in 的 `wp_cache_flush()` 依赖 `$this->mc->flush()`，可能未生效/未按 ID 清理。

**改动**：
1. `wordpress-theme/includes/class-moments.php`：
   - `migrateLegacy()` 转换后不再只依赖 `wp_cache_flush()`，对每个被转换 ID 执行 `wp_cache_delete($id, 'posts')` / `clean_post_cache($id)`。
   - 新增 `repairCachedPostTypes()`：查询所有 `post_type = 'moment'` 的 ID，先按 ID 删除 `posts` 组缓存并 `clean_post_cache()`（注意不要先调用 `get_post()`），返回检查/清理数量；幂等。
2. `wordpress-theme/includes/class-migrations.php`：注册新迁移 `moments-cache@1`（如 `id: moments-cache, version: 1`），回调 `MaltoseMoments::repairCachedPostTypes()`，说明为“清理旧 shuoshuo → moment 转换后残留的对象缓存”；不改已应用的 `interactions@1`，不改表结构。
3. 迁移执行（需单独审批）：先在 `dev.styunlen.cn` 执行 `moments-cache@1` 验收；最终统一发版到生产后，通过后台迁移页或受控 PHP 8.5 CLI 执行同一迁移，定向清除 1593 的 `posts` 缓存；不要先清空全站缓存，也不要改数据库行。

**验证**：`bun run check:php`；在 dev 验收及最终生产修复后分别检查 `get_post(1593)->post_type === 'moment'`、`/wp-json/wp/v2/moment/1593` 返回 200、GraphQL `moment(id:1593)` 返回「鬼天气」、`/moments/post-1593.html` 返回 200、`/moments` 同时列出 1591/1593、后台编辑 1593 正常；1591 行为不变。

**回滚**：PHP 改动可直接回退；迁移只清理缓存，无数据破坏；重新生成缓存即可。

**分支与验收**：按 Git Flow 从 `develop` 切 fix 分支并合并回 `develop`；先部署到 `dev.styunlen.cn` 验证两条 bug 修复（1593 场景在 dev 用等价 stale cache 或生产数据副本复现验证）；生产修复纳入最终统一发版，commit/push/部署均需单独审批。

---

## 2. 阶段 1：开发站点提示与版本日志

**目标**：开发站点（`dev.styunlen.cn`）可见“这里是开发站点”提示与开发中功能弹窗；版本日志维护在 `content/changelog/*.md`，线上与开发站点均有入口查看最新日志，并可进入 `/changelog` 查看全部版本。

**数据与渲染（Q16 A）**：
- 在仓库 `content/changelog/*.md` 维护面向用户的版本日志：每个已发布版本一个 Markdown 文件（如 `1.5.0.md`），frontmatter 含 `version`、`date`、可选 `title`，正文按“新增 / 改进 / 修复”分组；正在开发的功能用约定文件 `content/changelog/in-progress.md`（或 `status: in-progress` 条目）维护，发布时把完成条目移入对应版本文件。与内部 `docs/releases/*.md` 分开，不暴露内部部署信息。
- Astro 构建期/服务端解析这些 Markdown（按版本号/日期倒序），提供共享 loader/类型：`latestChangelog`、`allChangelogs`、`inProgressFeatures`；增加单元测试覆盖排序、frontmatter 解析、空内容/多版本。
- `/changelog` 独立页面（公开路由按约定使用单数 `/changelog`，与数据目录 `content/changelog/*.md` 保持一致）：展示全部版本日志（版本号、日期、分组条目，最新在前，支持 `#vX-Y-Z` 锚点）；复用站点布局与 i18n 词典，含标题、空态和返回链接。

**入口与弹窗（Q15 确认）**：
- 开发站点环境判断：通过站点环境标识（`SITE_ENV=staging` / `dev.styunlen.cn`，默认生产隐藏）控制；本地可通过环境变量开启调试。
- 开发站点：Header 顶部显示可点击文字「这里是开发站点」，点击打开弹窗展示 `inProgressFeatures`（正在开发的功能：标题、简述、可选目标版本）；Header 顶部右侧工具栏增加「版本日志」文字入口（移动端顶部对应区域同步提供），点击打开“最新版本日志”弹窗，内含「查看全部」链接到 `/changelog`。
- 线上站点：不显示开发站点提示与 Header 版本日志入口；在设置抽屉 `SettingsDrawer`（顶栏齿轮图标 / 「我的 → 设置」打开）中增加「版本日志」文字入口，点击打开同一个“最新版本日志”弹窗，内含「查看全部」链接到 `/changelog`。
- 共用 `ChangelogDialog` 弹窗组件（焦点管理、Esc/遮罩关闭、桌面与移动端适配）与 Markdown 安全渲染（复用现有 sanitize 策略，不执行 Markdown 中的脚本）；文案加入 i18n 词典（本阶段写 zh/en key，英文词条随阶段 2 校验补齐）。

**发布流程**：每次新版本发布时在 release 分支更新 `content/changelog/<version>.md`，清理 `in-progress` 已完成条目；发版检查清单加入该项。

**验证**：changelog loader 单元测试；dev 站点浏览器验证 Header 顶部「这里是开发站点」提示与开发中功能弹窗、Header 右侧「版本日志」入口与弹窗「查看全部 → /changelog」、`/changelog` 全部版本页面；模拟 production 环境验证开发提示与 Header 入口隐藏、设置抽屉「版本日志」入口打开同一弹窗；桌面/移动端、中英文文案正常。

---

## 3. 阶段 2：i18n 一期（中文默认 + 英文）

### 实施记录（2026-12-23，本地方案已批准）

- **done（基础与专项检查）**：盘点 23 个 Astro 页面入口、12 个 React 后台页面及主题自有界面。共享类型安全词典、请求级语言解析和导航辅助函数已落地，规则见 ADR-0071。路由、并发语言、请求错误与收藏专项测试 39 项通过（`.omo/tmp/i18n-routing.log`）。Web 类型检查基线 41 条（`.omo/tmp/i18n-web-before.log`）。
- **done（本地实现）**：桌面 `SiteHeader` 与手机 `MobileChrome` 顶栏在主题按钮旁加入目标语言按钮（`EN`/`中`），保留路径、查询与锚点；站内默认路径与默认中文名称同时匹配时才翻译 WP 菜单，自定义名称、内容及管理员配置不译。覆盖导航/设置、公开内容页、归档/检索/统计、账户/消息、评论/表情/反应、提示与错误；`relative-time` 沿用 core 的时区与日历切分并适配英文单复数。后台 12 页就近切换，保留未保存表单和当前页，读写同主机 `maltose_lang`；装饰包名、清单字段/说明/选项、状态原因、农历摘要与校验错误在显示层翻译稳定 ID，未知包回退清单文案。主题自有后台只对 `maltose` 文本域按 cookie 加载英语词条，Customizer JS 从 `maltoseCustomizerConfig.i18n` 读取，不改全局 WP locale、业务数据或 API 契约。ADR/CONTEXT/术语及 WP 台账已同步。
- **done（本地验证）**：共享词典键/占位符与非空检查；`bun --bun run test`（Web 59 文件/313 项、core 11 文件/63 项、blocks 3 文件/12 项）通过；`bun x tsc --noEmit -p apps/admin/tsconfig.json` 退出码 0；Web `tsc` 仅原有 41 条、无新增；`bun run build`、`bun run build:admin`、`bun run check:php`（47 文件）和 `git diff --check` 通过。后台轻量单测 5 项通过。证据见 `.omo/tmp/i18n-final-*.log`。
- **done（本地浏览器与 HTTP）**：本地构建 + mock WP 验证默认中文共享缓存不变，显式 `?lang=en`、写语言偏好和英文 302 使用 `private, no-store` 与 `Vary: Cookie`；API 不参与语言跳转，无循环；12 个并发中英文 SSR 响应一致。Playwright 1440×900、390×844、320px 下顶栏无重叠/横向溢出，切换保留查询与锚点、刷新保持，正文不变；设置抽屉与预览横幅包名英文化；后台切换保留未保存表单、刷新保持 cookie，12 页英文标题与装饰设置无残留中文。服务端运行时的 `node:async_hooks` 未进入浏览器产物。
- **done（dev 部署）**：按「批准」提交 `c1a214e`（`feature/i18n-zh-en`），非快进合并 `develop@40b8795` 并推送；Deploy Staging run `51257765711` 的 Test & Build 与 Deploy to Staging 均成功（日志 `.omo/tmp/i18n-deploy-run.log`）。`dev.styunlen.cn/api/health` 指向 `40b8795`；dev 中文默认返回 `zh-CN`、`public, s-maxage=30, stale-while-revalidate=120`，`?lang=en` 返回 `en`、`private, no-store`、`Vary: Cookie` 及 `maltose_lang=en` Cookie，英文 cookie 无参数请求 302 到 `?lang=en`。
- **done（共享 WordPress 同步）**：同步前只读核对无不一致（本地 HEAD 与线上 9 个基线文件 MD5 一致，`includes/i18n/en.php` 不存在）。备份到 `/root/maltose-i18n-backup-20261223-133631/` 后同步 10 个文件（`functions.php`、`includes/i18n/en.php`、`includes/class-{admin-app,admin-settings,announcements,moments,customization}.php`、`assets/customizer/customizer-controls.js`、`assets/admin/admin.{js,css}`），远端 MD5 与本地一致、owner `www:www` 644；生产 PHP 8.6.0 lint 全部通过；`styunlen.cn` 首页 200，线上带 `?nocache=1` 拉取 `admin.js`/`admin.css` 与本地 MD5 一致（无参数 URL 被 CDN 旧缓存命中，后台通过 `filemtime` 版本参数取新包）。无选项、表或迁移变更。
- **pending（验收与上线另审）**：真实 WordPress 后台与 Customizer 的英文切换由你本人在 dev/共享 WP 验收（本机无 PHP CLI，线上仅做 PHP lint 与存活检查）；生产 Web 仍为 `v1.5.0`，尚未发布阶段 2；最终发布前需在 EdgeOne 实测英文参数/Cookie 的缓存隔离。Web 构建客户端 JS 合计约 24.08 MB（gzip 5.50 MB）；后台 `admin.js` 从 736,834 B/gzip 239,112 B 增至 819,274 B/gzip 263,958 B。
- 不改正文、管理员自定义内容、WP 核心/第三方/用户语言、邮件/通知模板、数据、API 契约、小程序或 CDN。无迁移，撤回本阶段代码和产物即可回退。未授权提交、推送、部署或同步共享 WP。
- **验收（2026-12-23）**：用户确认「验证通过」，dev 双语切换、共享 WordPress 同步与缓存头验收通过；阶段 2 状态记为 done（待统一发版）。

**范围**：
- Astro 公开页面与共享 UI 的全部静态文案：导航/页头、移动端抽屉、首页、文章/页面模板 UI、归档/标签/分类/搜索、说说、评论/段落评论、reactions/表情选择器、登录/me/统计/时间线、空态/错误/分页/Toast 等。
- `apps/admin` React 后台全部界面文案：侧栏分组、各页面标题/按钮/表单/空态/弹窗/Toast/错误提示。
- 主题自有后台文案：CPT/taxonomy 标签、Maltose 菜单、主题后台通知、Customizer 自定义控件/区块标签与 JS 提示。
- 不翻译：文章/页面/说说/评论正文、WordPress 核心与第三方插件界面、邮件/通知模板。

**实现**：
1. 在 `@maltose/shared` 抽象共享 i18n 运行时（`UiLang`、`t(key, vars, lang)`、`createI18n`）；`apps/web/src/lib/copy.ts` 重命名为 `apps/web/src/lib/i18n.ts`（同步更新全部 import），`apps/admin` 建立自己的 zh/en 词典并复用同一运行时，避免两份实现。补齐 `en` 词典，增加 zh/en key 对齐测试。现有 `CopyKey`（UI 文案词典 key 的联合类型）统一改名为 `TranslationKey`，同步更新引用。
2. `apps/web/src/middleware.ts`：
   - 语言解析顺序：`?lang=en|zh` > `maltose_lang` cookie > 默认 `zh`；`?lang=` 请求写入 cookie；`Astro.locals.lang` 供页面/组件使用。
   - `<html lang>` 按语言输出 `zh-CN` / `en`（修正 `MainLayout.astro` 当前硬编码 `lang="en"`）。
   - 防止 EdgeOne 共享缓存串语言：非默认语言使用显式 `?lang=en` URL；若 cookie 为 `en` 且页面 GET/HEAD 请求没有 `lang` 参数，中间件 302 到带 `lang=en` 的同一路径（保留其他 query，排除 `/api/`、SSE、静态资源与文件请求）；非默认语言页面响应设置 `Cache-Control: private, no-store`、`Vary: Cookie`，默认中文页面沿用现有 HTML 缓存策略。
3. 切换入口：
   - 前台：桌面端 `SiteHeader.tsx` 和移动端 `MobileChrome.tsx` 顶栏主题按钮旁显示目标语言 EN / 中；切换时写当前主机 cookie 并导航到目标语言的当前 URL（en 带 `?lang=en`，zh 去掉 `lang`）。
   - 后台：`apps/admin` 侧栏/顶栏增加语言切换（与主题切换按钮并列），读写同一 `maltose_lang` cookie，立即切换界面文案，不改 WordPress 用户资料语言。
4. 主题 PHP/JS 自有后台文案：当 cookie `maltose_lang=en` 时，仅对 `maltose` 文本域加载英文翻译（不修改全局 WP locale，避免影响核心与插件）；`customizer-controls.js` 的硬编码中文改为从 `maltoseCustomizerConfig.i18n` 读取。

**验证**：
- 单元测试：所有 `TranslationKey` 在 zh/en 均有值；`t()` 变量替换正确；middleware 语言解析（优先 query、写 cookie、en 跳转、排除 API）。
- 浏览器验证：桌面/移动端切换中英文，刷新后保持；`?lang=en` 与 cookie 行为正确；`<html lang>` 正确；前后端空态/错误/按钮/分页全部切换；文章/说说/评论正文保持不变；`apps/admin` 切换后全部页面文案变英文；WordPress 原生后台仍按用户语言显示；检查缓存头不串语言。

---

## 4. 阶段 3：顶栏/左侧栏自定义编辑与实时预览

**范围与约束**：保留现有模块化左侧栏编辑与预览；顶栏只做 `primary` 菜单的选择/显隐与菜单项实时预览；站点标题、右侧控制、整体布局不变；删除未使用 `footer` 菜单位置。

**改动**：
1. `wordpress-theme/functions.php`：`register_nav_menus()` 只保留 `primary`，删除 `footer` 位置；检查并更新相关注释/引用。
2. `wordpress-theme/includes/class-customization.php`：
   - Customizer 注册设置/控件 `maltose_nav_menu`：选项包含 `primary`（跟随主菜单位置）、`0`（隐藏顶栏菜单）及现有菜单 term ID；`sanitize_callback` 复用 `MaltoseSiteConfig::sanitizeNavMenu`。
   - `savePreviewDraft()` / `frontendPayloadFromValues()` 扩展草稿 payload：包含 `nav_menu` 选择值，以及由 Customizer 传来的菜单项快照规范化生成的 `navMenu` 结构（与 GraphQL `MaltoseNavMenu` 同形：id/name/menuItems.nodes[{label,uri,url,order}]）。服务端对标题/URL/顺序做清洗，只接受已登录且有权限的 Customizer 会话。
   - 保持已有 head/footer/sidebar 预览逻辑与草稿 token 流程不变。
3. `wordpress-theme/assets/customizer/customizer-controls.js`：
   - `SETTINGS` 增加 `nav_menu`；监听 `nav_menu` 控件变化及菜单面板相关 setting 变化（`nav_menu_item[...]`、菜单位置/菜单 term 变化），收集当前选中/分配给顶栏的菜单项快照（标题、URL、排序、父级），防抖 POST 到现有 `/customization/preview` 草稿端点并刷新预览 iframe。
   - 处理：增删菜单项、改名、改 URL、排序、选中另一菜单、选 `0` 隐藏、新建菜单后分配；只改非顶栏菜单时尽量不刷新预览。
4. `apps/web/src/layouts/MainLayout.astro`：当 `maltose_customize_preview` 草稿存在且包含 `navMenu` 时，用 draft 的 `navMenu` 覆盖 `primaryMenu`；保留 `private, no-store` 与 `noindex` 响应头；模板和 `SiteHeader` 渲染结构不变。

**验证**：本地/测试站 Customizer：切换菜单/隐藏即时更新 Astro 预览 iframe；在菜单面板增删改/排序已分配给顶栏的菜单项，预览刷新并显示新菜单；左侧栏模块编辑预览仍正常；发布后前台、后台 `SiteConfigPage` 与 GraphQL 读取一致；`footer` 菜单位置从外观→菜单中消失；页面标题/右侧按钮/布局无变化。

### 实施记录（2026-12-23，方案已批准）

- 分支：`feature/customizer-nav-menu-preview` 基于 `develop@aeec97a`；本地实现与验证完成并已提交推送，尚未合并 `develop`、部署 dev 或同步共享 WP。
- **本地实现**：`functions.php` 只保留 `primary` 菜单位置并清理 `页脚菜单` 英语词条；`MaltoseSiteConfig` 抽出 `deriveNavMenuUri()` 与 `sanitizeNavMenuSnapshot()`，供现有 GraphQL 输出和预览草稿共用 URL→URI 规则；`MaltoseCustomization` 注册「顶部导航」section 与 `maltose_nav_menu` 控件（复用 `sanitizeNavMenu`），草稿 payload 增加 `navMenu`（隐藏/无菜单为 `null`；旧客户端未携带导航字段时不覆盖已发布菜单）；`customizer-controls.js` 从 `wp.customize` 设置收集当前/primary 菜单快照（含新建菜单负占位 ID），只对相关菜单设置触发既有 400ms 防抖刷新；`apps/web/src/lib/customization.ts` 解析 `navMenu`（区分缺失属性与 `null`），`MainLayout.astro` 在草稿显式携带时覆盖 `primaryMenu` 并保留 `private, no-store` / `noindex`。同步更新 ADR-0069、CONTEXT 与 `includes/i18n/en.php` 新文案。
- **本地验证**：`apps/web/src/lib/customization.test.ts` 覆盖 `navMenu` 正常/隐藏/旧草稿缺失/非法节点；新增 `apps/web/src/lib/customizer-controls.test.ts` 以 JSDOM 模拟 `wp.customize` 覆盖隐藏、排序、无关菜单不刷新、新建菜单分配 primary、指定菜单与删除。`bun --bun run test` 通过（Web 60 文件/319 项、core 11/63、blocks 3/12，日志 `.omo/tmp/stage3-tests.log`）；`bun --bun run build` 退出 0（`.omo/tmp/stage3-build.log`）；`bun run check:php`（47 文件）、`node --check`、`git diff --check` 通过；Web `tsc` 仅既有 41 条、无新增，`apps/admin` tsc 退出 0。本地 Astro 构建 + 桩端点验证预览 URL 覆盖 `primaryMenu`（`Preview Home/Docs`）、`null` 隐藏、旧草稿保留已发布菜单，且均带 `private, no-store` 与 `noindex`（`.omo/tmp/stage3-preview.log`）。真实 WordPress Customizer 与发布后 GraphQL/REST 一致性需获批同步共享 WP 后验收（本机无 PHP CLI）。
- **done（dev Web 部署）**：按「部署到 develop」将 `feature/customizer-nav-menu-preview`（`49c2bd5`）非快进合并 `develop@64486b4` 并推送；Deploy Staging run `51271778610` 的 Test & Build 与 Deploy to Staging 均成功（`.omo/tmp/stage3-deploy-run.log`）；`dev.styunlen.cn/api/health` 指向 `64486b4`，dev 首页 200 且中英文页面正常。部署记录提交 `6082f10`，Deploy Staging `51272126874` 成功，dev 健康接口指向 `6082f10`。
- **done（共享 WordPress 同步）**：按「批准」同步前只读核对 5 个文件（`functions.php`、`class-site-config.php`、`class-customization.php`、`includes/i18n/en.php`、`assets/customizer/customizer-controls.js`）与 `aeec97a` 基线 MD5 完全一致，无漂移；备份 `/root/maltose-customizer-backup-20261223-162834/` 后同步上述 5 个文件，远端 MD5 与本地一致、owner `www:www` 644；生产 PHP 8.6.0 lint 全部通过；`styunlen.cn` 首页与 `/wp-json/` 返回 200；带版本参数的 Customizer 脚本 MD5 与本地一致（`1a09b7d1…`，无参数 URL 仍被 CDN 旧缓存命中，Customizer 通过 `filemtime` 版本参数取新文件）。无选项、菜单数据、表或迁移变更；未执行迁移。
- **调试与真机验收（2026-12-23）**：用户反馈「改菜单项名称和排序不会动态刷新」。在已登录的真实 WordPress Customizer 中复现：`nav_menu_item` 变更已正确触发草稿 POST（`nav_menu_snapshot` 含新标题/新顺序），iframe 也带上新 token 重载；根因是生产 Web 仍为 `v1.5.0`（`eab1dca`），其 `MainLayout` 不含阶段 3 的 `navMenu` 预览覆盖，而 Customizer 默认预览固定加载生产 `https://styunlen.cn/`。按用户批准的修订方案，将当前 `develop@c83f700` Web 构建临时上传生产替换 `apps/web/dist` 并 `pm2 reload maltose-production` 后，已登录浏览器实测：改名、排序、隐藏/恢复导航均即时反映在预览 iframe，无页面错误；未发布任何菜单或选项，测试 transient 已清理。用户确认「验收完毕, 没有问题」。随后从备份 `/root/maltose-tempweb-backup-20261223-190717/dist.tar.gz` 原样恢复生产 Web 并 reload，`/api/health` 回到 `eab1dca`、生产首页 200、页面无临时中英文切换按钮或开发提示；临时上传目录已清理，备份保留。未修改阶段 3 源码；生产统一发版后默认 Customizer 预览即可直接命中阶段 3 Web。
- **待统一发版**：阶段 3 状态 done（验收通过）；最终统一发版、生产 Web 更新及 EdgeOne 另审。

---

## 5. 阶段 4：说说独立标签、归档页与搜索

**数据模型**：
- `wordpress-theme/includes/class-moments.php` 注册独立 taxonomy `moment_tag`（仅挂 `moment`、非层级、`show_ui`、`show_in_rest`、`show_in_graphql`：`moment_tag` / `MomentTag` / `MomentTags`；标签文案走 i18n）。不复用 `post_tag`，不注册 rewrite 前端路由（由 Astro 负责 `/moments/tag/<slug>`）。

**编辑与同步**：
1. 说说 Gutenberg 编辑页出现「说说标签」分类面板（可搜索/新建/删除 `moment_tag`）。
2. 保存时解析正文**底部**的连续话题段：从内容末尾去除空白与空块后，提取末尾连续的 `#标签` token（支持中文/英文/数字/下划线/连字符，`#` 前为行首或空白；忽略代码块/链接内文本）；不大段剥离正文文本。
3. 与面板提交的 taxonomy 词条双向同步：用 post meta 保存上次正文标签解析快照，比较本次“正文底部标签是否变化 / 面板词条是否变化”，以发生变化的一侧为准同步，避免互相覆盖；自动保存/revision/auto-draft 跳过；内容不因保存被改写。
4. 新增幂等迁移 `wordpress-theme/includes/class-migrations.php` 注册 `moment-tags@1`：扫描现有 `moment`（当前含 1591、1593 等）解析正文底部标签并写入 `moment_tag`，记录数量，清理相关 post 缓存；先在 `dev.styunlen.cn` 执行验收，最终统一发版时再在生产执行。

**前台**：
- 列表/详情：说说卡片与详情中的正文底部 `#标签` 保留原文并渲染为指向 `/moments/tag/<slug>` 的可点击链接；通过编辑页面板添加但正文未出现的标签在内容下方以标签链接补齐（去重）；`/moments` 顶部**不加**标签 chips。
- `/moments/tag/[slug]`（SSR，`prerender=false`）：独立标签归档页，标题 `#标签名`，复用说说列表卡片与分页（`after` cursor），空态/404 处理，提供返回 `/moments` 与全部标签索引的链接；`/moments/tags`：全部标签索引页，展示标签名与数量，链接到各标签页；标签页之间/索引页互相可达。
- 数据层 `apps/web/src/lib/moments.ts` 增加 `getMomentsByTag(slug, after)` / `getMomentTags()`（WPGraphQL `taxQuery` 按 `MOMENT_TAG` slug 过滤、`momentTags` 查询标签及 count）；说说卡片数据带上标签链接所需信息。

**搜索**：
- `packages/core/src/search.ts`：`SEARCH_TYPES` 增加 `moment`，`SEARCH_TYPE_LABELS` 增加「说说 / Moments」，归一化函数支持 moment 结果字段。
- `apps/web/src/api/ssr/posts.ts` / `siteSearchQuery`：补充查询 `moments(where: { search: ... })`，统一归一化为搜索条目（标题/摘要/日期/URL/评论数）。
- `apps/web/src/pages/search.astro`：支持 `type=moment` 筛选、“说说”结果分组与空态文案；rest 页面沿用现有分页/高亮。
- reactions/comments/SSE 继续复用现有 `objectType: "moment"` 组件与接口，不新建另一套交互。

**验证**：解析器单元测试（中英文标签、数字、底部空白/HTML 块、代码块忽略、正文中间 `#` 不误判、面板与正文双向同步）；`bun run test`、`bun run build`；GraphQL 查询验证；`/moments` 无标签 chips；卡片/详情标签跳转、标签归档分页、`/moments/tags` 索引；`/search` 命中说说并支持类型筛选；说说评论/reactions 正常。

### 实施记录（2026-12-23，方案已批准）

- 分支：`feature/moment-tags` 基于 `develop@4bcbc20`；本地实现与验证完成并已提交推送，待同步共享 WP、执行迁移与部署 dev。
- **WordPress**：`class-moments.php` 注册 `moment_tag` taxonomy（`MomentTag`/`MomentTags`，无 rewrite/query var）；新增 `class-moment-tags.php` 实现底部标签解析、`wp_after_insert_post` 双向同步（meta 快照、自动保存/修订/auto-draft 跳过、重入保护、两侧变更时正文优先）与幂等 `migrateExisting()`；`class-migrations.php` 注册 `moment-tags@1`（未执行）；`includes/i18n/en.php` 补充标签与迁移英文文案。
- **Web**：新增 `apps/web/src/lib/moment-tags.ts` 镜像解析/内联链接/面板补充标签与 block 转换；`MomentCard.astro` 复用于 `/moments` 与 `/moments/tag/[slug]`；新增 `/moments/tags` 索引页；`moments.ts` 增加标签字段、按 tag 查询与标签列表；`MomentDetail.astro`/`article-bundle.ts`/`getNodeByURI` 接入 `momentTags`；`search` 支持 `type=moment`（见子任务改动）；`content.ts` 新增说说标签归档文案。
- **本地验证**：`bun --bun run test` 通过（Web 61 文件/330 项、core 11/65、blocks 3/12，日志 `.omo/tmp/stage4-tests.log`）；`bun --bun run build`、`bun run build:admin`、`bun run check:php`（48 文件）、admin tsc、`git diff --check` 通过，Web tsc 无新增（仍 41 条既有）；PHP 8.6 CLI 通过 stdin 桩执行解析器 10 组向量与同步/迁移四场景 harness（不改远端文件）通过。真实 WordPress 编辑器同步、GraphQL schema 字段/枚举（`MOMENT_TAG`、`momentTags`、`taxArray`）与迁移结果待获批同步共享 WP 后验证；PHP 8.6 CLI 未在本地执行，真实 WP 侧尚未验收。
- **done（共享 WordPress 同步与迁移，2026-12-23）**：按「批准」提交并推送 `feature/moment-tags`（`7754f88`、`a4bb8a3`、`eaf1a32`），非快进合并 `develop@a412c76`并部署 dev，Deploy Staging `51354426605`（`bc00b71`）与 `51355398314`（`a412c76`）均成功，dev 健康接口指向 `a412c76`。共享 WP 同步前核对 4 个基线文件与 `4bcbc20` 一致、`class-moment-tags.php` 不存在，无漂移；备份 `/root/maltose-moment-tags-backup-20261223-221604/` 后同步 `functions.php`、`includes/class-moments.php`、`includes/class-moment-tags.php`、`includes/class-migrations.php`、`includes/i18n/en.php`（远端 MD5 与本地一致、owner `www:www` 644，PHP 8.5.13 与 8.6.0 `php -l` 均通过）。WordPress 已注册 `moment_tag`（GraphQL `MomentTag`/`MomentTags`）；实测 WPGraphQL 2.x 的自定义 post type `where` 参数不提供 `taxQuery`，因此 Web 标签归档改用已验证有效的 `momentTag(id: $slug, idType: SLUG).contentNodes(...)` 查询（`a4bb8a3`）。执行幂等迁移 `moment-tags@1`：首次 `moments=2, with_tags=0, updated=0, terms=0`，第二次 `already=true`；两个现存说说均无底部标签，未创建词条、未改写正文，仅写入空快照 meta。dev 实测 `/moments`、`/moments/tags`（空态）、`/moments/tag/nonexistent-tag`（404）、`/search?q=Github&type=moment`（命中说说分组）与 `/moments/post-1591.html` 均 200/正常；修复了标签索引空态文案 key 拼写（`eaf1a32`）。真实编辑页分类面板与带标签的保存/渲染因现有两个说说无底部标签，待你添加/编辑测试说说验收。
- **done（用户验收与说说详情灯箱补充修复，2026-12-24）**：用户确认阶段 4 本地验收通过。用户另报说说详情页图片灯箱未生效：根因 `ArticleImageLightbox.tsx` 的 `BODY_SELECTOR` 只匹配 `article.post-content, article.page-content`，未包含 `article.moment-detail .moment-content`，导致点击图片 `resolveSurface()` 返回 null；已在 `fix/moment-detail-lightbox` 提交 `acf974f`（选择器扩展 + CONTEXT 说明），本地构建与 dev 均验证 `/moments/post-1593.html` 图片可打开灯箱且 Esc 关闭；该提交已随阶段 5 合并 `develop@32fb0a4` 部署 dev。最终统一发版与 EdgeOne 另审。


---

## 6. 阶段 5：SSE 稳定性修复

**代码改动**：
1. `apps/web/src/pages/api/events/stream.ts`：心跳从 `25_000ms` 缩短到 `10_000ms`；保留初始 `: connected`、`post:<id>` 频道校验、20 频道上限、登录用户私有频道；确保响应头 `Content-Type: text/event-stream; charset=utf-8`、`Cache-Control: no-store, no-transform`、`Connection: keep-alive`、`X-Accel-Buffering: no`；完善 abort/cancel 清理。
2. `deploy/nginx/maltose-locations.conf`：核对并保留 SSE 专用 location（`location = /api/events/stream`：`proxy_http_version 1.1`、`proxy_buffering off`、`proxy_cache off`、`gzip off`、`proxy_read_timeout 1h`、`proxy_send_timeout 1h`、必要时 `proxy_set_header Connection ""`）与 `location = /api/internal/events { deny all; }`；确保 `maltose_document|maltose_document_uri` query 白名单保持生效。
3. nginx 同步分两步：先在 `dev.styunlen.cn` 上线并验证 SSE 专用 location 与 `/api/internal/events` 拒绝块；最终生产统一发版时，备份生产 `/usr/local/lighthouse/softwares/maltose/maltose-locations.conf`（当前只补了 query 白名单），写入后在批准窗口执行 `nginx -t` 并 reload。
4. `sse-client.ts` 保留现有单一共享 EventSource + 30 秒轮询兜底，不加协议复杂度；仅当上述修复后 EdgeOne/HTTP2 仍周期性断开时，再立项在同一订阅契约后增加 WebSocket transport（保留 SSE/轮询降级），另行方案与审批。

**验证**：`deploy/nginx` 配置检查与 `nginx -t`；先在 `dev.styunlen.cn` 通过 `curl -N --http2 "https://dev.styunlen.cn/api/events/stream?channels=post:1591"` 持有 3 分钟以上，确认约每 10s 收到 `: ping`、无中断；浏览器 DevTools EventSource 持续连接；双浏览器窗口验证评论提交后另一端评论区实时更新；30s 轮询兜底仍可用；`/api/internal/events` 公网不可访问；文章与说说评论订阅均正常。最终发版到生产后按同一脚本复验。

### 实施记录（2026-12-24，方案已批准）

- **实现**：`apps/web/src/pages/api/events/stream.ts` 的 10s 心跳、初始 `: connected`、频道白名单/20 上限、登录用户频道、headers 与 abort/cancel 清理已在前期完成并复核；`sse-client.ts` 保持单例 EventSource、页面 hidden 主动 close、visible 自动重建并分发 open（`post-events` 映射 `stream.open` 触发补偿刷新），失败仍降级 30s 轮询。`deploy/nginx/maltose-locations.conf` 的 SSE 专用 location 增加 `proxy_set_header Connection "";`（覆盖 proxy include 的 upgrade）与 `proxy_send_timeout 1h;`，保留 `proxy_buffering off`、`proxy_cache off`、`proxy_read_timeout 1h`、`gzip off`、internal events deny 与 document query 白名单。
- **测试与本地验证**：`stream.test.ts` 补 Connection 头断言与 reader cancel 释放订阅测试；`sse-client.test.ts` 补页面 hidden→visible 自动重建单连接并触发 open 测试。`bun --bun run test` 通过（Web 61 文件/332 项、core 11/65、blocks 3/12，日志 `.omo/tmp/stage5-tests.log`）；`bun --bun run build`、`bun run check:php`（48 文件）、`git diff --check` 通过，Web tsc 无新增（仍 41 条既有）。本地构建服务 36s SSE 实测：`post:1591` 与 `decorations` 均返回 200、`text/event-stream; charset=utf-8`、`no-store, no-transform`、`X-Accel-Buffering: no`，收到 `: connected` 及约 10.0s/20.0s/30.0s 的 `: ping`（`.omo/tmp/sse-local-test.log`）；Playwright 实测本地说说详情页仅 1 个共享 EventSource（`channels=decorations,post:1591`、`readyState=1` OPEN、3 个注册）无页面错误。
- **done（dev 部署与 dev nginx 更新，2026-12-24）**：按「批准推送部署」提交 `acf974f`（灯箱修复）与 `f039ec2`（阶段 5），非快进合并 `develop@32fb0a4` 并推送；Deploy Staging `51408053393` 成功，`dev.styunlen.cn/api/health` 指向 `32fb0a4`。dev nginx 配置备份 `/home/styunlen/nginx.conf.bak-20261224-023519` 后写入 SSE 专用 location（`/api/internal/events` deny、`/api/events/stream` 不缓冲/不缓存/不 gzip、读写 1h、清除 Connection upgrade），`docker exec nginx nginx -t` 通过并 reload。dev 实测：`post:1591` 与 `decorations` 分别保持 185s，均收到 `: connected` 与 18 次约 10s `: ping` 无中断（`connection: keep-alive`、`text/event-stream; charset=utf-8`、`no-store, no-transform`）；公开 `/api/internal/events` 返回 403；Playwright dev 页面单一 EventSource 为 OPEN（`decorations,post:1591`、3 个注册）；dev `/moments/post-1593.html` 点击正文图片灯箱打开、Esc 关闭正常。真实双浏览器评论提交的端到端联动和 30s 轮询降级尚未以测试评论实测，留待用户验收；生产 nginx 与最终统一发版另审。

---

## 7. 跨阶段检查、发布与文档

- **分支、dev 验收与统一发版流程**：各阶段按 Git Flow 从 `develop` 切 feature/fix 分支并合并回 `develop`；每阶段合并后部署到 `dev.styunlen.cn` 验收（dev 部署也需单独审批），记录验收结果；全部阶段在 dev 验收通过后，**需经你本人亲自验收审核并明确批准**，再从 `develop` 切 release 分支，按 Git Flow 合并 `main` 后立即回合并 `develop`，**一次统一发版**到生产。commit/push/PR/部署/生产迁移/nginx reload 均需单独明确审批。
- **本地检查**：按改动跑 `bun run check:php`、`bun run build:admin`、`bun run build`、`bun run test` 及新增的解析器/i18n/middleware 单元测试；每阶段检查 diff 仅含批准范围。
- **生产操作原则（最终统一发版时）**：仅在经你本人验收审核并明确批准发版后执行；沿用单次 SSH ControlMaster 会话；操作前备份受影响文件（主题 PHP/JS、nginx 配置、必要选项/数据）；先只读验证再执行变更；不清理测试数据、不删业务数据、不清理 PM2 日志；所有生产变更需审批后执行。
- **文档同步**：更新 `docs/adr/0069-theme-customization.md`（顶栏 Customizer 预览、删除 footer 菜单位置）、i18n 与 `moment_tag`/搜索相关 ADR/术语、SSE nginx/超时说明，以及 `docs/releases/` 对应版本记录；开发完成前不编写发布结论。
- **主要风险**：
  1. i18n 的 CDN 缓存串语言：用显式 `?lang=en` URL + 非默认页不共享缓存保底，实施后需在生产 EdgeOne 实测。
  2. Customizer 菜单项快照依赖 `wp.customize` 的 nav menu setting，需覆盖新建菜单、嵌套项、外部 URL、排序与发布流程。
  3. 标签双向同步：必须用测试锁定“面板改、正文改、两侧都改、移除标签”四种场景，避免保存时互相覆盖。
  4. WPJAM Memcached drop-in 的 `flush()` 不可靠，后续缓存修复按 ID 定向删除，不依赖全量 flush。

---

## 8. 追加批次（2026-12-22 批准）：dev nginx 域名限制 + `/分页测试` 插件区块修复 + 表情包尺寸/原图查看

**状态**：done（已合并部署 dev 并完成 WP 同步；生产统一发版随 1.6.0，逐项审批）
**批准日期**：2026-12-22

### 范围与决策
1. **dev nginx 仅域名访问**：在 dev 服务器 `~/docker/nginx/conf/nginx.conf` 增加 443 `default_server`（`proxy_protocol` + 现有证书 + `ssl_reject_handshake on`）拒绝 IP/无 SNI；现有 443 与 80 的 `dev.styunlen.cn` server 块增加 `$host != "dev.styunlen.cn"` → `return 444`。修改前备份；reload 需 sudo 并先 `nginx -t`。不修改其他站点 server 块。
2. **`/分页测试` 插件区块**：取消 WordPress 受信内容的标签/属性白名单清洗（不按插件写兼容）。
   - 根因：`sanitizeHtml` 移除 NextGEN 幻灯片内联 token 注册 `<script>`（`window.ngg_slideshow_instances`），使 `.ngg-slideshow` 保持 `visibility:hidden` 并撑开约 4259px 空白；同时剥离 Kadence Posts 的 `article.loop-entry`/`header.entry-header` 等语义标签，导致缩略图塌陷。
   - 做法：WordPress 正文/页面/区块/短代码/插件输出按 WordPress 前台同等信任级别直接渲染原始 HTML（放行所有标签/属性/`<style>`/`<script>`）；移除 `CoreHtml`、`CoreShortcode`、`Unsupported`、`CoreImage`/`CoreTable`/`CoreMediaText`/`CoreList`/`CoreAudio`/`CoreVideo`/`CoreEmbed`、`CollapseShortcode`、`moments/index.astro`、`block-segments.ts`、`changelog.ts` 中的 `sanitizeHtml` 并删除 `sanitize.ts`/旧白名单测试。用户评论 Markdown 的 DOMPurify 清洗保持不变。
   - 验证直接打开与 ClientRouter 跳转（含重复进入）时 NextGEN 原生初始化、Kadence Posts 缩略图正常；若 Astro 脚本去重导致 WordPress 内容脚本不重跑，用通用方式处理（不针对插件）。
3. **表情包尺寸与原图查看**：后台每包同时提供两个字段（附可见 UI 说明）：
   - `网格缩放`：80–400%（原 80–200%），仅影响选择器网格密度/最小单元宽度；
   - `表情像素大小`：可选 16–200 px，留空=跟随缩放；填写后固定表情图片显示尺寸，网格单元至少 `px + 0.7rem`。
   - WordPress 侧：`picker_scale` 范围放宽；新增可空 `picker_size_px smallint NULL DEFAULT NULL`；GraphQL 增加 `MaltoseReactionPack.pickerSizePx`、`MaltoseReactionEmoji.originalUrl`、`MaltoseReactionCustomEmoji.originalUrl`（`originalUrl` = `wp_get_attachment_url`，回退缩略图）；schema 版本升 3，新增幂等迁移 `reaction-packs-picker-size@1`（`MaltoseReactionPacks::install()` dbDelta 加可空列）；重建 `admin.js`（保留当前未提交的媒体库 picker 修复基线）。
   - 前台：尺寸模式应用到选择器自定义表情网格（含 recent/favorites 混合网格）；原图查看覆盖**选择器自定义表情 + 已添加的 reaction 胶囊（compact/inline）**。桌面悬停/聚焦显示「查看原图」入口点击打开灯箱；触屏长按约 0.45s 打开同一灯箱，短按仍选表情/切换反应，自定义 tab 增加触屏提示；灯箱 portal 到 body，支持遮罩/ESC 关闭、失败回退缩略图、移动端安全区。原图仅打开灯箱时加载，列表/胶囊继续用缩略图。

### 验证
- 本地：`bun --bun run test`、`bun run build`、`bun run build:admin`、`bun run check:php`；更新/补充 `block-segments.test.ts`、`reaction-packs.test.ts`、`reactions.test.ts` 等。
- dev：nginx 域名 200 / IP 拒绝验证；`/分页测试` 桌面+移动、直接+ClientRouter 验证；后台字段/提示；选择器与 reaction 胶囊桌面悬停/移动长按原图查看、短按交互正常；旧缓存缺 `originalUrl` 回退正常。
- 不写入/删除测试数据；如验收需临时调整现有测试表情包设置，先征得同意并恢复原值。

### 远程/发布审批门
- ① dev nginx 配置修改与 reload；② 生产 WordPress 主题同步（`class-reaction-packs.php`、`class-migrations.php`、`admin.js` 等）+ 执行迁移；③ commit / push `develop` / Deploy Staging / 最终发版。每项执行前单独请求明确批准。

### 风险与回滚
- 信任边界明确：仅管理员可控的 WordPress 内容原样渲染，用户评论仍走 DOMPurify；若 WP 原始脚本与 hydration/ClientRouter 时序异常，按通用脚本执行策略处理。
- 生产 WordPress 主题同步前备份主题文件；迁移仅新增可空列，幂等，旧数据 `picker_size_px=NULL` 保持原缩放行为；异常恢复备份。
- dev nginx 修改前备份；reload 前 `nginx -t`，失败恢复备份。

### 实施记录（2026-12-22 本地）
- 本地检查：`bun --bun run test`（web 46 files / 242 tests、core 10 files / 52 tests、blocks 3 files / 12 tests）全通过；`bun run check:php` OK（45 files）；`bun run build` 与 `bun run build:admin` 通过；改动文件无新增 TypeScript 错误。
- `/分页测试` 本地 Playwright（本地新代码 + 生产 WP 数据）：直接打开与 ClientRouter 跳转均正常——NextGEN 幻灯片 `visibility:visible`、高度 500、11 个 slide、`slick-initialized`；Kadence Posts `.loop-entry` = 3、缩略图 219×146。重复 SPA 进入时曾因 Astro 脚本去重不重跑 WordPress footer token 脚本导致幻灯片再次隐藏；已通过 `apps/web/src/lib/wp-html.ts` 为 WordPress 内容/footer 脚本及 head 内联脚本统一加 `data-astro-rerun`，重复导航复验通过（未写任何插件专用分支）。
- 表情包本地 mock Playwright 验证：`pickerSizePx=48` 时表情图片 48×48、网格最小单元 `max(2.15rem, calc(48px + 0.7rem))`；选择器放大按钮打开原图灯箱（`originalUrl` 640px 原图）；reaction 胶囊悬停预览按钮与触屏长按均打开同一灯箱，短按仍触发一次 toggle，长按后点击被抑制。
- dev nginx 补丁：从 dev 拉取原配置生成 diff（443 default_server + `ssl_reject_handshake on` + `return 444`、443/80 host guard return 444）；写回与 reload 验证结果见下。
- dev nginx 已写回并 reload（经用户创建的 ops tmux root）：备份 `/home/styunlen/nginx.conf.bak-20261222-221058`；验证 `https://dev.styunlen.cn/` 与 `/api/health` 200；直接 IP（无 SNI）TLS 握手拒绝；`--resolve dev.styunlen.cn:443:<dev-ip>` 200；SNI 为 dev 但 Host 伪造为 IP/attacker.example 返回 444（空响应）；`nginx -t` 通过。
- 生产 WordPress 主题已备份到 `/root/maltose-size-backup-20261222-221259/` 并同步 4 个文件（`class-reaction-packs.php`、`class-migrations.php`、`assets/admin/admin.js`、`assets/admin/admin.css`，md5 与本地一致）；执行迁移 `reaction-packs-picker-size@1`：`applied=true, ok=true, schema=3`，重复执行返回 `already=true`；`wp_maltose_reaction_packs.picker_size_px smallint(5) NULL` 列已添加；现有表情包 id=6 仍为 `picker_scale=200, picker_size_px=NULL`，表情/互动数据无改动。
- 本地生产构建（真实 WordPress 数据）复验：表情选择器 `pickerScale=200` 时图片 46.4px、网格 `calc(2.15rem * 2)`；预览灯箱加载 `originalUrl` 640×640 原图；`/分页测试` 生产构建 NextGEN 幻灯片可见 500px/11 slides、Kadence Posts 3 个 `.loop-entry`、缩略图 219×146。

### dev 部署与验收结果（2026-12-22）
- 提交：`0f1238e`（WordPress 内容原样渲染 + 通用脚本 rerun）、`bb4c95e`（表情包像素尺寸与原图预览，含 admin media picker 基线修复）、`11c797c`（计划记录/WP 变更台账）；合并 `9d6471e` 推送 `develop`，Deploy Staging 成功；`dev.styunlen.cn/api/health` commit `9d6471e`。
- dev Playwright 验收：
  - `/分页测试` 直接打开、ClientRouter 首次与再次进入：NextGEN 幻灯片 `visibility:visible`、500px、11 slides；Kadence Posts `.loop-entry`=3、缩略图 219×146。
  - 表情选择器（真实生产 WP 数据，`小栗子` `pickerScale=200`）：图片 46.4px、网格 `calc(2.15rem * 2)`；预览打开 640×640 原图并显示名称；触屏长按打开同一灯箱且不触发回复/选择；Escape 仅关闭灯箱并保留选择器。
- Escape 交互修复：`175c3c1`（`EmojiOriginalLightbox` 捕获阶段处理 Escape），合并 `4d7e572` 推送 `develop`，Deploy Staging 成功；dev `/api/health` commit `4d7e572`，复验通过（灯箱关闭、选择器仍打开）。
- dev nginx 限制复验：域名 200；直接 IP 无 SNI 握手拒绝；伪造 Host 返回 444。

### 独立加急功能：节日限定装饰（冰雪）（2026-12-23）

- **批准与范围**：用户批准从历史基线 `develop@40e07a2`（与 `main@1f27811`/`v1.4.1` tree 相同）独立开发并按独立 release 路径交付，不携带当前 develop 的其他待验收 Web 功能；首包 `ice-snow` 含飘雪、积雪、晴雪/雪夜配色；全站统一模式（关闭/手动/按日程）、优先级、WordPress 站点时区、分钟边界、一次性/公历每年/农历每年/每 N 天重复、农历起止独立闰月选择；访客偏好只记当前展示段，新段恢复跟随；节日配色期间新选个人色在本次结束后生效；真页面预览与模拟时间；开发试运行与正式发布配置隔离。
- **提前完成的 SSE 必要子项**：新增匿名公开 `decorations` SSE 频道（复用每页唯一 EventSource，20 频道上限与 `post:<id>` 校验保留）；心跳 25s→10s；请求 abort/stream cancel 时清理心跳、订阅与 dev 轮询；生产保存由 WP 签名事件推送，dev 由服务端 10s 轮询版本后广播；客户端断流 30s 状态检查兜底；新增 stream/internal event 单测。真实 EdgeOne/nginx 长连接与生产复验仍按阶段 5 记录。
- **独立发布例外**：本功能不随原路线阶段统一发生产；dev 验收通过后需你本人验收审核批准，另从同一 `40e07a2` 基线切 release 分支，合入已验收功能与明确列出的 WP 兼容基线，验证候选树与 `main` 差异后单独发布；随后按 Git Flow 立即回合并 `develop`，不得吞掉本路线其他待验收改动。
- **文档**：`docs/plans/holiday-decoration.md`（实施记录/验收证据/WP 台账）、`docs/adr/0070-seasonal-decoration-packs.md`、`docs/glossary/decorations.md`、`CONTEXT.md`、`DESIGN.md`。
- **合并与验证**：`feature/holiday-decoration` 已提交并合并 `develop`（`2d1baf6`）；合并后本地 `bun --bun run test`（web 50 files / 255 tests、core 11 files / 63 tests、blocks 3 files / 12 tests）、`bun run check:php`（46 files）、`bun run build`、`bun run build:admin` 全通过；保留 `develop` 的开发站点提示/版本日志与装饰功能。本地 mock WordPress 已验证实时切换/访客偏好/展示段/定时器/预览/后台流程（详见 `docs/plans/holiday-decoration.md`）；本地无 PHP 运行时，真实 WordPress REST/事件与生产主题同步行为待 dev 同步验收。
- **dev 部署与共享 WP 同步结果（2026-12-23）**：提交 `0fcf743`、`9e0223e`、`e21eb30`、`5fe141d`、`212546e`、`9d640b4` 合并 `2d1baf6` 推送 `develop`；文档记录 `0c46e5d` 推送后 Deploy Staging 成功，`dev.styunlen.cn/api/health` commit `0c46e5d`。共享 WordPress 主题备份到 `/root/maltose-holiday-backup-20261223-003457` 后同步 `functions.php`、`class-rest-controller.php`、`class-data-registry.php`、`class-decorations.php`、`decorations-packs.json`、`assets/admin/admin.{js,css}`（md5 与本地一致，owner www:www 644）；生产 PHP 8.5 lint 通过；`MaltoseDecorations` 已加载，`maltose_decorations_production`/`dev` 均仍未写入（`__missing__`），签名读取端点返回 200/`mode=off`/`revision=0`/`Asia/Shanghai`。dev `/api/decorations/state` 返回默认 `current:null`，匿名 `/api/events/stream?channels=decorations` 返回 200 SSE；未执行迁移、未启用任何站点的装饰配置。管理员可在 WP 后台「节日装饰」中配置开发站试运行并预览。

- **验收反馈修订（已部署 dev，2026-12-23）**：基于 `3332bb6` 在 `fix/holiday-snowcaps-preview-tabs` 完成并提交 `fa12bbf`、合并 `develop` (`cf9faa0`) 推送；Deploy Staging 成功，dev `/api/health` commit `cf9faa0`。修订文章雪帽、移动标题避让与底部积雪，加厚桌面底部/移动 Tab 栏/卡片积雪并收窄移动标题雪帽，提升浅色飘雪与积雪轮廓；后台设置和页面预览拆为二级 Tab。合并后本地 Web 255/core 63/blocks 12 测试、admin tsc、check:php（46 文件）通过；共享 WP 仅备份并同步 `assets/admin/admin.{js,css}`（备份 `/root/maltose-holiday-backup-20261223-032557`，新 md5 `d49a09ff…`/`48b697eb…`，线上拉取一致），无 PHP/option/表/迁移变更，dev/prod 装饰配置均保持 `__missing__`。详见 `holiday-decoration.md` 文末；独立候选只选取验收过的冰雪修订，不合入整个 `develop`，生产发布仍另审。

### WP 侧开发期变更登记（发版时统一整合为一个数据迁移）

> 用户要求（2026-12-22）：当前开发期在 WordPress 侧做的文件与数据变更必须持续登记，等到最终发版时统一整合为一个数据迁移，不按零散增量迁移发布。

阶段 2（2026-12-23，**已备份同步共享 WP，未发生产 Web**）：`wordpress-theme/functions.php`、新增 `includes/i18n/en.php`、`includes/class-{admin-app,admin-settings,announcements,moments,customization}.php`、`assets/customizer/customizer-controls.js`，以及重新构建的 `assets/admin/admin.js`、`assets/admin/admin.css`。主题自有后台按当前主机语言偏好加载英语词条，不切换全局 WP 语言，不增加选项、表或迁移。备份 `/root/maltose-i18n-backup-20261223-133631/` 后同步上述 10 个文件（远端 MD5 与本地一致、owner `www:www` 644，PHP 8.6 lint 通过）；同步前核对与本地 HEAD 无漂移。生产 Web 仍为 `v1.5.0`，上线另审。

阶段 4（2026-12-23，**已备份同步共享 WP 并执行迁移，未发生产 Web**）：`wordpress-theme/functions.php`（require/init `MaltoseMomentTags`）、`includes/class-moments.php`（注册 `moment_tag` taxonomy）、新增 `includes/class-moment-tags.php`（解析/同步/迁移）、`includes/class-migrations.php`（注册 `moment-tags@1`）、`includes/i18n/en.php` 新文案。备份 `/root/maltose-moment-tags-backup-20261223-221604/` 后同步上述 5 个文件（MD5 一致、owner `www:www` 644，PHP 8.5/8.6 lint 通过）。新增 WP 数据：taxonomy `moment_tag` 词条、post meta `_maltose_moment_tag_content_snapshot` / `_maltose_moment_tag_terms_snapshot`；已执行 `moment-tags@1`（`moments=2, with_tags=0, updated=0, terms=0`，重复执行 `already=true`；现有两个说说均无底部标签，无新词条）。无表结构改动；生产 Web 仍为 `v1.5.0`。

阶段 3（2026-12-23，**已备份同步共享 WP，未发生产 Web**）：`wordpress-theme/functions.php`（仅注册 `primary` 菜单位置、移除 `footer`）、`includes/class-site-config.php`（预览菜单快照清洗与共享 URI 规则）、`includes/class-customization.php`（Customizer「顶部导航」section/控件与草稿 `navMenu` payload）、`includes/i18n/en.php`（新增 Customizer 文案、移除 `页脚菜单`）、`assets/customizer/customizer-controls.js`（收集相关菜单设置快照并防抖刷新预览）。备份 `/root/maltose-customizer-backup-20261223-162834/` 后同步上述 5 个文件（远端 MD5 与本地一致、owner `www:www` 644，PHP 8.6 lint 通过）；同步前核对与 `aeec97a` 基线无漂移；无选项、菜单数据、表或迁移变更。

开发期 WP 侧文件变更（自 `v1.4.1` 基线以来已在生产 WordPress 验证/同步）：
- 阶段 0 已有变更：`wordpress-theme/includes/class-admin-app.php`（`wp_enqueue_media()` 先行 + `media-editor` 依赖）、`wordpress-theme/includes/class-moments.php`（`repairCachedPostTypes()`）、`wordpress-theme/includes/class-migrations.php`、`wordpress-theme/assets/admin/admin.js`；
- 追加批次 C（2026-12-22）：`wordpress-theme/includes/class-reaction-packs.php`（`picker_scale` 上限 400、`picker_size_px`、`originalUrl`）、`wordpress-theme/includes/class-migrations.php`（`reaction-packs-picker-size@1`）、`wordpress-theme/assets/admin/admin.js`、`wordpress-theme/assets/admin/admin.css`；
- 独立加急功能「节日限定装饰」（2026-12-23）：新增 `wordpress-theme/includes/class-decorations.php`、`wordpress-theme/includes/decorations-packs.json`；修改 `wordpress-theme/functions.php`、`wordpress-theme/includes/class-rest-controller.php`（decorations 管理/签名/预览路由）、`wordpress-theme/includes/class-data-registry.php`（登记选项/预览 transient）、`wordpress-theme/assets/admin/admin.{js,css}`（重建，含线上兼容基线）；无新表/无新迁移。新增 WP option `maltose_decorations_dev`、`maltose_decorations_production`（缺省关闭，保存时才产生）与 transient 前缀 `maltose_decoration_preview_`（1 小时）。
- **已备份同步（2026-12-23）**：冰雪后台分栏重建 `wordpress-theme/assets/admin/admin.js`、`wordpress-theme/assets/admin/admin.css`；备份 `/root/maltose-holiday-backup-20261223-032557` 后同步至共享 WP（远端/本地 md5 一致、线上拉取一致），无 PHP、选项、表或迁移变更。
- 后续阶段 2–5 若继续修改 WordPress 主题 PHP/JS/CSS 或新增数据字段/迁移，也必须追加登记到本节。

开发期已执行或待执行的数据/缓存迁移：
- `moments-cache@1`（2026-12-21 生产已执行：`checked=2, deleted=1`，幂等缓存清理）；
- `reaction-packs-picker-size@1`（2026-12-22 生产已执行：新增可空列 `picker_size_px`，schema 3，幂等）；
- 后续阶段新增的 WP 侧迁移（如说说标签回填等）同样登记于此。

发版整合要求（最终 release 前执行，需单独审核）：
- 将上述开发期 WP 文件变更按 release 分支统一收口；把 `moments-cache@1`、`reaction-packs-picker-size@1`（以及后续新增的开发期迁移）合并为一个发布迁移入口（建议单一 release 迁移 id，回调按序组合/复用各幂等子步骤），生产已执行过的子步骤保持幂等、不得破坏现有数据；
- 发版前核对生产已有记录（`maltose_migrations_applied` 已有 `moments-cache@1`、`reaction-packs-picker-size@1`）以便整合后的单一迁移在已升级与未升级环境都能安全幂等执行；整合方案在 release 计划中再次提交审核后执行。

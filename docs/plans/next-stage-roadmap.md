# 下一阶段方案：线上 bug hotfix + 8 项需求分阶段交付

- 状态：执行中（in progress）
- 计划批准：2026-12-21（经用户审核批准）
- 最近同步：2026-12-22
- 验收/发版约定：各阶段先合入 `develop` 并部署 `dev.styunlen.cn` 验收；全部阶段经用户本人验收审核批准后，统一发版到生产。

## 进度总览

| 阶段 | 状态 | 当前进展 |
|---|---|---|
| 阶段 0：两个线上 bug 修复 | done | 已在生产 WordPress 同步并验证；媒体库后续修复已同步生产主题、待仓库提交 |
| 阶段 1：开发站点提示与版本日志 | done | 已合并 `develop`（`908c4fc`）并部署 `dev.styunlen.cn`，Playwright 验收通过 |
| 阶段 2：i18n 一期（中文默认 + 英文） | pending | 未开始 |
| 阶段 3：顶栏/左侧栏自定义编辑与实时预览 | pending | 未开始 |
| 阶段 4：说说独立标签、归档页与搜索 | pending | 未开始 |
| 阶段 5：SSE 稳定性修复 | pending | 未开始 |
| 跨阶段：dev 验收、用户审核、统一发版 | pending | 等待后续阶段完成 |

### 当前工作区状态（2026-12-22）

- 分支：`develop` @ `908c4fc`，与 `origin/develop` 同步。
- 已提交内容：`2eff9c4`（admin bundle IIFE + 1593 缓存修复）、`3bc0761`（开发站点提示与版本日志）、`908c4fc`（合并到 develop）。
- 未提交改动：
  - `apps/admin/src/pages/ReactionPacksPage.tsx`（媒体库 Pexels 默认标签/确认按钮修复）
  - `wordpress-theme/assets/admin/admin.js`（上述修复的构建产物，已同步生产主题并验证）
  - `docs/research/graphql-proxy-cache-evaluation.md`（proxy 缓存评估记录）
  - `docs/plans/next-stage-roadmap.md`（本文件）

### 实施备注（与批准方案的差异/补充）

- 阶段 0 媒体库修复：最初尝试 `rollupOptions.output.format = "iife"`，但 Vite 会把 Tailwind CSS 内联进 JS 并删除 `admin.css`；最终改为保持正常 ESM 构建（继续输出独立 `admin.css`）+ Vite `closeBundle` 插件 `wrapAdminBundleIife` 在产物外层包裹 IIFE。
- 阶段 0 媒体库后续修复（2026-12-21 线上验收时发现）：Kadence Blocks 注入的 Pexels 标签页会抢占默认路由，打开媒体帧时自动切回 `#menu-item-browse` 使「使用这张图片」按钮可见；WordPress 7.2 在点击确认时 `close` 事件先于 `select`，将 `close` 取消兜底延后（`setTimeout(..., 0)`）以保留选中图片。Playwright 已验证，未写入测试数据。
- 阶段 0 说说 1593：生产已执行 `moments-cache@1`（`checked=2, deleted=1`，重复执行 `already=true`）；`get_post(1593)` 返回 `moment`，REST/GraphQL/详情页/`/moments` 均恢复。
- 生产主题备份：`/root/maltose-bugfix-backup-20261221173335/`。
- 阶段 1：`dev.styunlen.cn` 的 Astro 使用生产 WordPress（`WORDPRESS_API_URL=https://styunlen.cn`），dev 服务器无独立 WordPress；阶段 0 的 WordPress 侧修复已验证于生产 WordPress。
- 2026-12-22 线上「自定义表情加载失败」为事故排查记录（只读）：爬虫 `45.115.26.203` 高频抓取 SSR 页面导致 PHP-FPM 打满、WPGraphQL 慢查询和 EdgeOne 554；停止后已恢复，未修改配置/数据，根因治理（WAF/限流、重页面保护）待单独审批。proxy 缓存评估见 `docs/research/graphql-proxy-cache-evaluation.md`，暂不实施。

## 执行记录 / 变更日志

- 2026-12-21：批准本阶段方案。
- 2026-12-21：提交 `2eff9c4`、`3bc0761`，合并并推送 `develop`（`908c4fc`）；Deploy Staging 成功，`dev.styunlen.cn` 验收阶段 1。
- 2026-12-21：同步生产 WordPress 主题阶段 0 文件；执行 `moments-cache@1`；验证 1593 修复与媒体库脚本加载。
- 2026-12-21：线上验收发现媒体库确认按钮问题，修复 `ReactionPacksPage.tsx` 与 `admin.js` 并同步生产，Playwright 验证通过（未提交）。
- 2026-12-22：排查线上自定义表情加载失败事故；记录 proxy 缓存评估（未实施）。
- 2026-12-22：按全局 AGENTS.md 新流程补录本计划与实时进度到仓库。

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
   - 前台：桌面端顶栏 `SiteHeader.tsx` + 移动端抽屉 `MobileChrome.tsx`；切换时写 cookie 并导航到目标语言的当前 URL（en 带 `?lang=en`，zh 去掉 `lang`）。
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

---

## 6. 阶段 5：SSE 稳定性修复

**代码改动**：
1. `apps/web/src/pages/api/events/stream.ts`：心跳从 `25_000ms` 缩短到 `10_000ms`；保留初始 `: connected`、`post:<id>` 频道校验、20 频道上限、登录用户私有频道；确保响应头 `Content-Type: text/event-stream; charset=utf-8`、`Cache-Control: no-store, no-transform`、`Connection: keep-alive`、`X-Accel-Buffering: no`；完善 abort/cancel 清理。
2. `deploy/nginx/maltose-locations.conf`：核对并保留 SSE 专用 location（`location = /api/events/stream`：`proxy_http_version 1.1`、`proxy_buffering off`、`proxy_cache off`、`gzip off`、`proxy_read_timeout 1h`、`proxy_send_timeout 1h`、必要时 `proxy_set_header Connection ""`）与 `location = /api/internal/events { deny all; }`；确保 `maltose_document|maltose_document_uri` query 白名单保持生效。
3. nginx 同步分两步：先在 `dev.styunlen.cn` 上线并验证 SSE 专用 location 与 `/api/internal/events` 拒绝块；最终生产统一发版时，备份生产 `/usr/local/lighthouse/softwares/maltose/maltose-locations.conf`（当前只补了 query 白名单），写入后在批准窗口执行 `nginx -t` 并 reload。
4. `sse-client.ts` 保留现有单一共享 EventSource + 30 秒轮询兜底，不加协议复杂度；仅当上述修复后 EdgeOne/HTTP2 仍周期性断开时，再立项在同一订阅契约后增加 WebSocket transport（保留 SSE/轮询降级），另行方案与审批。

**验证**：`deploy/nginx` 配置检查与 `nginx -t`；先在 `dev.styunlen.cn` 通过 `curl -N --http2 "https://dev.styunlen.cn/api/events/stream?channels=post:1591"` 持有 3 分钟以上，确认约每 10s 收到 `: ping`、无中断；浏览器 DevTools EventSource 持续连接；双浏览器窗口验证评论提交后另一端评论区实时更新；30s 轮询兜底仍可用；`/api/internal/events` 公网不可访问；文章与说说评论订阅均正常。最终发版到生产后按同一脚本复验。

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

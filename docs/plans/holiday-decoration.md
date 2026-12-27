> 状态：1.5.0 已上线生产（PR #17，`main@eab1dca`），冰雪已启用。发布收尾与生产日志记录见文末；早期计划及各轮快照均为当时状态。

# 节日限定装饰：冰雪首发与独立交付

**建议批准本地实现和验证。** 先做一个可复用的全站装饰系统，首发只交付「冰雪」。管理员能预览、排期、手动换装；访客无须刷新即可看到切换，也能退出当前这次装饰。节日功能单独提前发布，其他阶段仍按原路线统一发布。

本次批准**不授权** commit、合并、push、PR、打标签、远程同步、部署、写入共享 WordPress、迁移、改服务器配置、reload 或启用正式站装饰。每个涉及外部环境的步骤另行报批。

## 1. 先隔离版本，再记录工作

- 已核实 `develop@40e07a2` 与 `main@1f27811`（`v1.4.1`）的 Git 文件树相同，当前 `develop@aa011e9` 另有 13 个提交。采用你确认的**历史 develop 基线**，从 `40e07a2` 建本地 `feature/holiday-decoration`，不用仅限生产缺陷的 hotfix 分支。保留现有未跟踪研究文件，不纳入改动。
- 首次文件写入即记录 `docs/plans/holiday-decoration.md`，跟踪范围、阶段、状态、实测结果、变更日志及 WP 文件和数据台账。原 `docs/plans/next-stage-roadmap.md` 不在干净基线内；在后续获批的 develop 集成中回填本次独立发布例外、提前完成的 SSE 子项与 §8 台账，不把原路线图带入独立候选。
- **共享 WP 兼容基线与新功能分开审查。** 对比并保留已上线的 `apps/admin` 中 `vite.config.ts`、`src/lib/api.ts`、`src/pages/ReactionPacksPage.tsx`，主题 `class-admin-app.php`、`class-moments.php`、`class-migrations.php`、`class-reaction-packs.php` 及 `assets/admin/admin.{js,css}` 对应差异。以这些已有修复为基础重建后台，不能用旧包覆盖现网。上线前另批只读核对实际文件，若有额外漂移先停下。既有迁移不执行、不重排、不提前整合。

## 2. 装饰包、日程和展示段

- `packages/core/src/decorations/` 提供独立于 UI 的装饰包清单、参数约束、日程计算、冲突选择与展示段判断，面向 admin 和 Astro 复用。包的稳定 ID、名称、默认参数和表单描述与 Web 渲染模块分开；用可随主题交付的声明式清单供 PHP 校验，不接受后台上传或执行任意代码。以测试用第二个包验证扩展，不上线第二个包。新增同类装饰只需添加包描述、样式/资源及按需加载的渲染入口，不改排期器、预览协议或 SSE。
- 全站三种模式：**关闭（默认）／手动指定一个包／按日程**。各包独立保存效果、是否参与自动、排序、多条日程。自动时任一规则命中即可，按后台排序只展示一个；切回自动立即重算。无有效配置、未知包或数据异常时恢复正常站点。
- 跟随 **WordPress 站点时区**，支持地区时区及固定 UTC 偏移，不采用访客时区。按分钟，开始含、结束不含；全天包含所选末日，换算到次日零点。支持一次性、公历每年、农历每年、从首次开始每 N 个日历日重复；支持跨午夜、跨年、可选截止日，阻止重复规则自身重叠。夏令时缺失时刻向后移过缺口，重复时刻取较早一次；在预览中展示实际时间。
- 农历起止分别可选普通月、仅闰月、两者；两端都选两者时同类优先配对，支持普通六月到闰六月。支持月末、除夕；缺日或指定闰月不存在则跳过该次并解释，不误延一年。农历先换为公历日期，再套用站点时区的当地时间。
- 本机 Node 和 Bun 对 2027 年正月初一结果相差一天。不依赖各环境 `Intl` 农历结果，拟固定 `tyme4ts@1.5.7`（MIT），更新工作区依赖和 `bun.lock`。**先验历法、再接 UI**：用香港天文台 2025 闰六月、2027-02-05 除夕和 02-06 初一等样例交叉检查。若不符，暂停并提交替代方案。历法运算放在服务端及管理端，不把完整历法库发给前台访客。
- **实际展示段**指全站连续展示同一包的时间段，与访客是否退出无关。以包和实际切换边界标识，不用配置版本充当展示段。刷新、重连、调整雪量、同包规则衔接不重置；关闭后重开、到期后再开始、冰雪→春节→冰雪均开启新段。覆盖访客离线期间发生切换的情况。

## 3. WordPress 与管理后台

- `wordpress-theme/functions.php`、`includes/` 新装饰模块及 REST、内部事件、DataRegistry 接入。开发站试运行与正式站发布各用独立、带版本的 WP option，首次缺省关闭，无新表或必跑迁移。登记导出、导入、清理策略，开发试运行与预览草稿不混入正式导出。任何实际数据写入另批。
- 在 `maltose/v1` 新增管理配置读写、草稿预览与受保护的已发布配置读取。管理写入要求 `manage_options` 和 REST nonce，校验环境、版本、包 ID、参数及规则，拒绝过期覆盖。服务端凭现有签名机制按环境读取；**不把装饰塞入 600 秒缓存的 SiteConfig，不改现有 GraphQL schema 或全站缓存策略**。环境由服务端可信配置确定，访客不能用查询参数切换正式和试运行配置。
- `apps/admin/src/App.tsx`、`lib/api.ts`、新增「节日装饰」页及相关组件和样式。入口邻近「外观自定义」。顶部展示目标环境、当前生效包、原因和下次切换；下方配置全站模式、包排序、三项效果开关、雪量及多条规则。试运行配置可复制为正式草稿，**复制不发布**，正式发布需明确确认。
- 真页面预览支持桌面/手机、直接看某包或模拟站点日期时间，显示命中原因、冲突及后续启停。复用已有短时预览令牌和签名读取模式，隔离环境，私有不缓存、不索引；草稿不广播、不改变真实访客偏好，不记录预览文章浏览量。过期提示重新预览，不伪装成草稿成功。跨域嵌入受限时用受控新窗口预览，不放宽全站安全头。

## 4. Web 全站体验

- 在 `apps/web/src/layouts/MainLayout.astro`、全局装饰宿主、相关 `components/`、`stores/`、`styles/` 接入。桌面和手机前台全路由覆盖，首屏和 ClientRouter 切页应用一致，跨页不叠加动画、监听器或计时器。关闭时不加载雪景运行模块、不启动绘制循环。
- **晴雪／雪夜**：临时覆盖主色、背景、卡片、边框和首页渐变，保留浅深模式、插画、字体、布局、正文和语义警告色。节日配色、飘雪、积雪分别可开关；原阅读设置不被装饰改写。
- **飘雪**：小／中／大三档，默认小雪；远近两层持续缓慢飘落，首页明显、正文淡且稀疏、手机减量。限制粒子数、分辨率和帧率，页面隐藏暂停，减少动态效果时禁用动画。避开输入与弹窗，不拦截点击、选择、滚动或键盘操作。
- **手绘静态雪帽**：站点标题、精选卡片及部分侧栏卡片上缘，手机只保留顶部标题与少量卡片。无碰撞模拟，不挤压内容，不覆盖评论、正文与底部导航。
- 复用 `ReadingSettingsPanel` 提供「跟随站点／仅静态／关闭」，按实际展示段在本机记忆。退出后可重新开启；新段恢复跟随。活动期间主动选择个人色会保存并提示「本次装饰结束后生效」，退出装饰或配色不再生效时立即恢复最新个人色。

## 5. 准点切换与实时同步

- Astro 服务端计算当前展示段、服务端时间和近期切换边界，向浏览器只提供展示所需的公开快照。通过独立轻量状态接口与版本校准避开旧 HTML、SWR 和时钟偏差；可见页面按下一边界定时切换，不靠每分钟刷新页面或 WP-Cron。合并并发回源，避免所有访客直接请求 WordPress。
- `apps/web/src/pages/api/{events/stream,internal/events}.ts`、`lib/{event-bus,sse-client}.ts` 等增加固定公开装饰频道与版本事件。匿名和登录访客在所有可见页面订阅，即使装饰关闭也复用**每页唯一** EventSource。保留文章频道限额、私有通知鉴权与内部回环签名限制。公开频道不发送草稿、管理数据、私人消息或凭证。
- 生产保存后由 WP 向同机 Astro 发事件；dev 由服务端在有订阅时约每 10 秒检查试运行版本，再经本机 SSE 广播。验证多 worker 覆盖、去重、乱序及丢事件校准。隐藏断开，恢复、重连时校准；断流仅可见页每 30 秒轻量兜底，恢复即停。
- 提前执行原阶段 5 必要子项：检查连接清理、并发与心跳，在证据支持时调整至约 10 秒并核对 `deploy/nginx/maltose-locations.conf` 的缓冲、超时与内部路径保护。真实 nginx 变更、测试和 reload 单独审批；不改 WebSocket，不把未验证的阶段 5 标为全部完成。

## 6. 文档、验收与独立发布闸门

- 更新 `CONTEXT.md`、`DESIGN.md`（限定配色和持续动效的边界）、`docs/glossary/`（装饰包、日程、实际展示段）及一份 ADR（调度与展示分离、双环境、共享 SSE 和缓存取舍）。计划持续记录实测、差异和阻塞。不改 agent/skills、小程序、邮件、业务数据、旧迁移或其他阶段功能。
- **本地验证**：模块专项测试后，在整合状态执行 `bun --bun run test`、`bun run check:php`、`bun run build:admin`、`bun run build`、`git diff --check`。检查 admin IIFE、构建产物清单、历法库不进入访客首包。用可控时钟验证闰月、除夕、缺日、时区与夏令时、优先级、重复与跨段偏好；验证 PHP 权限/校验、环境隔离、草稿过期、SSE 断连清理、乱序和缓存。记录命令、退出码及报告；临时材料仅放 `.omo/tmp/`，长期预览用 `maltose` tmux。
- **浏览器验证**：Playwright 390×844、1280×800、1600×900，覆盖首页、文章、说说、搜索和个人页，浅深色、系统减少动效、手机输入、弹窗、阅读工具、浏览器前进后退及反复切页。对比关闭/开启/隐藏时截图、遮挡、对比度、帧率、CPU、连接数与资源释放；用两个浏览器验证匿名/登录实时切换、单连接、断网恢复、预览不外泄。验证媒体库和表情包后台不回退。不能在本地证明的项目明确保留为待验收。
- **后续审批后**：先备份并按清单增量同步共享 WP，保持生产配置关闭。同一功能提交合入当前 `develop` 部署 dev，验证真实预览、切换延迟、代理长连接至少 3 分钟、HTTP/2 可用链路及非回归，由你亲自验收。生产候选从同一 `40e07a2` 历史基线切 `release/<另定版本>`，只合入已验收的功能分支与明示的兼容基线，不反向并入当前 develop；候选树独立构建复验，核对与 main 的逐文件差异、敏感内容及回合并预演。
- **上线另审**：生产批准后才能合入 main，随即按 Git Flow 回合并 develop，确保不吞掉任何原待验功能。正式开关另行确认。回滚先关闭装饰；必要时按备份恢复本次 Web、WP 文件与对应环境选项，不回退既有 WP 修复、不删除业务或测试数据。任何实质性范围或架构变化先停下更新计划并重审。
---

## 实施状态与记录

| 阶段 | 状态 | 说明 |
| --- | --- | --- |
| 核心模型、历法引擎与日程测试 | done | `packages/core/src/decorations`（含 `tyme4ts@1.5.7` 与清单 parity 测试）；core 63 tests 通过 |
| WordPress 配置、试运行/正式隔离、REST/事件 | done（本地实现） | 新 `MaltoseDecorations`、REST 路由、DataRegistry 登记、生产保存事件；本地无 PHP 运行时，仅通过 PHP 语法检查，真实 WP 行为待 dev 同步验收 |
| Admin 节日装饰页与受控真页面预览 | done | 新「节日装饰」页、双环境草稿、规则编辑器、真页面 iframe 预览/模拟时间/强制包；已并入线上 admin 兼容基线并重建 IIFE 包 |
| Web 冰雪包、全站宿主、访客偏好与准点切换 | done | `DecorationHost`、`SnowfallCanvas`、`decoration-store`、调色板/雪帽 CSS、阅读设置入口、ClientRouter 复验 |
| SSE 公开展示频道与必要稳定性修复 | done（本地实现/本地验证） | 匿名 `decorations` 频道、10s 心跳、abort/cancel 清理、dev 10s 轮询、生产签名事件、客户端 30s 兜底 |
| 文档、整合验证与 dev/发布审批材料 | done（本地） | CONTEXT/DESIGN/glossary/ADR-0070/本计划；dev 部署、共享 WP 同步、独立 release 仍待单独审批 |

### 本地验证证据

- 工作树：`feature/holiday-decoration`，起点 `40e07a2`（与 `main@1f27811`/`v1.4.1` tree 相同）；未提交、未推送、未部署。
- 单元/检查命令（均在 `.omo/tmp/holiday-decoration` 执行）：
  - `bun --filter @maltose/core test`：11 files / 63 tests passed（含 HKO 2025 闰六月初一/廿九、2027 正月初一、DST gap/overlap、农历起止闰月配对、缺日跳过、每 N 天、优先级/展示段/本地时间线推进、清单一致性，以及不随包上线的测试清单第二装饰包与优先级交接）。
  - `bun --filter @maltose/web test`：49 files / 250 tests passed（含 decoration store 偏好/展示段/减弱动效/预览隔离、server cache 合并/指纹旁路/失败回退/预览过期与错包、SSE client 装饰事件、stream 公开频道/10s 心跳/清理、internal signed decoration event）。
  - `bun --filter @maltose/blocks test`：3 files / 12 tests passed。
  - `bun run check:php`：OK（46 files）。
  - `bun run build`（web）和 `bun run build:admin` 均通过；`wordpress-theme/assets/admin/admin.js` 以 `(function(){` 开头，大小 735.67 kB / gzip 241.59 kB；visitor client 构建产物中 `LunarYear|tyme4ts` marker 数为 0。
  - `git diff --check` 通过。
- 本地 mock WordPress + 构建后 Astro（`DECORATION_ENV=dev`）Playwright/实测：
  - 匿名 `GET /api/events/stream?channels=decorations` 200；headers `text/event-stream`、`no-store, no-transform`、`X-Accel-Buffering: no`；12s 内收到 `: connected` 与 `: ping`（约 10s）；坏频道 400；公开 post 频道仍可匿名。
  - 签名 `POST /api/internal/events`：合法 `type=decoration,env=production` 返回 202 并经 SSE 发出 `event: decoration`；unsigned 403；错误 env/fingerprint 400。
  - 首页开启冰雪（mock dev 手动）：SSE dev 轮询 10s 内把匿名页面从无装饰切到 `data-maltose-decoration-pack="ice-snow"`、`palette="on"`、`caps="on"`、`snowfall="on"`；浅色 `--primary-color` 实测 `#1d78a3`、背景 `rgb(239, 248, 253)`，标题/侧栏/文章卡雪帽 count=15。
  - 阅读设置面板：`仅静态` 卸载飘雪 canvas（`snow=false`）但保留 palette/caps；刷新后保持同一展示段偏好；`关闭` 移除全部装饰并刷新保持；mock 先关闭再重开后生成新 `segmentKey`，旧偏好自动失效恢复跟随站点；暗色 `--primary-color` `#7cdcff`、背景 `rgb(16, 30, 43)`；`prefers-reduced-motion: reduce` 下 `snow=false` 而 palette/caps 保留。
  - 节日配色期间点选紫罗兰：inline `--primary-color` 为 `#7c3aed` 但计算值仍 `#1d78a3`，提示「本次节日配色生效中…」出现；关闭装饰后计算值立即变 `#7c3aed`。
  - 移动 390×844：`scrollWidth == innerWidth == 390`、AppBar 雪帽可见宽 298px、桌面标题雪帽隐藏、canvas CSS 390×844 且 `pointer-events: none`、搜索页输入框 elementFromPoint 命中 INPUT；ClientRouter 首页→文章→首页后始终只有一个 `.decor-snow-layer`、属性与雪帽重新附着。
  - 本地时间线定时器：用 Playwright route 返回 snapshot（当前无装饰、3.2s 后切入冰雪）并在边界后延迟 3s 才返回校准响应；边界后约 0.38s（校准响应仍挂起）已本地应用装饰（`pack=ice-snow,palette=on,snow=true`），证明不依赖等待网络。
  - 真页面预览：admin mock 打开发出带 `maltose_decoration_preview` 的 iframe，iframe 内正常应用草稿并显示「预览开发站试运行 · 冰雪 · 当前时间 · 仅草稿，不影响访客」；无效/过期 token 响应 `Cache-Control: private, no-store`、`X-Robots-Tag: noindex`，页面显示「预览草稿已过期…」且无装饰；预览文章页 `recordPostView` 请求数 0；模拟时间 `decor_sim=2026-12-24T18:00` 与强制包 `decor_pack` 生效；内部链接保留预览参数并继续显示预览 badge。
  - Admin（mock harness）：页面加载 dev 配置、显示站点时区 `Asia/Shanghai（UTC+08:00）`、手动/日程切换、添加一次性规则并模拟时间显示「当前生效：冰雪」及后续 2026-12-23 23:59 停止；「复制为正式草稿」后切换正式环境且 mock production 仍为 off/rev 0；点「发布正式配置」出现确认对话框，确认后 mock production 变 schedule/rev 1/rules 1。无头 WordPress 环境中的真实 REST/Media 兼容性留待 dev 同步验收。
  - Idle CPU（CDP Performance，1440×900，5s 窗口，mock 环境）：冰雪飘雪 30fps light 时 `TaskDuration` 6.49%（`ScriptDuration` 2.54%）；访客切「仅静态」后 5.69%。飘雪增量约 0.8 个百分点；整机基线包含页面既有动画开销。

### WordPress 侧开发期变更登记（最终发版时统一整合）

本次**无新增数据表、无新迁移**；新增的 WordPress 文件与选项如下，最终 release 前必须按用户要求与既有开发期 WP 变更统一整合并再次提交审核：

- 新增文件：`wordpress-theme/includes/class-decorations.php`（环境隔离配置、签名读取、REST 权限校验、预览草稿、生产事件）、`wordpress-theme/includes/decorations-packs.json`（与 `packages/core/src/decorations/packs.json` 字节一致）。
- 修改文件：`wordpress-theme/functions.php`（require + `MaltoseDecorations::init()`）、`wordpress-theme/includes/class-rest-controller.php`（新增 decorations 路由与 `canManageDecoration`/`canReadSigned`）、`wordpress-theme/includes/class-data-registry.php`（登记两个 option 与预览 transient 前缀）。
- 新 WP 数据（仅在管理员保存/生成预览时产生；本次部署未写入选项）：option `maltose_decorations_dev`、`maltose_decorations_production`（独立 schemaVersion/revision/updatedAt）；transient 前缀 `maltose_decoration_preview_`（1 小时过期）。均为附加数据，缺省关闭；无必跑迁移。
- 兼容基线一并纳入（来自当前线上已同步修复，不是本功能新增；最终发版保留）：`apps/admin/vite.config.ts`、`apps/admin/src/pages/ReactionPacksPage.tsx`、`apps/admin/src/lib/api.ts` 的 `pickerSizePx`/`originalUrl` 字段、`wordpress-theme/includes/{class-admin-app,class-moments,class-migrations,class-reaction-packs}.php`、`wordpress-theme/assets/admin/admin.{js,css}`（由兼容基线重建）。**未执行/未重排/未整合既有迁移 `moments-cache@1`、`reaction-packs-picker-size@1`。**
- 与既有统一发版台账的关系：最终发布仍按 `docs/plans/next-stage-roadmap.md` §8 将本文件列出的 WP 侧变更与既有开发期 WP 文件/数据迁移合并为一个 release 迁移入口；因本功能从历史基线独立发布，后续在 develop 集成时需把本节同步回填该台账。

### 验收修订：雪帽与后台预览分栏（2026-12-23）

- **done**：在 `fix/holiday-snowcaps-preview-tabs` 修改 Web `decorations.css`、`MobileChrome.tsx`、`DecorationHost.tsx`，重绘局部短雪堆，避开移动标题，沿移动 Tab 栏上缘和桌面视口底边积雪，复用原积雪开关，不占位、不拦截交互。
- **done**：后台 `DecorationsPage.tsx` 改为全宽「装饰设置 / 页面预览」二级 Tab；日程按可用宽度换行并显示分钟，仅在预览时加载最新草稿和桌面/手机 iframe。重建 `wordpress-theme/assets/admin/admin.{js,css}`，已登记原路线台账。
- **done（本地）**：`bun --bun run test`（Web 255、core 63、blocks 12）、`bun run build`、`bun run build:admin`、`bunx tsc --noEmit -p apps/admin/tsconfig.json`、`bun run check:php`（46 文件）、`git diff --check` 均 exit 0；日志 `.omo/tmp/snow-*.log`。React Doctor 默认按 `origin/main` 比较，含其他开发改动，exit 1；`npx --yes react-doctor@latest --verbose --scope changed --base develop` 扫描本轮 3 个 TSX，未报新增问题，exit 0。
- 不修改日程算法、配色、SSE、预览协议、偏好、PHP、数据或迁移。回滚仅需恢复本轮源文件与配套资源；该轮本地验证时未执行提交、推送、dev 部署或共享 WP 同步（随后已按用户指令完成，见部署记录）。
- 复现：模拟 WordPress 左侧菜单占位，1280px 窗口下，旧双栏中公历、农历时间框分别仅 35px、26px，每 N 天的首次开始框仅 67px；打开设置即创建预览。基准截图 `.omo/tmp/snow-admin-before.png`。
- Playwright（本地 mock）：后台 768/900/1280/1440px 四类日程的时间框最窄 206px，日期时间框最窄 292px，无横向溢出。1280px 公历/农历/每 N 天分别为 339/233/365px。1440×960 桌面预览内容 933×720，手机 390×760。默认设置及快速切回均无预览 POST 或 iframe，方向键可切换，返回预览提交最新 18:49 草稿及 4 条规则；模拟时间 19:23、强制包、独立窗口链接、错误重试、无地址不发送、复制草稿与取消发布、环境令牌隔离正常。见 `.omo/tmp/snow-{settings,admin-rules,admin-preview}.png`。
- Playwright（本地构建）：1440×900 卡片宽 480px、局部雪帽 170px，桌面底部雪带 8px 可穿透；767/768px 切换正常。390×844 浅深色标题/副标题与雪帽矩形间隔分别 1.2/25.2px，开发提示版本也不相交；底栏积雪 7px，距图标 12.8px，滚动后仍固定。五个 Tab、文章返回、仅静态/关闭/恢复、禁用积雪、减弱动效和过期预览均符合预期，无重复雪层。见 `.omo/tmp/snow-{desktop,mobile}-{false,true}.png`（浅/深）。
- 既有问题：同一 mock 对比 `3332bb6` 与本轮构建，五个 Tab 及文章往返在相同路径各出现 7 次 React 水合错误 #418，两版也都出现 `/api/preview` 请求失败，非本轮新增，未扩大范围修复。真实 WP 后台与 dev 验收仍需另批同步。

### 验收修订：加厚积雪与移动端雪帽宽度（2026-12-23）

- **done**：仅调整 `apps/web/src/styles/decorations.css`、`MobileChrome.tsx`、`DecorationHost.tsx`。桌面底部 8→12px，移动 Tab 栏 7→11px 向上加厚；卡片 11→14px（移动端 13px），侧栏 8→11px，桌面站名 9→11px 并上移 2px。移动站名仍为 7px，附着于随文字收缩的标题容器并宽 95% 居中；`DecorationHost` 仅在积雪开启时用 `ResizeObserver`/resize 把雪帽垂直锚定顶栏内容行上缘（开发站提示不参与宽度，且不被覆盖），关闭/卸载清理 observer 和变量，不逐帧测量。
- **验证**：`bun --bun run build` exit 0，`bun --bun run test`（Web 255、core 63、blocks 12）exit 0，`git diff --check` exit 0；日志 `.omo/tmp/snow-thicker-*.log`。本地 390×844 Playwright：移动雪帽宽 59.28px，标题文字宽 62.41px，水平完全落在文字内，垂直距字形 3.2px；320px 与四字/两字标题（「文章」「搜索」等）同样收窄，无横向溢出。开发站提示存在时雪帽仍在顶栏 y=0–7px、距提示 2.8px、距标题 17.2px；桌面→移动 resize 后偏移仍正确；文章页返回、短标题与关闭/恢复积雪、`ResizeObserver` 清理正常。桌面雪帽 14px、底部雪带 12px 不遮挡标签与操作，点击可穿透。截图：`.omo/tmp/snow-thicker-{desktop,mobile}-{light,dark}.png`、`.omo/tmp/snow-thicker-mobile-dev.png`、`.omo/tmp/snow-thicker-mobile-320.png`。该轮当时仅在本地验证，随后随本轮修订部署。

### 验收修订：提升浅色模式下飘雪和积雪的可见度（2026-12-23）

- **done**：`SnowfallCanvas.tsx` 浅色远景改为 `#397da4`，近景保留白芯，外缘改为 `#3a91c1`，不透明度系数 0.45 → 0.65。`decorations.css` 浅色积雪渐变改为白色 → `#d9efff` → `#94c7e6`，雪帽和桌面雪带投影模糊半径收至 1.5px。不加硬描边，不改尺寸、定位、雪量、帧率、绘制次数或正文减淡。
- **done（本地验证）**：`bun --bun --filter @maltose/web test`（50 文件 / 255 测试）、`bun run build`、`npx --yes react-doctor@latest --verbose --scope changed --base develop`、`git diff --check` 均 exit 0。日志 `.omo/tmp/snow-day-*.log`。
- Playwright 对比 1440×900、390×844 两版构建，白卡雪帽区域的截图亮度跨度（P90−P10，0–255）均由 24 提升至 47。深色计算渐变、投影与画布颜色保持不变。浅深切换、仅静态、关闭和恢复正常；文章正文未挂雪帽，飘雪和底带不拦截点击，减弱动效时只保留静态装饰。前后对比 `.omo/tmp/snow-day-comparison.png`，全图 `.omo/tmp/snow-day-{desktop,mobile}-{light,dark}.png`。未改后台、接口或数据，回退限于本轮浅色参数；随后随本轮修订部署。

### 验收修订：浅色雪景轮廓微调（2026-12-23）

- **done**：`decorations.css` 仅调整浅色雪帽/移动底栏投影不透明度 30%→42%、桌面底带 28%→38%，模糊半径 1.5→1.2px；`SnowfallCanvas.tsx` 仅改浅色近景外缘系数 0.65→0.80。未改白色高光、渐变雪面、远景颜色、夜间参数、背景、尺寸、雪量、绘制次数、后台、接口或数据。
- **done（本地验证）**：Web 255 项测试、`bun run build`、`npx --yes react-doctor@latest --verbose --scope changed --base develop`、`git diff --check` 均 exit 0；日志 `.omo/tmp/snow-rim-*.log`。390×844/1440×900 新版截图检查雪帽下缘、移动/桌面底部雪带、白卡和浅蓝背景上的雪芯，仍见白色雪面，未加蓝色描边；正文无雪帽、层不拦截点击。浅深、仅静态、关闭和恢复开关正常；深色计算渐变、投影及画布颜色与上一版一致。前后对比 `.omo/tmp/snow-rim-comparison.png`，全图 `.omo/tmp/snow-rim-{desktop,mobile}-{light,dark}.png`。随后随本轮修订部署；回退限上述参数。

### 上线前验收修订：右侧栏最新文章颜色（2026-12-23）

- **done（本地）**：修复 `apps/web/src/layouts/SidebarRight.tsx` 最新文章标题误用 `text-primary-foreground`：移除标题显式颜色，父菜单项使用 `text-sidebar-foreground` 与既有 `hover:text-primary`，使普通浅/深色和冰雪晴雪/雪夜都跟随侧栏前景色。仅改这一处配色，不改日期、评论、主按钮/选中 Tab/头像/日历及全局配色变量。
- **本地验证**：Playwright（1600×1000，本地构建 + mock WP）4 态标题计算色与侧栏前景色一致：普通浅色 `#000000`/白底（21.0:1）、普通深色 `#d6d8d8`/`#232424`（10.87:1）、冰雪晴雪 `#0f2c3c`/白底（14.52:1）、冰雪雪夜 `#d7eaf5`/`#101e2b`（13.66:1）；悬停标题变为冰雪主色 `#1d78a3`，切换最新评论/最新文章正常。`bun --bun --filter @maltose/web test`（50 文件/255 测试）、`bun run build`、`bunx react-doctor --scope changed --base develop`、`git diff --check` 均 exit 0；日志 `.omo/tmp/sidebar-fix-*.log`。
- **done**：已合入 `develop` 并复核；独立候选包含修复 `61f2e77`。

### 1.5.0 上线前：首屏配色（2026-12-23）

- **dev 发布范围**：用户批准提交 `fix/decoration-first-paint`，从 `develop@4d77bb0` 非快进合并并推送 `develop`，由 Deploy Staging 测试、构建、部署。验收依据为对应合并提交的 CI 记录、dev 健康接口和桌面/移动刷新帧序列。本次不发布独立候选、不改共享 WordPress。

- **done（修复分支）**：`fix/decoration-first-paint`，首屏按环境和展示段恢复近期有效的公开配色，尊重关闭/仅静态，头部异步请求交由宿主复用。上限 5 分钟且不跨已知边界。首次访问不等网络，慢网可稍后切色；离线期间管理员变更由最新响应校准。预览隔离，不写时变状态到 CDN HTML，不改后台、WP、数据、部署或雪景。
- **done（开发分支验证）**：`bun --bun --filter @maltose/web test` 265 项、`bun run build`、React Doctor 相对 develop、`git diff --check` 均 exit 0。额外 `bunx tsc --noEmit -p apps/web/tsconfig.json` exit 2，TypeScript API 用 HEAD 源码对照：41 条诊断一致，无新增。`.omo/tmp/paint-*.log`。原版减少动效初始化会清空配色，回归测试先失败再通过。`.omo/tmp/first-paint-check.js` 模拟延迟响应：1440×900、390×844 刷新分别采样 82、86 帧，仅冰雪色；同段关闭只有个人色，静态只有冰雪色；各 4 次加载共 4 次状态请求、4 次 SSE。`.omo/tmp/paint-edge.js` 验证深色、个人色、换段、减弱动效、接口失败后到期、存储异常、预览隔离及文章往返。
- **done（独立候选）**：仅移入本轮 6 个 Web 文件，未携带其他开发差异。`bun --bun run test`（260 Web、63 core、12 blocks）、`bun run build`、`git diff --check` 均 exit 0。旧候选延迟响应测试出现个人色；新版桌面与移动刷新各 84 帧均为冰雪色。边界验证与开发分支一致。日志 `.omo/tmp/paint-candidate-*.log`。仅本地，无提交、推送或部署；回退仅撤本轮初始化与接管。
- 2026-12-23：dev 刷新首屏个人色分别持续 487ms、312ms；浏览器暂扣状态响应时 CSS 已就绪，放行后才切换。`release/1.5.0@840236c` 暂不发布。
- **done（dev 验收）**：修复 `71ce275` 合入 `develop@b8ad5d2`，Deploy Staging `51172775218` 成功。桌面浅色和手机深色在正常刷新与延迟状态响应时均未闪回个人色。候选通过 `.omo/tmp/first-paint-release-check.js` 与 `.omo/tmp/paint-release-edge.js` 复验后提交 `e8355dc`。

### 生产发布候选（2026-12-23）

- **修复合并与 dev 验证**：最新文章配色修复提交 `dbdb05c`，合并 `develop` 为 `4d77bb0` 并部署 dev（Deploy Staging run `51156029765` 成功；`dev.styunlen.cn/api/health` commit `4d77bb0`）。dev 实测普通浅/深色及实际冰雪（manual）右侧栏「最新文章」标题计算色分别为 `#000000`、`#d6d8d8`、`#0f2c3c`、`#d7eaf5`，与侧栏前景一致；dev 当前配置 `maltose_decorations_dev` 为 manual/ice-snow/medium（用户后台配置）。
- **候选分支**：从历史基线 `40e07a2` 创建 `release/1.5.0`，合入 `feature/holiday-decoration`；仅移入已验收的冰雪修订（雪帽/底栏积雪、浅色可见度、移动标题宽度、后台设置/预览分栏）与本次右侧栏颜色修复。未包含 develop 上未验收的开发站提示/版本日志、`wp-html` 改动、表情灯箱/原图 Web 端、i18n 等。根 `package.json` 升至 `1.5.0`。
- **候选验证**：`bun install --frozen-lockfile`、`bun --bun run test`（Web 49 文件/250、core 11/63、blocks 3/12）、`bun run build`、`bun run build:admin`、`bun run check:php`（46 文件）、admin TypeScript、`git diff --check` 均 exit 0。候选本地 Playwright（1600×1000，mock WP）核对普通浅/深色与冰雪浅/深色右侧栏标题颜色，均跟随侧栏前景；无开发站提示/版本日志；冰雪开关、雪帽、底部积雪与默认无装饰状态正常。
- **生产 WordPress 与数据**：候选 WP 主题 11 个相关文件与生产共享 WP 的 md5 完全一致（含 `class-decorations.php`、`decorations-packs.json`、REST/DataRegistry、兼容基线及重建后 admin 资源）；无需再次同步、无需执行迁移。生产 WordPress 已有 `maltose_decorations_production`（用户配置 manual/ice-snow/light，三项效果开启，revision 1）与 `maltose_decorations_dev`；本候选不写入/覆盖这些选项。生产 Web 当前仍为 `v1.4.1`（`1f27811`）。

### 1.5.0 发布收尾与生产日志（2026-12-23）

- **done（生产）**：PR #17 合并至 `main@eab1dca`，Deploy Production `51233225588` 完成，生产健康接口指向同一提交，首页、文章、说说、匿名装饰 SSE 和状态接口均为 200。正式配置当时为手动冰雪、中雪、三项开启；桌面和移动刷新正常。未覆盖 WP 配置或执行迁移。
- **done（运维）**：仅原地清空 `maltose-production-out-0.log`（逻辑大小 3,079,546,471 字节，已分配 5,227,020,288 字节），未备份、不可恢复。保留错误及旧实例日志；磁盘使用率 87% → 79%，inode 不变，正常请求后继续追加。应用和 PM2 均未重启。
- 专用 `maltose-pm2-logrotate.timer` 每 5 分钟以 `deploy` 用户执行 `/etc/maltose-pm2-logrotate.conf`，独立状态目录 `/var/lib/maltose-pm2-logrotate/`。每路 50 MiB、6 份压缩历史加当前文件，`copytruncate` 保持写入句柄；检查间隔内可超量，复制截断间有微小漏记风险。`systemd-analyze verify`、`logrotate -d`（4 个目标）、非强制运行均通过，timer 为 active/enabled。回退仅停用定时器、撤回专用配置和 unit，重读 systemd。
- **done（回合并校验）**：`main → develop` 非快进回合并保留开发站提示和冰雪标题雪帽，合并双方台账。`apps/`、`packages/`、`wordpress-theme/` 相对 `develop@b8ad5d2` 无差异，根版本与生产一致。`bun --bun run test`（265 Web、63 core、12 blocks）、`bun run build`、`bun run check:php`（46 文件）均 exit 0，见 `.omo/tmp/close-150-*.log`。附注标签 `v1.5.0` 指向 `eab1dca`。
- **收尾验收**：以远端 `main` 为 `develop` 祖先、标签解引用与生产提交一致、该回合并对应的 Deploy Staging 记录和 dev 健康/刷新实测为准。仅通过后清理已合并的 release 分支、两处干净的临时工作树和三项专用预览。不改 WP、接口、业务或测试数据，不重新部署生产。

### 部署记录（2026-12-23）

- **提交与 dev 部署**：按用户「可以部署并提交」指令，提交本轮修订 `fa12bbf`（`fix/holiday-snowcaps-preview-tabs`，含后台「装饰设置 / 页面预览」二级 Tab、Web 积雪与飘雪修订及构建产物），合并 `develop` 为 `cf9faa0` 并推送 `origin/develop`。Deploy Staging run `51148669626` 成功；`dev.styunlen.cn/api/health` commit `cf9faa0`，首页 200、开发站提示保留；dev `/api/decorations/state` 默认 `current:null`，匿名 `decorations` SSE 频道返回 200。
- **共享 WordPress 后台资源同步**：备份 `/root/maltose-holiday-backup-20261223-032557/assets/admin/admin.{js,css}`（原 md5 `cda17b9b49727315749e7954d257ab9f` / `c0e663875c246d11108c13553b4e4c52`），同步新版 `admin.js`（`d49a09ffc7bb7334802a776e6e47fc10`，736,834 bytes）与 `admin.css`（`48b697eb9a15bbcc55da2ab75b440103`，27,685 bytes）；远端 md5 与本地一致，owner `www:www`、权限 `644`，线上 HTTP 拉取 md5 一致并包含新预览面板。无 PHP、选项、表或迁移变更；`maltose_decorations_production` 与 `maltose_decorations_dev` 均仍为 `__missing__`，正式站装饰保持关闭。
- **合并后验证**：本地 `bun --bun run test`（Web 255、core 63、blocks 12）、`bunx tsc --noEmit -p apps/admin/tsconfig.json`、`bun run check:php`（46 文件）、`git diff --check` 均 exit 0；Deploy Staging CI 同步执行 Test & Build 成功。未发布生产、未启用正式站装饰；等待用户验收后再单独审核独立 release。

### 变更记录（按批准范围）

- 2026-12-22：计划获批准；从 `develop@40e07a2` 建立本地 `feature/holiday-decoration` 工作树。开始先验证历法引擎。
- 2026-12-22：完成 core 模型/历法与测试；新增 WP `MaltoseDecorations` 与 REST/DataRegistry/内部事件接入；完成 Web 全站宿主、冰雪视觉、访客偏好、SSE 频道/blob、状态接口、dev 轮询与预览渲染；完成 Admin 节日装饰页与预览 iframe；并入已上线 admin/WP 兼容基线并重建资源；补齐 CONTEXT/DESIGN/glossary/ADR 与本计划。本地 mock 联调与全部本地检查完成，待用户审批提交/dev 同步/部署。
- 2026-12-23：按用户「继续部署」指令提交 `0fcf743`、`9e0223e`、`e21eb30`、`5fe141d`、`212546e`、`9d640b4`（`feature/holiday-decoration`）并合并 `develop`（`2d1baf6`）；按方案回填 `docs/plans/next-stage-roadmap.md` §9 与 WP 台账（`0c46e5d`）。合并冲突仅涉及 `MobileChrome.tsx`、`LayoutShell.tsx`、`MainLayout.astro`、后台构建产物：已保留两侧功能，重建 IIFE admin 资源并在合并后复跑 `bun --bun run test`（web 50/255、core 11/63、blocks 3/12）、`bun run check:php`（46 files）、`bun run build`、`bun run build:admin` 全通过。共享 WordPress 主题备份 `/root/maltose-holiday-backup-20261223-003457` 后同步 7 个文件（md5 一致、owner www:www 644），生产 PHP 8.5 lint 通过，签名读取端点 200/`mode=off`/`Asia/Shanghai`，两个装饰 option 均未写入（`__missing__`），未执行迁移；推送后 Deploy Staging 成功，dev `/api/health` commit `0c46e5d`，dev 状态接口默认无装饰、匿名 SSE 频道 200。等待用户验收；正式站装饰保持关闭。

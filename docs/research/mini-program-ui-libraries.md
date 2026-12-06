# uni-app（Vue 3 / 微信小程序）组件库调研

- 调研日期：2026-12-07
- 目标：`apps/mini-program`，uni-app Vue 3 + TypeScript + Vite 5.2.8，微信首发
- 需求：文章列表/下拉刷新、评论区、表单、设置页、运行时暗色模式、薄荷绿主色
- 数据来源：npm registry、`api.npmjs.org` 周下载（2026-11-29 → 12-05）、GitHub REST API、npm tarball 检查、官方文档
- 说明：组件数量带“厂商”标记的为官方自报；周下载仅统计 npm，DCloud 插件市场/`uni_modules` 安装不计入

## 1. 项目健康度

| 组件库 | npm 包 | 最新版本（发布） | 周下载 | GitHub | Stars | Open issues | 最近推送 | License |
|---|---|---|---:|---|---:|---:|---|---|
| uni-ui | `@dcloudio/uni-ui` | 1.5.12（2026-03-26） | 8,407 | dcloudio/uni-ui | 2,090 | 109 | 2026-11-26 | npm 标 Apache-2.0；仓库 MIT（不一致） |
| uview-plus | `uview-plus` | 3.8.138（2026-10-30） | **11,714** | ijry/uview-plus | 722 | 10 | 2026-12-03 | MIT |
| wot-design-uni | `wot-design-uni` | 1.14.0（2026-01-04） | 5,509 | Moonofweisheng/wot-design-uni | **2,299** | 52（多为 PR） | 2026-09-24 | MIT |
| nutui-uniapp | `nutui-uniapp` | 1.11.2（2026-03-11） | 1,312 | nutui-uniapp/nutui-uniapp | 560 | 40 | 2026-06-30 | MIT |
| uv-ui | `@climblee/uv-ui` | 1.1.20（2024-01-22） | 532 | climblee/uv-ui | 1,345 | 153 | 2024-07-28 | npm 标 ISC；仓库 MIT |
| tuniao-ui | `@tuniao/tnui-vue3-uniapp` | 1.0.23（2025-04-28） | 1,139 | chinabugotech/tuniaoui-rc-vue3-uniapp | 354 | 73 | 2024-07-18 | Apache-2.0 |
| FirstUI（uni） | `firstui-uni` | 2.4.0（2024-06-10） | 78 | FirstUI/FirstUI | 513 | 10 | 2024-06-12 | Apache-2.0 |
| ThorUI | `thorui-uni` | 3.0.0（2024-05-20） | 107 | dingyong0214/ThorUI-uniapp | 2,775 | 12 | 2024-05-30 | npm 标 ISC；仓库 MIT |
| uView Pro | `uview-pro` | 0.6.24（2026-11-05） | 1,196 | anyup/uView-Pro | 574 | 22 | 2026-11-24 | MIT |
| GraceUI | 无 npm（商业） | 6.2.2（2025-03-28） | n/a | 闭源 | – | – | – | 商业授权 |

许可证不一致需要以 tarball 内 `LICENSE` 为准；`@dcloudio/uni-ui`、`@climblee/uv-ui`、`thorui-uni` 都存在 npm 元数据与仓库不一致的情况。

## 2. 能力矩阵

| 组件库 | Vue 3 | 微信小程序 | TS 质量 | 主题机制 | 暗色模式 | 按需引入 | 解压体积 |
|---|---|---|---|---|---|---|---|
| uni-ui | ✅ | ✅ 最好 | ❌ 无 `.d.ts`（需 `@uni-helper/uni-ui-types`） | SCSS 变量 `$uni-*`，构建期 | ❌ | easycom | 0.87 MB |
| uview-plus | ✅ | ✅ 有粗糙处 | ✅ 组件级 `.d.ts` + `types/comps.d.ts` | CSS 变量 `--up-*` + `theme.json` + `setTheme()` | ✅ 运行时 `light/dark/system` | easycom | 3.49 MB |
| wot-design-uni | ✅ 仅 Vue3 | ✅（需注意 `virtualHost`） | ✅✅ TS 源码 + `global.d.ts` + Volar attributes | CSS 变量 `--wot-*` + `ConfigProvider themeVars` | ✅ `wot-theme-dark` | easycom / unplugin | 2.03 MB |
| nutui-uniapp | ✅ 仅 Vue3 | ⚠️ 官方仅测试微信/H5 | ✅ `dist/index.d.ts` + `global.d.ts` | CSS 变量 `--nut-*` | ✅ `theme="dark"` | easycom / unplugin | 2.92 MB |
| uv-ui | ✅ | ✅ | ❌ | SCSS 主题文件 | ❌ | easycom | 1.44 MB |
| tuniao-ui | ✅ 仅 Vue3 | ✅ | ⚠️ 类型较薄 | SCSS/`tn-style` | ❌ 文档未提供 | easycom | 1.63 MB |
| FirstUI | ❌ 选项式为主 | ✅（Vue2） | ❌ | 主题文件 | ❌ | 手动/easycom | 0.54 MB |
| ThorUI | ⚠️ Vue3 版需付费 | ✅ | ❌ | 全局配置 | ❌ | easycom | 1.19 MB |
| uView Pro | ✅ 仅 Vue3 | ✅ | ✅ | CSS 变量/多主题 | ✅（厂商声明） | easycom | 1.76 MB |

## 3. 逐项结论

### 3.1 uni-ui（官方，轻量，但缺 TS 与暗色）

- 约 45 个公共组件：表单、`data-*`、日期选择、文件选择、列表、导航栏、弹窗、步骤条、表格等；没有 toast/action-sheet/skeleton/avatar 等常用基础件。
- npm 包内 0 个 `.d.ts`；可用社区 `@uni-helper/uni-ui-types` 补类型。
- 主题是构建期 SCSS（`$uni-primary` 等），组件样式不用 CSS 变量 → 无法运行时切换暗色/主色。
- 仓库默认分支已转向 **uni-ui x（uni-app x）**，经典 uni-app Vue3 只做零星修复。
- 结论：**不适合作为主组件库**；可作为官方数据组件（`uni-forms`、`uni-data-*`、`uni-file-picker`）的补充。

### 3.2 uview-plus（生态最大，运行时主题最完整）

- 厂商称 120+ 组件；表单、列表、弹窗、toast、action-sheet、骨架屏、搜索、tabs、虚拟列表等齐全。
- 主题：CSS 变量 `--up-*`、`theme.json`、运行时 `setTheme()` / `setThemePreference('system')`，并监听 `uni.onThemeChange`；薄荷绿只需覆盖 `--up-primary`/`--up-light-primary`。
- 类型：组件级 `.d.ts`，需要在 tsconfig 手动包含类型。
- 风险：wxss 选择器警告（#1018）、弹窗嵌套切换 bug（#1064）、H5 主题 bug（#1073）等；npm 版本落后于插件市场（3.8.138 vs 3.8.167）；文档页有 404；体积 3.49 MB；nvue 需改用 `setConfig`。
- 结论：**生产首选（当前阶段）**：活跃维护、微信支持广、运行时暗色/主题最完整；需要预留冒烟测试与版本固定成本。

### 3.3 wot-design-uni（工程最佳，但有供应链/维护风险）

- 厂商称 80+ 组件；TS 源码、`global.d.ts`、Volar `attributes.json`，类型体验最好。
- 主题：纯 CSS 变量 `--wot-*` + `wd-config-provider` 的 `themeVars`；暗色通过 `wot-theme-dark`。
- 已知限制：Sass 需 ≤ 1.78.0；scoped 覆盖需 `:deep()` + `!important`；微信自定义组件需 `styleIsolation: 'shared'`、`virtualHost`；Toast/Message 必须在 SFC 内声明。
- **安全事实（需重视）**：GitHub issue #1495（2026-10-09，仍 open）报告默认分支存在恶意文件；我们核实 HEAD tree 含 `.claude/index.js`、`.claude/settings.json`、`.claude/setup.mjs`。同时核实 npm `1.14.0` tarball 中**没有**这些文件（0 个匹配）。若使用，只能从 npm 安装并锁定版本/完整性，**不要克隆或执行仓库文件**。
- 维护：npm 1.14.0 停留在 2026-01，最近推送 2026-09-24，v2 在分支开发中。
- 结论：技术匹配度最高，但**不建议作为当前生产主库**，除非接受 npm-only 与缓慢的 v1。

### 3.4 nutui-uniapp（JD 风格，平台测试面窄）

- 厂商称 80+ 组件；TS 类型完整；CSS 变量 `--nut-primary-color`/`--nut-primary-color-end`（渐变主色）适合薄荷绿；`nut-config-provider theme="dark"`。
- 官方 FAQ 说明仅微信 + H5 测试充分，支付宝已知问题；微信下 class/style 需 `customClass`/`customStyle` 或 `mergeVirtualHostAttributes`；HBuilderX 项目有依赖问题，**必须用 Vite CLI**。
- 已知类型问题：`vue-tsc` 3.2.1 / Volar ≥3.2 的兼容 issue（#511）；我们当前使用 `vue-tsc 3.4.0`，需先验证。
- 结论：微信首发可用，作为备选；采用前先跑通 `vue-tsc 3.4` + 微信构建。

### 3.5 不建议用于新项目

- **uv-ui**：2024-01 后无 npm 发布、2024-07 后无提交，文档 403，153 open issues。
- **tuniao-ui**：2024-07 后无提交；`package.json` 还钉住一批远古 `@dcloudio/*` alpha 依赖，安装时可能污染编译器版本；无暗色。
- **FirstUI**：选项式 API 为主，无 Vue3 文档，2024-06 后停更。
- **ThorUI**：2024-05 后停更，暗色/多语言标记不支持，Composition API 版为付费且未开放。
- **GraceUI**：付费闭源、手机号水印分发、无 npm，不适合可审计仓库与 CI。

## 4. 对本项目的建议

### 推荐组合

1. **主库：uview-plus**（MIT、活跃、微信支持广、运行时暗色与主题完整）
   - 薄荷绿：`page { --up-primary: #34d399; --up-light-primary: #34d399; }`
   - 暗色：`setThemePreference('system')` + `setTheme('dark'|'light')`
   - 固定 npm 版本；不追插件市场的最新包；对弹窗/表单做微信冒烟测试。
2. **补充：uni-ui** 仅在需要 `uni-forms`/`uni-data-*`/`uni-file-picker` 等官方数据组件时引入，并加 `@uni-helper/uni-ui-types`。
3. **评论/聊天列表**：没有现成库能匹配当前群聊式评论，继续用 `view`/`text`/`scroll-view` + `packages/core` 的 `buildChatSections`/`buildCommentChatRows` 自定义，避免把评论模型绑到 UI 库。

### 备选

- **wot-design-uni**：如果优先 TS/API 干净且接受 npm-only、v1 缓慢，可作为主库；**禁止克隆仓库**。
- **nutui-uniapp**：如果偏好 JD 视觉且先验证 `vue-tsc 3.4` 兼容，可作为主库。

### 统一主题策略

把薄荷绿/暗色定义为应用级 CSS 变量，再映射到组件库的 `--up-*` / `--wot-*` / `--nut-*` 命名空间；暗色切换只翻转页面 class/provider，不在业务组件里散落颜色值。

## 5. 参考

- npm：https://www.npmjs.com/package/@dcloudio/uni-ui · https://www.npmjs.com/package/uview-plus · https://www.npmjs.com/package/wot-design-uni · https://www.npmjs.com/package/nutui-uniapp · https://www.npmjs.com/package/@climblee/uv-ui · https://www.npmjs.com/package/@tuniao/tnui-vue3-uniapp · https://www.npmjs.com/package/firstui-uni · https://www.npmjs.com/package/thorui-uni · https://www.npmjs.com/package/uview-pro
- GitHub：https://github.com/dcloudio/uni-ui · https://github.com/ijry/uview-plus · https://github.com/Moonofweisheng/wot-design-uni · https://github.com/nutui-uniapp/nutui-uniapp · https://github.com/climblee/uv-ui · https://github.com/chinabugotech/tuniaoui-rc-vue3-uniapp · https://github.com/FirstUI/FirstUI · https://github.com/dingyong0214/ThorUI-uniapp · https://github.com/anyup/uView-Pro
- 安全：https://github.com/Moonofweisheng/wot-design-uni/issues/1495
- 主题/FAQ：https://uview-plus.jiangruyi.com/guide/theme.html · https://v1.wot-ui.cn/guide/custom-theme.html · https://v1.wot-ui.cn/guide/common-problems.html · https://nutui-uniapp.pages.dev/guide/theme.html · https://nutui-uniapp.pages.dev/guide/faq
- 下载量：`https://api.npmjs.org/downloads/point/last-week/<pkg>`（2026-11-29 → 12-05）

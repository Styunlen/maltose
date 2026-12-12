# 术语表 (Glossary) — 区块样式与资源

## 区块资源（block asset）

WordPress 为区块注册的静态文件（CSS/JS），来源是 `block.json` 的 `style` /
`viewScript`，或 `wp_enqueue_block_style()` / `wp_register_block_style()`。

> **译法约定**：`asset` 指静态文件时，中文统一译作「**资源**」。
> 中文里「资产」属于财务语义，不用于技术资源；因此
> `block asset bridge` 的中文名是「**区块资源桥接**」（简称「资源桥接」）。

## CSS 投递模式（styleMode）

- **wordpressHead（默认）**：前台 `wp_head()` 捕获，按 WordPress 原序注入
  core/plugin `<style>` 与 stylesheet link。主题样式默认排除
  （`includeThemeStyles=false`）；JS 仍由 `post-assets` 投递，`wp_head` 里的
  重复脚本会被丢弃。
- **assetBridge（回滚/降级）**：按块内联 + 文章/插件 CSS 拼接；
  `MALTOSE_STYLE_MODE=assetBridge` 可切回，head 捕获失败时也会自动回退。

## 区块资源桥接（block asset bridge）

`assetBridge` 模式下解析并投递区块样式的桥接层，包含三段：

1. `GET /wp-json/maltose/v1/block-assets?names=…`：把块名解析成 WP 注册的
   样式句柄，再解析成真实 URL（依赖递归展开）。
2. 文章页按块**内联** `<style>`，等价于 `wp_maybe_inline_styles()`。
3. `/api/block-library`：桥接不可用时的降级 `<link>`。

## wp-block-library

WP 核心的区块样式句柄。开启
`should_load_separate_core_block_assets()` 后，它指向
`wp-includes/css/dist/block-library/common.min.css`（仅共享工具类，约 4 KB），
单个核心块的样式由 `wp-includes/blocks/<name>/style.min.css` 提供。
降级路径需要完整库时，代理把 `common.min.css` 映射成同目录的
`style.min.css`（同版本、同源）。

## 按块内联（per-block inline styles）

`assetBridge` 模式下的等价实现：只把当前文章实际用到的块样式内联进
`<style slot="head">`，避免全量 140 KB 样式表。缓存键为
`cacheVersion|sortedBlockNames`；`cacheVersion` 是不透明 HMAC，WP/主题/插件
或策略变化都会失效。

## 对齐（alignwide / alignfull）

WP 只输出类名，宽度由主题决定：

- **区块主题**：`theme.json` 的 `settings.layout.contentSize` / `wideSize`
  生成 `--wp--style--global--content-size` / `--wide-size`，并输出
  `.is-layout-constrained > .alignwide { max-width: … }`。
- **经典主题**：不输出任何宽度规则（线上 Argon 即如此，
  无 `theme.json`、无相关变量）。
- **本项目**：`alignwide` / `alignfull` 都限制在正文列（`.post-content`
  800px）内，视觉等同普通块。full-bleed 的通用写法是
  `width: 100vw; margin-inline: calc(50% - 50vw)`（`50%` 是容器半宽、
  `50vw` 是视口半宽，负 margin 抵消居中偏移），需 `html { overflow-x: clip }`
  兜底滚动条；本项目未采用。

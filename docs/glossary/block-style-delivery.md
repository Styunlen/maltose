# 术语表 (Glossary) — 区块样式与资源

## 区块资源（block asset）

WordPress 为区块注册的静态文件（CSS/JS），来源是 `block.json` 的 `style` /
`viewScript`，或 `wp_enqueue_block_style()` / `wp_register_block_style()`。

> **译法约定**：中文统一译作「**资源**」，不译「资产」。
> 「资产」在中文语境指财务资产；静态文件的标准译法是「静态资源」，
> 所以「asset bridge」译作「**资源桥接**」，不译「资产桥」。

## 区块资源桥接（block asset bridge）

本项目解析并投递区块样式的桥接层，包含三段：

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

等价于 `wp_maybe_inline_styles()`：只把当前文章实际用到的块样式内联进
`<style slot="head">`，避免全量 140 KB 样式表。缓存键为
`${wpVersion}|${sortedBlockNames}`；WP 升级会自然失效。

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

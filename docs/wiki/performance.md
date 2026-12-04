# 性能观测与回归

配套决策：[ADR-0052](../adr/0052-performance-observability.md)。

## 1. 看单次请求

每个 SSR 页面响应带 `Server-Timing`：

```bash
curl -sI https://<site>/ | grep -i server-timing
```

```text
ssr;dur=2344;desc="/archives/post-1469.html"
gql;dur=2187;desc="1 queries, 0 hits, 0 stale, 1 misses"
q0;dur=2187;desc="ArticleBundle"
```

- `ssr`：中间件看到的渲染时间；普通流式响应只包含首字节前的查询。
- `gql`：最慢查询的耗时 + 查询数 / 命中数。
- `q0..q4`：最慢的 5 个 operation。
- 完整查询列表在 `ssr.perf` 日志里（流结束时记录），或使用下面的 `--buffer`。

`?perf=buffer` 会让服务端先读完整个流再响应，因此 `Server-Timing` 包含全部查询；只用于合成测量，不要给真实用户使用。

## 2. 路由数据 bundle（ADR-0053）

文章页和首页各只有一个主查询，失败会自动回退旧路径：

| 路由 | 主查询 | 内容 |
|---|---|---|
| `/archives/post-*.html` | `ArticleBundle` | 正文/editorBlocks + 前 20 条评论 + 群聊元数据 + 相邻文章 + 相关文章池 + 布局 |
| `/`、`/page/*` | `HomeBundle` | 首页卡片 + 置顶轮播 + 链接级侧栏 + 标签/分类 + 归档月份 + 布局；`mostViewedPosts`（随机推荐）仅桌面 |
| 首页侧栏（客户端） | `/api/home-sidebar` | hydration 后一次请求升级侧栏；<1280px 不请求 |

验证：

```bash
curl -sI 'http://localhost:4321/archives/post-1469.html?perf=buffer' | grep -i server-timing
```

应只看到 `q0;desc="ArticleBundle"` 或 `HomeBundle`。出现
`GetNodeByURI`/`GetPost`/`AdjacentPosts`/`RandomPosts` 说明 bundle 失败并回退，
检查服务端日志的 `article.bundle.fallback` 与 GraphQL 字段错误。

SEO 内容（正文、标题/描述/canonical、前 20 条评论、相邻/侧栏内链）都在 SSR HTML；
评论的虚拟列表只在 hydration 后接管，首屏 HTML 由 `StaticCommentList` 渲染。

## 3. 跑页面基准

```bash
pnpm perf                         # 当前本地，移动 UA，3 轮
pnpm perf --base https://staging --runs 5
pnpm perf --buffer                # 完整 Server-Timing（查询明细）
pnpm perf --check                 # 对比 perf/baseline.json（warm）
pnpm perf --json                  # 机器可读
```

- 默认 warm 模式：脚本先 warmup，再测 TTFB/total；用于回归预算。
- 冷启动：在 **staging 重启服务后** 立刻跑一次 `--buffer --warmup 0`；生产只做 warm 监控，没有清缓存端点。
- 路由清单在 `scripts/perf/pages.mjs` 的 `ROUTES`，新增页面加一行即可。
- `--check` 使用 `perf/baseline.json` 的 warm TTFB，默认允许 1.5× 波动。

## 4. 日志与阈值

| 环境变量 | 默认 | 作用 |
|---|---|---|
| `PERF_SLOW_MS` | 500 | 慢 GraphQL 查询/代理请求阈值 |
| `PERF_PAGE_SLOW_MS` | 1000 | 慢页面 SSR 阈值 |

慢请求输出 `warn`，可被现有 ntfy sink 接收；正常请求是 `debug`。字段：

```text
event=ssr.perf route=/ ms=... queries=... hits=... misses=... slowest=[...]
event=graphql.slow op=MegaQuery ms=... cache=miss
event=graphql.proxy op=MegaQuery ms=... status=200 bytes=...
```

## 5. 回归处理

1. 先看 `Server-Timing` / `ssr.perf` 定位是哪个 operation 变慢；
2. 区分 cold miss、stale revalidate、cache hit；
3. 若某个查询持续慢：检查 TTL、是否需要合并查询/主题聚合、WP 侧 SQL；
4. 修复后更新 `perf/baseline.json`（仅在有意识地接受新水位时）。

## 6. 常驻 CPU 排查（ADR-0056）

页面“打开后什么都不做”仍占用 CPU 时，先用 CDP 看主线程空闲占用，而不是只看网络：

```js
// Playwright / CDP，页面稳定后测 5s
await client.send("Performance.enable");
const before = await client.send("Performance.getMetrics");
await page.waitForTimeout(5000);
const after = await client.send("Performance.getMetrics");
// TaskDuration / 5s = 单核占用比例
```

同时用 `document.getAnimations()` 找无限 CSS 动画，用包裹 `requestAnimationFrame` 的方式找持续帧循环。当前已处理的常驻来源：

| 来源 | 处理方式 | 实测 |
|---|---|---|
| Lenis `autoRaf` | 触屏不创建，桌面按需 rAF，停手即停帧 | 移动 `/分页测试` 3.6% → **1.0%** |
| 首页 DottedGlow + BackgroundBeams | 入场播放 6s 后暂停并保留静态帧；移入 Hero 恢复 | 首页 20.4% → **~0.7%**（暂停后） |
| 首页骨架 shimmer | IntersectionObserver 离屏 `animation-play-state: paused` | 首屏外 0 帧 |
| Live2D | 空闲 30fps、离屏/隐藏停循环、像素比 1、低端默认隐藏 | 文章 11.1% → **6.6%** |

注意：`content-visibility: auto` 在 Chromium 下不会暂停 CSS 动画，离屏 shimmer 必须用 `animation-play-state`（或在可视性回调里切换）。

滚动期同样避免“每个 scroll 事件都碰 React/布局”：

- 阅读进度条直接写 fill 的 `transform`，文字/aria 只在整数百分比变化时更新；文章边界缓存，只在 resize/内容变化时重算；
- “回到顶部”阈值用 400px 处的 `IntersectionObserver` 哨兵，不再在 scroll 里读 `window.scrollY`；
- Hover 预览与全局 tooltip 的 scroll 监听只在卡片/提示可见时挂载（它们是 fixed 定位，滚动必须关闭）；
- 顶部阅读进度条用 30fps rAF 直接写 `scaleX`，不再使用 motion 的 `useScroll` + `useSpring`；
- Lenis 的手动循环限制在约 60fps（120Hz 屏不会把每次滚动更新跑两遍）；
- 侧栏 opacity 变量只在值变化时写。剩余的滚动开销主要是 120Hz 平滑滚动的绘制本身。

## 7. 未来扩展

- 真实用户 Core Web Vitals：`web-vitals` + `/api/perf/vitals`，采样上报 LCP/CLS/INP；
- staging 定时任务/CI 跑 `pnpm perf --check`，异常推送 ntfy；
- 对新页面默认要求：显式 TTL、必要时合并查询、能用 `Server-Timing` 看到查询明细。

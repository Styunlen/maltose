# GraphQL Proxy 缓存层评估

- 日期：2026-12-22
- 状态：评估记录，**暂不实施**；后续如启动，应作为独立需求做设计/测试
- 涉及：`apps/web/src/pages/api/graphql-proxy.ts`、`apps/web/src/api/ssr/client.ts`、`apps/web/src/lib/lru-link.ts`、`apps/web/src/lib/cache/*`、ADR-0024、ADR-0032

## 背景

2026-12-22 01:40–01:43（CST），某外部 IP（`<redacted>`）在几分钟内对站点发起约 1144 次抓取（大量标签归档、`/search`，以及约 40 次 `/分页测试`），Astro SSR 向 WordPress 发出大量 GraphQL 请求。

- PHP-FPM 在 01:40:59 达到 `pm.max_children=50`，慢日志出现大量 30–35 秒的 WPGraphQL 请求，load average 峰值约 51。
- EdgeOne 在约 16 秒后返回 `554 Response Timeout`，`/wp-json` 同步超时。
- 前台 `EmojiPicker` 请求 `reactionEmojiPacks` 失败，进入 `catalogError`，显示「表情加载失败」。
- 爬虫停止后恢复：01:47 `reactionEmojiPacks` 返回 200（约 0.47s），表情包「小栗子 → 鼠脑过载」正常加载。

排查时提出的架构问题：`/api/graphql-proxy` 目前没有缓存，是否应该把 SSR 的 LruLink 缓存迁移到 proxy，或直接在 proxy 增加缓存层？

## 当前缓存拓扑

### SSR 查询

```
getQuery()/client.query()
  → ApolloClient
  → [LruLink → errorLink → httpLink]
  → http://localhost:${PORT}/api/graphql-proxy
  → WordPress GraphQL（WORDPRESS_API_URL）
```

- `LruLink`（`apps/web/src/lib/lru-link.ts`）按 operation + 稳定 variables 计算 key，缓存后端由 `GRAPHQL_CACHE_DRIVER` 选择（memory / LMDB / Redis）。
- 生产配置：`GRAPHQL_CACHE_DRIVER=lmdb`，共享 store 位于 `GRAPHQL_CACHE_PATH=/usr/local/lighthouse/softwares/maltose/.cache/graphql`。
- 特性：per-operation `TTL_CONFIG`、默认 60s、SWR（`revalidateThreshold=0.5`）、adaptive TTL、并发 miss 合并（`missInflight`）、网络失败时回退 stale、`STRONG_CONSISTENCY` 钩子、perf 指标（`recordPerfQuery`）。
- 认证隔离：若 Apollo operation context 带 `Authorization`，`makeCacheKey` 追加 `sha256(token)` 后缀。当前 `getNodeByURI(uri, wpToken)` 通过 context 传 Authorization。
- mutation 失效：Astro API 路由在评论 create/update/delete/rebind/history 成功后调用 `__internalLruCache.deleteByPrefix(...)`（如 `GetNodeByURI:`、`CommentUiBundle:`、`ArticleBundle:`、`HomePosts:`、`MegaQuery:` 等）。

### 浏览器查询

```
browserClient.graphql()
  → POST /api/graphql-proxy
  → WordPress GraphQL
```

- `browserClient` 直接 POST `/api/graphql-proxy`，**不经过 LruLink**。
- 浏览器请求认证不靠 `Authorization`（由 proxy 从 `wp_token` cookie / `context.locals` 解析，reaction 操作再注入 `Authorization` 或 `X-Maltose-Actor`）。
- `ReactionEmojiPacks` 只在 `EmojiPicker` 挂载（打开弹窗）时请求；`loadReactionEmojiPacks()` 用 `window.__maltoseReactionPacksPromise` 在单页内合并并发请求，不是跨页面/跨请求的 TTL 缓存。
- `reactionSummaries` 等查询包含 viewer `reacted` 状态，受用户/访客身份影响。

### `/api/graphql-proxy`

- 负责：blocked operation 检查、mutation 鉴权、OTP/view/reaction 限流、visitor actor 解析与合并、签名头、转发 WP、SSE `reaction.changed` 发布、`Server-Timing`/日志。
- **没有缓存层**（不读/写 CacheStore；无 SWR、无 miss 合并、无 stale 回退）。

## 评估结论

**当前不建议做通用 proxy 缓存层，也不建议立刻把 SSR LruLink 整体迁移到 proxy。**

### 迁移到 proxy 的潜在收益

- 统一 SSR 与浏览器的缓存入口：所有 GraphQL 流量都经过 proxy，可共享 key、store、失效逻辑。
- proxy 已经能拿到请求上下文（cookie、`wpUserId`、visitor actor、Authorization），统一计算身份维度更方便。
- 浏览器公开只读查询（如 `ReactionEmojiPacks`）能自然受益，WP 抖动时可 stale 兜底。
- 长期可能简化 SSR Apollo client（移除自定义 LruLink）。

### 不整体迁移的原因 / 风险

1. **SSR 热命中变慢**
   - 当前 LruLink 命中在 Apollo client 内完成，memory/LMDB 同步读，实测 `gql` 命中约 2–4ms，不经过 HTTP。
   - 迁移到 proxy 后，即使命中也要经过 SSR → `localhost:PORT/api/graphql-proxy` 的本地 HTTP 往返、JSON 序列化/解析、路由处理，再返回 Apollo；每个 GraphQL 查询都增加开销。

2. **SWR / 并发 / 降级语义要重写**
   - 需要在 HTTP 层重新实现 TTL_CONFIG、SWR 后台刷新、adaptive TTL、并发 miss 合并、stale-on-error、perf/Server-Timing 指标等，否则缓存行为退化。
   - `LruLink` 的 request 需同步返回 Observable，现有实现依赖 Apollo link 生命周期；proxy 路由要另行设计后台 revalidate 的生命周期与错误处理。

3. **缓存 key 与身份隔离更复杂**
   - SSR 只执行代码内固定查询文档，`makeCacheKey` 用 operationName + 稳定 variables + 可选 Authorization token hash。
   - proxy 接收浏览器任意 GraphQL 文本：key 还必须包含规范化 query 的 hash（避免同名不同 selection set 碰撞）、以及 cookie 解析出的 `wpUserId`/token hash/visitor actor（否则 `reactionSummaries.reacted` 等会串用户）。
   - 不能缓存 mutation、通知/收藏/预览等私有查询（或必须严格按身份隔离并控制存储/过期），也要跳过非 200/带 `errors` 响应。
   - 若直接对全部请求开启缓存，存在隐私泄露和缓存投毒风险。

4. **失效链路需要整体迁移**
   - 现有评论 API 路由调用 `__internalLruCache.deleteByPrefix(...)`；迁移后需要改用共享 cache API 或集中到 proxy 的 mutation 后失效逻辑。
   - 浏览器 mutation（`toggleReaction`、`recordPostView` 等）也经过 proxy，需要确认哪些缓存前缀要失效，避免写后读旧数据。

5. **双缓存或大重构**
   - 保留 SSR LruLink 再在 proxy 加缓存会形成两层缓存，TTL/失效语义不一致。
   - 移除 SSR LruLink 则要一起改 `cacheStore`、`__internalLruCache`、`friends.ts`、`warmCache()`、perf 指标、评论 API 失效调用和相关单测，改动面大。

6. **不解决这次的根因**
   - 本次故障是爬虫集中请求 SSR 页面（大量唯一标签归档、`/分页测试` 等）导致 WordPress/PHP-FPM 打满。
   - SSR 缓存冷 miss 仍会回源；将缓存从 Apollo client 搬到 proxy 不会减少唯一 URL 的冷查询，也不会阻止爬虫继续打满 PHP-FPM。
   - 直接根因治理应优先在 EdgeOne/WAF 限流/挑战异常爬虫、缓存/保护重页面。

## 建议路线

- **P0（根因治理）**：EdgeOne/WAF 限制高频抓取；对标签归档等页面利用 CDN HTML 缓存；保护 `/分页测试` 等重页面；观察 PHP-FPM 容量。
- **P1（可选轻量兜底）**：保留 SSR LruLink 不动，仅在 proxy 对公开只读白名单（如精确的 `ReactionEmojiPacks` 查询）加缓存：
  - 复用现有 `CacheStore`（LMDB/Redis），TTL 约 60s，失败时返回 stale；
  - key 包含 `operationName + sha256(query + stable variables)`，不包含用户身份（仅公开查询）；
  - 跳过 mutation、带 Authorization 的请求、非白名单查询、错误响应；
  - 或在浏览器端对 `ReactionEmojiPacks` 做 session/localStorage 缓存 + 旧目录兜底（更轻量，但首次访问仍可能失败）。
- **P2（仅当确实需要统一缓存架构时）**：单独立项 ADR，将缓存核心抽成共享模块（store + key + TTL/SWR + 失效 API），评估 proxy 层统一缓存，并完成基准测试与安全测试后再迁移；不纳入当前热修。

## 后续单独测试计划（启动该需求时）

### 若只做窄缓存（ReactionEmojiPacks）
- 单测：精确 query 命中、变量变化/不同 query 不串 key、非白名单查询不走缓存、mutation/Authorization 请求绕过、错误响应不写缓存、stale-on-error 回退、TTL 过期刷新。
- 多 worker：使用 LMDB/Redis 时不同进程共享条目；失效/TTL 行为一致。
- 集成：WordPress 超时/5xx 时浏览器表情弹窗仍能显示上次成功的目录；后台修改表情包后 TTL 内可见。
- 负载验证：模拟 WP 慢响应时，重复打开弹窗不会持续穿透到 WP。

### 若评估整体迁移到 proxy
- 先抽共享 cache 核心模块，再对比 SSR 热命中延迟（现 LruLink vs proxy）与内存/JSON 开销。
- 测试身份隔离（匿名、登录 A/B、visitor actor、token 刷新）、query hash 防碰撞、mutation 禁止缓存。
- 迁移并回归全部 `deleteByPrefix` 失效链路（评论 create/update/delete/rebind/history、reaction 等）与 stale 回退。
- 更新 `api-client-cache.test.ts`、`lru-link.test.ts`、评论 API 测试与 perf/Server-Timing 断言。
- 压测：爬虫式高频多 URL 请求下 PHP-FPM 与 proxy CPU/缓存命中率变化，确认是否真正降低 WordPress 压力。

## 备注

- 此文档只记录评估，不对应任何代码改动或已接受 ADR。
- 如后续决定实施「整体迁移」或「窄缓存」，应另开需求/ADR 并按仓库流程评审、测试。

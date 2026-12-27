# 术语表 (Glossary) — 评论通知与消息中心

## 订阅键（subscriber key）

`maltose_comment_subscriptions.subscriber_key` 的取值：注册用户为
`u:<user_id>`，仅邮箱的游客为 `e:<sha256(小写去空格邮箱)>`。同一订阅键 × 文章唯一。
游客用同一邮箱登录后，登录钩子会把其订阅与排队的通知重写为 `u:<id>`。

## 回复通知（reply）

父评论作者收到的那一条通知。一个被回复的评论只产生一条 reply，不再重复产生
post；评论者本人永远不通知。数据落在 `maltose_notifications.type = 'reply'`。

## 文章通知（post）

文章订阅者（含文章作者）在新评论出现时收到的通知。回复接收者会从 post 循环中
排除；文章作者也是普通订阅者（站内必达，邮件按开关）。

## 邮件合并窗口（email coalescing window）

同一订阅键 × 文章 × 类型的未发送行，最早一条满 5 分钟后由每分钟的 WP-Cron
合并成一封邮件发送，避免热文刷屏。邮件发送前会再次检查订阅开关；退订后跳过
邮件但保留站内消息。失败最多重试 3 次。

## 退订令牌（unsubscribe token）

`base64url(payload) + "." + hex(HMAC-SHA256(payload, maltose_secret_key))`，
payload 为 `{v, sub, post, type, title, exp}`，有效期一年。邮件链接只打开
`/unsubscribe` 确认页；真正的退订是页面上的 POST，避免邮箱扫描器误触。

## 消息中心（message center）

`/me/notifications`：全部 / 未读 / 回收站三态，按 id 游标分页。已读/未读长期
保留；移入回收站的通知 7 天后由每日 cron 物理删除，也可手动清空。`/me` 上
显示未读角标，`/me/notification-settings` 管理每篇文章的两个邮件开关。

## SSE 事件总线（event bus）

`POST /api/internal/events`（仅本机 + 共享密钥签名）接收 WordPress 的收件人
数组，进程内按 userId 广播到 `GET /api/events/stream`；服务端每 10 秒发送
`: ping` 心跳并发送初始 `: connected`，响应使用 `no-store, no-transform`、
`Connection: keep-alive` 与 `X-Accel-Buffering: no`。前端共享单一 EventSource：
页签 hidden 时主动断开，恢复 visible 时自动重建单连接并分发 open（文章评论
映射 `stream.open` 触发补偿刷新）；SSE 出错时降级为 30 秒轮询。nginx 必须为
`/api/events/stream` 提供专用 location（关闭 buffering/cache/gzip，读写超时
1h，清除 Connection upgrade）并对 `/api/internal/events` 公网 deny。当前为
单进程实现，pm2 多 worker 时需换成 Redis pub/sub（生产默认 1 worker）。

## 通知 Toast 抑制（toast suppression）

新通知默认逐条弹 toast（最多同时 3 条）。在 `/me/notifications` 页面或页头
铃铛 Popover 打开时，通过引用计数抑制 toast，仍照常更新未读角标。

## 统一 Toast（animate-ui toast）

全站仅一个 `Toast.createToastManager()` 实例 + `<Toaster>`（前台挂在
`LayoutShell`，Admin 挂在自己的根节点）。调用方使用 `toast()` /
`toast.success/error/info/warning`，不再各自维护 `setToast` 状态。

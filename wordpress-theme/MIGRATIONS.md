# Maltose 后端迁移登记（MIGRATIONS.md）

> 约定：**每次后端更新若需要对存量数据做一次性处理，必须先在这里登记一个迁移条目，
> 并通过 `MaltoseMigrations` 注册表在后台执行。** 不再允许散落的一次性脚本。

## 约定（MANDATORY）

1. 每个迁移在 `wordpress-theme/includes/class-migrations.php` 的
   `MaltoseMigrations::init()` 中用 `self::register([...])` 登记，字段：
   `id`（小写 kebab，稳定）、`version`（整数，同 id 递增）、`label`、
   `description`（做什么 + 为何）、`callback`（**幂等**，返回可序列化结果）。
2. `run(id@version)` 幂等：已应用则跳过并返回 `already=true`，不重复执行。
   应用状态存 option `maltose_migrations_applied`（键 `id@version`，
   值 `{ appliedAt, ok, result }`）。
3. 每个条目须在下方表格登记：迁移 id、版本、日期、说明、回滚 / 验证方式。
4. 只做「增量」迁移；禁止对已应用迁移改版本号。行为变了就开新版本
   （`id@2`），旧版本保留记录。

## 迁移清单

| id@version | 日期 | 说明 | 回滚 / 验证 |
|---|---|---|---|
| `block-client-ids@1` | 2026-11-25 | 为历史文章（post + page）每个块补写持久化 clientId（UUID），已有 clientId 跳过。ADR-0036 P3。 | 幂等：重复执行 updated=0。无数据回滚（仅补写 clientId 属性，不改块结构）；如需回滚可从备份恢复 post_content。验证：后台执行后 `updated` 计数，段落评论锚定稳定。 |
| `comment-notifications@1` | 2026-12-14 | 创建 `maltose_comment_subscriptions` / `maltose_notifications` 两张表（订阅、站内消息、邮件队列、回收站、去重键）。 | 幂等：`dbDelta` + 已存在表升级；不删业务数据。验证：两张表存在、通知 schema 版本正确。 |
| `interactions@1` | 2026-12-19 | 1.4.0 合并迁移：通知表 `dedup_key` / `in_site`、`maltose_reactions`、自定义表情包表与 `picker_scale`（并归一旧 custom key）、旧 `shuoshuo` → `moment`（含重写规则）、Argon 历史 upvotes 导入。替代开发期 `comment-notifications@2/@3`、`reaction-packs@1/@2`、`moments@1`、`reactions@1`、`argon-upvotes@1`。 | 幂等：单回调依次调用各 installer/migrate，保留原 Argon meta；从 v1.3.1 线上数据状态可直接一次升级。验证：后台只显示该一条本次发布迁移；重复执行 `already=true`；旧开发期 applied key 需从 `maltose_migrations_applied` 清理。 |

## 1.4.0 迁移口径

- 线上默认按上一发布版本（v1.3.1）数据状态升级；开发期间拆分的中间迁移不再作为正式升级步骤。
- 仅保留基线 `block-client-ids@1`、`comment-notifications@1` 及本次合并迁移 `interactions@1`。
- 发布时若生产已提前执行过开发期迁移，`interactions@1` 仍幂等可执行；随后将 `maltose_migrations_applied` 规范化为「基线已有记录 + `interactions@1`」并移除开发期 key。

## 本次（群聊评论区）说明

- 块评论过滤/计数（`maltoseBlockClientId` 过滤 + `blockCommentCounts`）**不需要数据迁移**：
  直接 LIKE 现有 `maltose_block_ref` JSON（`{"clientId":"...","snippet":"..."}`，`wp_json_encode`
  无空格），未新增 `maltose_block_client_id` meta。
- 群聊成员数据（`commentGroupMeta`）由现有评论列表实时推导，无迁移。
- 群聊标题/文案（`maltose_comment_group_title` 等）为普通 option，无迁移。

## 后续基础设施

- 量级变大时（成员/块计数聚合、专用索引 meta），按本约定登记迁移（如
  `comment-group-aggregate@1`、`block-count-index@1`），不要手写临时脚本。

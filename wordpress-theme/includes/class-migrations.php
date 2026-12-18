<?php
/**
 * Maltose — 后端迁移注册表（MIGRATIONS.md 约定的执行载体）
 *
 * 统一登记主题需要「一次性但可幂等」执行的后端变更。每个迁移声明：
 *
 *   id          → 稳定标识（小写 kebab）
 *   version     → 整数版本（同 id 递增）
 *   label       → 后台显示名
 *   description → 说明（做什么 / 为何）
 *   callback    → 幂等回调，返回可序列化结果
 *
 * 应用状态存于 option `maltose_migrations_applied`，键为 `id@version`，
 * 值为 ['appliedAt' => ISO, 'ok' => bool, 'result' => mixed]。run(id) 幂等：
 * 已应用则直接返回 already=true，不重复执行。一次性脚本不再允许散落，必须
 * 注册进后台（ADR-0051 / MIGRATIONS.md）。
 */

defined('ABSPATH') || exit;

class MaltoseMigrations {

    const APPLIED_OPTION = 'maltose_migrations_applied';
    /** 应用记录结构的 schema 版本（后台「迁移与版本」区块展示）。 */
    const SCHEMA_VERSION = 1;

    /** @var array<string, array{id:string,version:int,label:string,description:string,callback:callable}> */
    private static $registry = [];

    public static function init(): void {
        // 段落 clientId 补写：ADR-0036 P3 已有的一键迁移，纳入注册表统一管理。
        self::register([
            'id'          => 'block-client-ids',
            'version'     => 1,
            'label'       => '段落 clientId 补写',
            'description' => '为历史文章（post + page）每个块补写持久化 clientId（UUID），幂等，已有 clientId 的块跳过。',
            'callback'    => static fn() => MaltoseBlockReference::migrateAllPosts(),
        ]);

        self::register([
            'id'          => 'comment-notifications',
            'version'     => 1,
            'label'       => '评论通知与订阅表',
            'description' => '创建 maltose_comment_subscriptions 与 maltose_notifications 两张表（回复/文章订阅、站内消息、邮件队列、回收站），并为通知添加收件人去重键。',
            'callback'    => static fn() => MaltoseNotificationStore::install(),
        ]);

        self::register([
            'id'          => 'comment-notifications',
            'version'     => 2,
            'label'       => '通知去重键支持 reaction',
            'description' => '为 maltose_notifications 添加 dedup_key 并回填旧通知，把唯一键从 (subscriber_key, comment_id) 换成 (subscriber_key, dedup_key)，供 reaction 站内通知按操作者去重使用。',
            'callback'    => static fn() => MaltoseNotificationStore::install(),
        ]);

        self::register([
            'id'          => 'comment-notifications',
            'version'     => 3,
            'label'       => '通知站内可见标记（reaction 偏好）',
            'description' => '为 maltose_notifications 添加 in_site 列（默认 1），支持“关闭站内通知、仅保留 reaction 邮件”的行只进邮件队列而不出现在站内消息/角标。',
            'callback'    => static fn() => MaltoseNotificationStore::install(),
        ]);

        self::register([
            'id'          => 'reaction-packs',
            'version'     => 1,
            'label'       => '自定义表情包数据表',
            'description' => '创建 maltose_reaction_packs / maltose_reaction_emojis 两张表，并把历史遗留的 custom:<raw> 反应/收藏 key 按新规则幂等归一迁移。',
            'callback'    => static fn() => MaltoseReactionPacks::install(),
        ]);

        self::register([
            'id'          => 'reaction-packs',
            'version'     => 2,
            'label'       => '表情包选择器网格缩放字段',
            'description' => '为 maltose_reaction_packs 添加 picker_scale 列（80–200 百分比，默认 100），用于按表情包缩放选择器网格中的自定义表情大小。',
            'callback'    => static fn() => MaltoseReactionPacks::install(),
        ]);

        self::register([
            'id'          => 'moments',
            'version'     => 1,
            'label'       => '旧说说归并为 moment CPT',
            'description' => '将 post_type=shuoshuo 的旧内容批量改为 post_type=moment（保留 ID/评论/post meta，旧点赞引用不受影响），并刷新 /moments/post-<ID>.html 固定链接重写规则。',
            'callback'    => static fn() => MaltoseMoments::migrateLegacy(),
        ]);

        self::register([
            'id'          => 'reactions',
            'version'     => 1,
            'label'       => '互动反应表',
            'description' => '创建 maltose_reactions 表（文章/评论/说说的表情反应，含登录用户与访客 actor_key、权重与来源），供 P1 互动与实时功能使用。',
            'callback'    => static fn() => MaltoseReactionStore::install(),
        ]);

        self::register([
            'id'          => 'argon-upvotes',
            'version'     => 1,
            'label'       => '迁移 Argon 点赞数据',
            'description' => '把 Argon 旧版评论/说说 upvotes meta 导入 maltose_reactions（actor_key=legacy:argon_upvotes，幂等，保留原 meta 不改动）。',
            'callback'    => static fn() => MaltoseReactionStore::importLegacyUpvotes(),
        ]);
    }

    public static function register(array $def): void {
        $key = self::keyOf($def);
        self::$registry[$key] = [
            'id'          => (string) $def['id'],
            'version'     => (int) $def['version'],
            'label'       => (string) ($def['label'] ?? $def['id']),
            'description' => (string) ($def['description'] ?? ''),
            'callback'    => $def['callback'],
        ];
    }

    public static function keyOf(array $def): string {
        return (string) $def['id'] . '@' . (int) $def['version'];
    }

    /** @return array<string, array{appliedAt:string,ok:bool,result:mixed}> */
    public static function applied(): array {
        $applied = get_option(self::APPLIED_OPTION, []);
        return is_array($applied) ? $applied : [];
    }

    /**
     * 幂等执行某迁移。返回结果数组，便于后台/日志展示。
     *
     * @return array{key:string,label:string,applied:bool,already:bool,appliedAt:?string,ok:?bool,result:mixed}
     */
    public static function run(string $key): array {
        if (!isset(self::$registry[$key])) {
            return [
                'key'       => $key,
                'label'     => '',
                'applied'   => false,
                'already'   => false,
                'appliedAt' => null,
                'ok'        => null,
                'result'    => '未登记的迁移：' . $key,
            ];
        }

        $applied = self::applied();
        if (isset($applied[$key])) {
            return [
                'key'       => $key,
                'label'     => self::$registry[$key]['label'],
                'applied'   => true,
                'already'   => true,
                'appliedAt' => $applied[$key]['appliedAt'] ?? null,
                'ok'        => (bool) ($applied[$key]['ok'] ?? true),
                'result'    => $applied[$key]['result'] ?? null,
            ];
        }

        $result = null;
        $ok = true;
        try {
            $callback = self::$registry[$key]['callback'];
            $result = $callback();
        } catch (\Throwable $e) {
            $ok = false;
            $result = $e->getMessage();
        }

        $record = [
            'appliedAt' => gmdate('c'),
            'ok'        => $ok,
            'result'    => $result,
        ];
        $applied[$key] = $record;
        update_option(self::APPLIED_OPTION, $applied);

        return [
            'key'       => $key,
            'label'     => self::$registry[$key]['label'],
            'applied'   => true,
            'already'   => false,
            'appliedAt' => $record['appliedAt'],
            'ok'        => $ok,
            'result'    => $result,
        ];
    }

    /**
     * 全部迁移的状态列表（含未应用项），供后台「迁移与版本」区块与 REST 读取。
     *
     * @return array{schemaVersion:int,items:array<int,array{key:string,label:string,version:int,description:string,applied:bool,appliedAt:?string,ok:?bool,result:mixed}>}
     */
    public static function status(): array {
        $applied = self::applied();
        $items = [];
        foreach (self::$registry as $key => $def) {
            $record = $applied[$key] ?? null;
            $items[] = [
                'key'         => $key,
                'label'       => $def['label'],
                'version'     => $def['version'],
                'description' => $def['description'],
                'applied'     => $record !== null,
                'appliedAt'   => $record['appliedAt'] ?? null,
                'ok'          => $record !== null ? (bool) ($record['ok'] ?? true) : null,
                'result'      => $record['result'] ?? null,
            ];
        }
        return ['schemaVersion' => self::SCHEMA_VERSION, 'items' => $items];
    }
}

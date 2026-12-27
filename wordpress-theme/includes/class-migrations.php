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

        // 1.4.0 consolidates the development-only migrations into one
        // idempotent upgrade from the previous v1.3.1 online data state.
        self::register([
            'id'          => 'interactions',
            'version'     => 1,
            'label'       => '互动功能数据升级（1.4.0）',
            'description' => '合并开发期迁移为一次幂等升级：通知表 dedup_key/in_site、maltose_reactions、自定义表情包表与 picker_scale、旧 shuoshuo→moment 转换、Argon 历史 upvotes 导入。',
            'callback'    => static function () {
                return [
                    'notifications'  => MaltoseNotificationStore::install(),
                    'reactions'      => MaltoseReactionStore::install(),
                    'reaction_packs' => MaltoseReactionPacks::install(),
                    'moments'        => MaltoseMoments::migrateLegacy(),
                    'argon_upvotes'  => MaltoseReactionStore::importLegacyUpvotes(),
                ];
            },
        ]);

        self::register([
            'id'          => 'moments-cache',
            'version'     => 1,
            'label'       => '清理说说过期对象缓存',
            'description' => '清理旧 shuoshuo→moment 转换后残留在 posts 组的过期缓存对象（如 1593 仍被缓存为 shuoshuo），幂等，无数据改动。',
            'callback'    => static fn() => MaltoseMoments::repairCachedPostTypes(),
        ]);

        self::register([
            'id'          => 'reaction-packs-picker-size',
            'version'     => 1,
            'label'       => '自定义表情包固定像素尺寸',
            'description' => '为 maltose_reaction_packs 表新增可空的 picker_size_px 列（16–200 px 固定表情显示大小），幂等，不改动既有数据。',
            'callback'    => static fn() => MaltoseReactionPacks::install(),
        ]);

        // 1.6.0 consolidates the development-only migrations since the
        // previous v1.5.0 release into one idempotent upgrade.
        self::register([
            'id'          => 'release-1-6',
            'version'     => 1,
            'label'       => __('1.6.0 数据升级', 'maltose'),
            'description' => __('合并 1.6.0 开发期迁移为一次幂等升级：扫描现有说说正文底部话题标签并写入 moment_tag 词条与同步快照，不改写正文、不调用全局缓存 flush。', 'maltose'),
            'callback'    => static fn() => [
                'moment_tags' => MaltoseMomentTags::migrateExisting(),
            ],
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

<?php
/**
 * Maltose — interaction reactions storage (P1).
 *
 * One table `maltose_reactions` holds weighted reactions on three object types:
 *   - post    → published post/page
 *   - comment → approved, non-pingback/trackback comment on a published post
 *   - moment  → published moment/shuoshuo post
 *
 * Actor keys are either `u:<userId>` (registered) or `v:<64 hex>` (visitor
 * token resolved by Astro). Legacy Argon upvotes are imported as
 * `legacy:argon_upvotes` rows (never accepted for new toggles). All timestamps
 * are UTC (`gmdate`).
 */

defined('ABSPATH') || exit;

class MaltoseReactionStore {

    const TABLE = 'maltose_reactions';
    const SCHEMA_VERSION = '1';
    const OBJECT_TYPES = ['post', 'comment', 'moment'];
    const LEGACY_ACTOR = 'legacy:argon_upvotes';
    const LEGACY_REACTION = 'unicode:👍';
    const MAX_SUMMARY_IDS = 100;

    /** @var bool|null */
    private static $tableExists = null;

    public static function table(): string {
        global $wpdb;
        return $wpdb->prefix . self::TABLE;
    }

    /** Create/upgrade the reactions table (idempotent, registered as a migration). */
    public static function install(): array {
        global $wpdb;
        require_once ABSPATH . 'wp-admin/includes/upgrade.php';

        $charset = $wpdb->get_charset_collate();
        $table = self::table();

        $sql = "CREATE TABLE {$table} (
            id bigint(20) unsigned NOT NULL AUTO_INCREMENT,
            object_type varchar(20) NOT NULL,
            object_id bigint(20) unsigned NOT NULL,
            actor_key varchar(80) NOT NULL,
            reaction_key varchar(120) NOT NULL,
            weight int(10) unsigned NOT NULL DEFAULT 1,
            source varchar(20) NOT NULL DEFAULT 'user',
            created_at datetime NOT NULL,
            updated_at datetime NOT NULL,
            PRIMARY KEY  (id),
            UNIQUE KEY actor_object_reaction (object_type, object_id, actor_key, reaction_key),
            KEY object_reaction (object_type, object_id, reaction_key),
            KEY actor_key (actor_key)
        ) {$charset};";

        dbDelta($sql);
        self::$tableExists = null;

        return [
            'table' => $table,
            'schema' => self::SCHEMA_VERSION,
        ];
    }

    /** Cheap guard for hooks/callbacks after partial or uninstall cleanup. */
    public static function tablesExist(): bool {
        if (self::$tableExists !== null) {
            return self::$tableExists;
        }
        global $wpdb;
        $table = self::table();
        self::$tableExists = $wpdb->get_var(
            $wpdb->prepare('SHOW TABLES LIKE %s', $wpdb->esc_like($table))
        ) === $table;
        return self::$tableExists;
    }

    /**
     * Per-object reaction summaries for a batch of ids.
     *
     * @param int[] $ids
     * @return array<int, array{objectId:int,total:int,reactions:array<int,array{key:string,count:int,reacted:bool}>,reacted:array<int,string>}>
     */
    public static function summarize(string $type, array $ids, ?string $actorKey): array {
        global $wpdb;

        if (!in_array($type, self::OBJECT_TYPES, true)) {
            return [];
        }

        $clean = [];
        $seen = [];
        foreach ($ids as $raw) {
            $id = (int) $raw;
            if ($id <= 0 || isset($seen[$id])) {
                continue;
            }
            $seen[$id] = true;
            $clean[] = $id;
            if (count($clean) >= self::MAX_SUMMARY_IDS) {
                break;
            }
        }
        if (!$clean) {
            return [];
        }

        $byId = [];
        foreach ($clean as $id) {
            $byId[$id] = [
                'objectId'  => $id,
                'total'     => 0,
                'reactions' => [],
                'reacted'   => [],
            ];
        }

        if (!self::tablesExist()) {
            return array_values($byId);
        }

        $table = self::table();
        $in = implode(',', array_fill(0, count($clean), '%d'));
        $args = array_merge([$type], $clean);

        $aggRows = $wpdb->get_results(
            $wpdb->prepare(
                "SELECT object_id, reaction_key, SUM(weight) AS total
                 FROM {$table}
                 WHERE object_type = %s AND object_id IN ({$in})
                 GROUP BY object_id, reaction_key",
                ...$args
            ),
            ARRAY_A
        );

        $agg = [];
        foreach (is_array($aggRows) ? $aggRows : [] as $row) {
            $objectId = (int) $row['object_id'];
            if (!isset($byId[$objectId])) {
                continue;
            }
            $agg[$objectId][] = [
                'key'   => (string) $row['reaction_key'],
                'count' => (int) $row['total'],
            ];
        }

        $actorSet = [];
        if ($actorKey !== null && $actorKey !== '') {
            $actorRows = $wpdb->get_results(
                $wpdb->prepare(
                    "SELECT object_id, reaction_key
                     FROM {$table}
                     WHERE object_type = %s AND actor_key = %s AND object_id IN ({$in})",
                    ...array_merge([$type, $actorKey], $clean)
                ),
                ARRAY_A
            );
            foreach (is_array($actorRows) ? $actorRows : [] as $row) {
                $actorSet[(int) $row['object_id']][(string) $row['reaction_key']] = true;
            }
        }

        foreach ($clean as $id) {
            $reactions = $agg[$id] ?? [];
            usort($reactions, static function (array $a, array $b): int {
                if ($a['count'] === $b['count']) {
                    return strcmp($a['key'], $b['key']);
                }
                return $b['count'] <=> $a['count'];
            });

            $total = 0;
            $outReactions = [];
            $reacted = [];
            foreach ($reactions as $reaction) {
                $total += $reaction['count'];
                $isReacted = isset($actorSet[$id][$reaction['key']]);
                $outReactions[] = [
                    'key'     => $reaction['key'],
                    'count'   => $reaction['count'],
                    'reacted' => $isReacted,
                ];
                if ($isReacted) {
                    $reacted[] = $reaction['key'];
                }
            }

            $byId[$id]['total'] = $total;
            $byId[$id]['reactions'] = $outReactions;
            $byId[$id]['reacted'] = $reacted;
        }

        return array_values($byId);
    }

    /**
     * Toggle one reaction for one actor.
     *
     * @return array{summary:array,postId:int}|WP_Error
     */
    public static function toggle(string $type, int $id, string $key, string $actorKey): array|WP_Error {
        global $wpdb;

        if (!self::isValidActor($actorKey)) {
            return new WP_Error('invalid_actor', '无法识别访客身份', ['status' => 400]);
        }

        $keyResult = self::validateReactionKey($key);
        if (is_wp_error($keyResult)) {
            return $keyResult;
        }
        $key = $keyResult;

        $object = self::resolveObject($type, $id);
        if (is_wp_error($object)) {
            return $object;
        }

        if (!self::tablesExist()) {
            return new WP_Error('reactions_table_missing', '互动数据表尚未准备好', ['status' => 500]);
        }

        $table = self::table();
        $existingId = $wpdb->get_var(
            $wpdb->prepare(
                "SELECT id FROM {$table}
                 WHERE object_type = %s AND object_id = %d AND actor_key = %s AND reaction_key = %s
                 LIMIT 1",
                $type,
                $id,
                $actorKey,
                $key
            )
        );

        $added = $existingId === null;
        if ($added && str_starts_with($key, 'custom:')) {
            if (!class_exists('MaltoseReactionPacks')
                || !MaltoseReactionPacks::isUsableForNewReaction($key)) {
                return new WP_Error('invalid_reaction', '表情不存在或已停用', ['status' => 400]);
            }
        }
        if ($existingId !== null) {
            $wpdb->delete($table, ['id' => (int) $existingId], ['%d']);
        } else {
            $now = gmdate('Y-m-d H:i:s');
            $inserted = $wpdb->query(
                $wpdb->prepare(
                    "INSERT INTO {$table}
                        (object_type, object_id, actor_key, reaction_key, weight, source, created_at, updated_at)
                     VALUES (%s, %d, %s, %s, 1, 'user', %s, %s)",
                    $type,
                    $id,
                    $actorKey,
                    $key,
                    $now,
                    $now
                )
            );
            if ($inserted === false) {
                return new WP_Error('reaction_write_failed', '反应写入失败，请稍后重试', ['status' => 500]);
            }
        }

        $summaries = self::summarize($type, [$id], $actorKey);
        $summary = $summaries[0] ?? [
            'objectId'  => $id,
            'total'     => 0,
            'reactions' => [],
            'reacted'   => [],
        ];

        return [
            'summary' => $summary,
            'postId'  => $object['postId'],
            'added'   => $added,
        ];
    }

    /**
     * Merge visitor rows (`v:<64 hex>`) into a registered user (`u:<id>`).
     * Idempotent: repeated calls with the same input return 0.
     */
    public static function merge(string $fromActor, int $userId): int {
        global $wpdb;

        if ($userId <= 0 || !preg_match('/\Av:[a-f0-9]{64}\z/', $fromActor)) {
            return 0;
        }
        if (!self::tablesExist()) {
            return 0;
        }

        $table = self::table();
        $toActor = 'u:' . $userId;
        $rows = $wpdb->get_results(
            $wpdb->prepare(
                "SELECT id, object_type, object_id, reaction_key FROM {$table} WHERE actor_key = %s",
                $fromActor
            ),
            ARRAY_A
        );

        $merged = 0;
        foreach (is_array($rows) ? $rows : [] as $row) {
            $conflictId = $wpdb->get_var(
                $wpdb->prepare(
                    "SELECT id FROM {$table}
                     WHERE object_type = %s AND object_id = %d AND actor_key = %s AND reaction_key = %s
                     LIMIT 1",
                    (string) $row['object_type'],
                    (int) $row['object_id'],
                    $toActor,
                    (string) $row['reaction_key']
                )
            );
            if ($conflictId !== null) {
                $deleted = $wpdb->delete($table, ['id' => (int) $row['id']], ['%d']);
                if ($deleted) {
                    $merged++;
                }
                continue;
            }
            $updated = $wpdb->update(
                $table,
                [
                    'actor_key'  => $toActor,
                    'updated_at' => gmdate('Y-m-d H:i:s'),
                ],
                ['id' => (int) $row['id']],
                ['%s', '%s'],
                ['%d']
            );
            if ($updated !== false) {
                $merged++;
            }
        }

        return $merged;
    }

    /** Remove all reactions for one object (post/comment/moment deletion cleanup). */
    public static function deleteForObject(string $type, int $id): void {
        if ($id <= 0 || !in_array($type, self::OBJECT_TYPES, true) || !self::tablesExist()) {
            return;
        }
        global $wpdb;
        $wpdb->delete(
            self::table(),
            ['object_type' => $type, 'object_id' => $id],
            ['%s', '%d']
        );
    }

    /** Remove all reactions cast by one registered user. */
    public static function deleteForUser(int $userId): void {
        if ($userId <= 0 || !self::tablesExist()) {
            return;
        }
        global $wpdb;
        $wpdb->delete(self::table(), ['actor_key' => 'u:' . $userId], ['%s']);
    }

    public static function dropTables(): void {
        global $wpdb;
        $wpdb->query('DROP TABLE IF EXISTS ' . self::table());
        self::$tableExists = null;
    }

    /**
     * Read-only preview of legacy Argon upvotes (commentmeta + moment postmeta).
     *
     * @return array{applied:bool,table_ready:bool,comments:array{objects:int,total_weight:int},moments:array{objects:int,total_weight:int},total_weight:int}
     */
    public static function legacyPreview(): array {
        $applied = MaltoseMigrations::applied();
        $data = self::legacyData();
        $commentWeight = array_sum($data['comments']);
        $momentWeight = array_sum($data['moments']);

        return [
            'applied'      => isset($applied['argon-upvotes@1']),
            'table_ready'  => self::tablesExist(),
            'comments'     => [
                'objects'      => count($data['comments']),
                'total_weight' => (int) $commentWeight,
            ],
            'moments'      => [
                'objects'      => count($data['moments']),
                'total_weight' => (int) $momentWeight,
            ],
            'total_weight' => (int) ($commentWeight + $momentWeight),
        ];
    }

    /**
     * Import legacy Argon upvotes into the reactions table (idempotent).
     * Original meta rows are preserved.
     *
     * @return array{comments:array{objects:int,total_weight:int},moments:array{objects:int,total_weight:int},rows:int}
     */
    public static function importLegacyUpvotes(): array {
        global $wpdb;

        if (!self::tablesExist()) {
            self::install();
        }
        if (!self::tablesExist()) {
            throw new \RuntimeException('maltose_reactions 表创建失败');
        }

        $data = self::legacyData();
        $table = self::table();
        $now = gmdate('Y-m-d H:i:s');
        $inserted = 0;

        $targets = [
            'comment' => $data['comments'],
            'moment'  => $data['moments'],
        ];
        foreach ($targets as $objectType => $map) {
            foreach ($map as $objectId => $weight) {
                $result = $wpdb->query(
                    $wpdb->prepare(
                        "INSERT INTO {$table}
                            (object_type, object_id, actor_key, reaction_key, weight, source, created_at, updated_at)
                         VALUES (%s, %d, %s, %s, %d, 'argon', %s, %s)
                         ON DUPLICATE KEY UPDATE weight = VALUES(weight), updated_at = VALUES(updated_at)",
                        $objectType,
                        (int) $objectId,
                        self::LEGACY_ACTOR,
                        self::LEGACY_REACTION,
                        (int) $weight,
                        $now,
                        $now
                    )
                );
                if ($result !== false) {
                    $inserted++;
                }
            }
        }

        return [
            'comments' => [
                'objects'      => count($data['comments']),
                'total_weight' => (int) array_sum($data['comments']),
            ],
            'moments'  => [
                'objects'      => count($data['moments']),
                'total_weight' => (int) array_sum($data['moments']),
            ],
            'rows'     => $inserted,
        ];
    }

    // ── Internals ──────────────────────────────────────────────────────────

    /** @return array{comments:array<int,int>,moments:array<int,int>} object id => positive weight */
    private static function legacyData(): array {
        global $wpdb;

        $commentRows = $wpdb->get_results(
            "SELECT cm.comment_id AS object_id, SUM(CAST(cm.meta_value AS UNSIGNED)) AS weight
             FROM {$wpdb->commentmeta} cm
             INNER JOIN {$wpdb->comments} c ON c.comment_ID = cm.comment_id
             WHERE cm.meta_key = 'upvotes'
               AND cm.meta_value REGEXP '^[0-9]+$'
               AND CAST(cm.meta_value AS UNSIGNED) > 0
             GROUP BY cm.comment_id
             HAVING SUM(CAST(cm.meta_value AS UNSIGNED)) > 0",
            ARRAY_A
        );

        $momentRows = $wpdb->get_results(
            "SELECT pm.post_id AS object_id, SUM(CAST(pm.meta_value AS UNSIGNED)) AS weight
             FROM {$wpdb->postmeta} pm
             INNER JOIN {$wpdb->posts} p ON p.ID = pm.post_id
             WHERE pm.meta_key = 'upvotes'
               AND p.post_type IN ('shuoshuo', 'moment')
               AND pm.meta_value REGEXP '^[0-9]+$'
               AND CAST(pm.meta_value AS UNSIGNED) > 0
             GROUP BY pm.post_id
             HAVING SUM(CAST(pm.meta_value AS UNSIGNED)) > 0",
            ARRAY_A
        );

        $map = static function ($rows): array {
            $out = [];
            foreach (is_array($rows) ? $rows : [] as $row) {
                $id = (int) $row['object_id'];
                $weight = (int) $row['weight'];
                if ($id > 0 && $weight > 0) {
                    $out[$id] = $weight;
                }
            }
            return $out;
        };

        return [
            'comments' => $map($commentRows),
            'moments'  => $map($momentRows),
        ];
    }

    /** Accept only `u:<digits>` or `v:<64 hex>`; never legacy actors. */
    private static function isValidActor(string $actorKey): bool {
        return (bool) (
            preg_match('/\Au:[1-9][0-9]*\z/', $actorKey)
            || preg_match('/\Av:[a-f0-9]{64}\z/', $actorKey)
        );
    }

    /** @return string|WP_Error normalized reaction key */
    private static function validateReactionKey(string $key): string|WP_Error {
        $key = trim($key);
        if ($key === '') {
            return new WP_Error('invalid_reaction', '反应类型不能为空', ['status' => 400]);
        }
        if (strlen($key) > 120) {
            return new WP_Error('invalid_reaction', '反应类型过长', ['status' => 400]);
        }
        if (str_starts_with($key, 'custom:')) {
            $emojiKey = substr($key, strlen('custom:'));
            if (!preg_match('/^[a-z0-9_-]{1,64}\z/', $emojiKey)) {
                return new WP_Error('invalid_reaction', '无效的反应类型', ['status' => 400]);
            }
        } elseif (str_starts_with($key, 'unicode:')) {
            $emoji = substr($key, strlen('unicode:'));
            if (trim($emoji) === '') {
                return new WP_Error('invalid_reaction', '无效的反应类型', ['status' => 400]);
            }
        } else {
            return new WP_Error('invalid_reaction', '无效的反应类型', ['status' => 400]);
        }
        if (preg_match('/[\x00-\x1F\x7F]/', $key) || str_contains($key, '<') || str_contains($key, '>')) {
            return new WP_Error('invalid_reaction', '反应类型包含非法字符', ['status' => 400]);
        }
        if (!preg_match('//u', $key)) {
            return new WP_Error('invalid_reaction', '反应类型编码无效', ['status' => 400]);
        }
        return $key;
    }

    /** @return array{postId:int}|WP_Error */
    private static function resolveObject(string $type, int $id): array|WP_Error {
        if ($id <= 0) {
            return new WP_Error('invalid_object', '目标不存在', ['status' => 404]);
        }

        switch ($type) {
            case 'post':
                $post = get_post($id);
                if (!$post
                    || $post->post_status !== 'publish'
                    || !in_array((string) $post->post_type, ['post', 'page'], true)) {
                    return new WP_Error('invalid_object', '目标不存在或不可互动', ['status' => 404]);
                }
                return ['postId' => (int) $post->ID];

            case 'comment':
                $comment = get_comment($id);
                if (!$comment) {
                    return new WP_Error('invalid_object', '目标不存在或不可互动', ['status' => 404]);
                }
                if ((string) $comment->comment_approved !== '1') {
                    return new WP_Error('invalid_object', '评论尚未通过审核', ['status' => 400]);
                }
                if (in_array((string) $comment->comment_type, ['pingback', 'trackback'], true)) {
                    return new WP_Error('invalid_object', '目标不存在或不可互动', ['status' => 400]);
                }
                $postId = (int) $comment->comment_post_ID;
                $post = $postId > 0 ? get_post($postId) : null;
                if (!$post || $post->post_status !== 'publish') {
                    return new WP_Error('invalid_object', '目标不存在或不可互动', ['status' => 404]);
                }
                return ['postId' => $postId];

            case 'moment':
                $post = get_post($id);
                if (!$post
                    || $post->post_status !== 'publish'
                    || !in_array((string) $post->post_type, ['moment'], true)) {
                    return new WP_Error('invalid_object', '目标不存在或不可互动', ['status' => 404]);
                }
                return ['postId' => (int) $post->ID];

            default:
                return new WP_Error('invalid_object_type', '不支持的互动对象类型', ['status' => 400]);
        }
    }
}

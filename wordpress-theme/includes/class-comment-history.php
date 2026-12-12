<?php
/**
 * Maltose — Comment edit history
 *
 * 自有 comment meta（唯一写入源）：
 *   maltose_comment_edit_history = [{ id, time, content?, initial? }, ...]
 *   maltose_history_visibility   = public | private（缺省 = 跟随站点默认）
 *
 * 约定：最后一条永远代表“当前版本”，不存 content（正文以 comment_content
 * 为准）；下一次编辑时才把上一条补上它当时的 content。原始版本与当前版本
 * 不允许删除，中间版本可按 id 删除。
 *
 * 旧 Argon 主题的 comment_edit_history / edited 仅作只读兼容：作者或博主
 * 第一次查看/编辑时惰性转换为自有结构，不修改 Argon 原数据。
 */

defined('ABSPATH') || exit;

class MaltoseCommentHistory {

    const META_HISTORY    = 'maltose_comment_edit_history';
    const META_VISIBILITY = 'maltose_history_visibility';
    const LEGACY_HISTORY  = 'comment_edit_history';
    const LEGACY_EDITED   = 'edited';

    /** @var array<int, array{old:string,new:string}> */
    private static $pending = [];

    public static function init(): void {
        add_filter('wp_update_comment_data', [self::class, 'captureOldContent'], 10, 3);
        add_action('edit_comment', [self::class, 'onEdit'], 10, 2);
    }

    // ── Write path ────────────────────────────────────────────────────────

    /**
     * Capture the pre-update content. `wp_update_comment_data` receives the
     * existing comment row + the new data, so we can compare and later append
     * only real content edits (status changes are ignored).
     */
    public static function captureOldContent($data, $comment, $commentarr) {
        if (!is_array($data)) {
            return $data;
        }
        $commentId = (int) ($data['comment_ID'] ?? 0);
        if (!$commentId) {
            return $data;
        }
        if (is_object($comment)) {
            $old = wp_unslash((string) ($comment->comment_content ?? ''));
        } else {
            $old = wp_unslash((string) ($comment['comment_content'] ?? ''));
        }
        $new = (string) ($data['comment_content'] ?? '');
        if ($old !== $new) {
            self::$pending[$commentId] = ['old' => $old, 'new' => $new];
        }
        return $data;
    }

    public static function onEdit($commentId, $data = []): void {
        $commentId = (int) $commentId;
        if (!isset(self::$pending[$commentId])) {
            return;
        }
        $pending = self::$pending[$commentId];
        unset(self::$pending[$commentId]);
        if ($pending['old'] === $pending['new']) {
            return;
        }
        self::appendVersion($commentId, $pending['old']);
    }

    private static function appendVersion(int $commentId, string $oldContent): void {
        $comment = get_comment($commentId);
        if (!$comment) {
            return;
        }

        $history = self::getStoredHistory($commentId);
        if (empty($history)) {
            $legacy = self::legacyToHistory($commentId);
            if (!empty($legacy)) {
                $history = $legacy;
            }
        }

        if (empty($history)) {
            $timestamp = strtotime(((string) $comment->comment_date_gmt) . ' UTC');
            if (!$timestamp) {
                $timestamp = strtotime((string) $comment->comment_date);
            }
            if (!$timestamp) {
                $timestamp = time();
            }
            $history = [[
                'id'      => self::newId(),
                'time'    => $timestamp,
                'content' => $oldContent,
                'initial' => true,
            ]];
        } else {
            $last = count($history) - 1;
            // The previous current version had no content; fill it with the
            // content being replaced now.
            if (!array_key_exists('content', $history[$last]) || $history[$last]['content'] === null) {
                $history[$last]['content'] = $oldContent;
            }
        }

        $history[] = [
            'id'      => self::newId(),
            'time'    => time(),
            'initial' => false,
        ];
        self::saveHistory($commentId, $history);
    }

    // ── Storage ────────────────────────────────────────────────────────────

    private static function decodeJson($raw): array {
        if (is_array($raw)) {
            return $raw;
        }
        if (!is_string($raw) || trim($raw) === '') {
            return [];
        }
        $decoded = json_decode($raw, true);
        if (!is_array($decoded)) {
            $decoded = json_decode(stripslashes($raw), true);
        }
        return is_array($decoded) ? $decoded : [];
    }

    private static function getStoredHistory(int $commentId): array {
        $decoded = self::decodeJson(get_comment_meta($commentId, self::META_HISTORY, true));
        $out = [];
        foreach ($decoded as $entry) {
            if (!is_array($entry)) {
                continue;
            }
            $time = (int) ($entry['time'] ?? 0);
            if ($time <= 0) {
                continue;
            }
            $out[] = [
                'id'      => (string) ($entry['id'] ?? ('e' . $time)),
                'time'    => $time,
                'content' => array_key_exists('content', $entry) && $entry['content'] !== null
                    ? (string) $entry['content']
                    : null,
                'initial' => !empty($entry['initial']),
            ];
        }
        usort($out, static fn($a, $b) => $a['time'] <=> $b['time']);
        return $out;
    }

    private static function legacyEntries(int $commentId): array {
        $decoded = self::decodeJson(get_comment_meta($commentId, self::LEGACY_HISTORY, true));
        $out = [];
        foreach ($decoded as $entry) {
            if (!is_array($entry)) {
                continue;
            }
            $time = (int) ($entry['time'] ?? 0);
            if ($time <= 0) {
                continue;
            }
            $out[] = [
                'time'    => $time,
                'content' => (string) ($entry['content'] ?? ''),
            ];
        }
        usort($out, static fn($a, $b) => $a['time'] <=> $b['time']);
        return $out;
    }

    /**
     * Convert Argon's [{content,time,isfirst}] into our structure. The last
     * Argon entry is the current version → drop its content.
     */
    private static function legacyToHistory(int $commentId): array {
        $legacy = self::legacyEntries($commentId);
        $count = count($legacy);
        if ($count < 2) {
            return [];
        }
        $out = [];
        foreach ($legacy as $index => $entry) {
            $isLast = $index === $count - 1;
            $out[] = [
                'id'      => 'legacy-' . substr(md5($entry['time'] . '|' . $index . '|' . $entry['content']), 0, 16),
                'time'    => (int) $entry['time'],
                'content' => $isLast ? null : $entry['content'],
                'initial' => $index === 0,
            ];
        }
        return $out;
    }

    private static function saveHistory(int $commentId, array $history): void {
        $clean = [];
        foreach ($history as $entry) {
            $row = [
                'id'      => (string) ($entry['id'] ?? self::newId()),
                'time'    => (int) ($entry['time'] ?? time()),
                'initial' => !empty($entry['initial']),
            ];
            if (array_key_exists('content', $entry) && $entry['content'] !== null) {
                $row['content'] = (string) $entry['content'];
            }
            $clean[] = $row;
        }
        // update_comment_meta() unslashes once; addslashes keeps JSON escapes
        // (quotes/backslashes in code snippets) intact after the round-trip.
        $json = wp_json_encode(array_values($clean), JSON_UNESCAPED_UNICODE);
        update_comment_meta($commentId, self::META_HISTORY, addslashes((string) $json));
    }

    private static function newId(): string {
        if (function_exists('wp_generate_uuid4')) {
            return wp_generate_uuid4();
        }
        return uniqid('edit-', true);
    }

    // ── Derived state / permissions ────────────────────────────────────────

    public static function latestEditTime(int $commentId): int {
        $history = self::getStoredHistory($commentId);
        if (count($history) >= 2) {
            $last = $history[count($history) - 1];
            return (int) $last['time'];
        }
        $legacy = self::legacyEntries($commentId);
        if (count($legacy) >= 2) {
            $last = $legacy[count($legacy) - 1];
            return (int) $last['time'];
        }
        return 0;
    }

    public static function visibility(int $commentId): string {
        $value = (string) get_comment_meta($commentId, self::META_VISIBILITY, true);
        return in_array($value, ['public', 'private'], true) ? $value : 'inherit';
    }

    public static function isPublic(int $commentId): bool {
        $visibility = self::visibility($commentId);
        if ($visibility === 'public') {
            return true;
        }
        if ($visibility === 'private') {
            return false;
        }
        return MaltoseSiteConfig::commentHistoryPublicDefault();
    }

    public static function isAuthor(int $commentId): bool {
        $comment = get_comment($commentId);
        if (!$comment) {
            return false;
        }
        $userId = (int) $comment->user_id;
        $currentId = get_current_user_id();
        if ($userId > 0 && $userId === $currentId) {
            return true;
        }
        $email = (string) $comment->comment_author_email;
        $user = wp_get_current_user();
        if ($email !== '' && $user && $user->exists() && strcasecmp($email, (string) $user->user_email) === 0) {
            return true;
        }
        return false;
    }

    public static function isModerator(): bool {
        if (current_user_can('moderate_comments')) {
            return true;
        }
        $currentId = get_current_user_id();
        if (!$currentId) {
            return false;
        }
        return in_array($currentId, MaltoseSiteConfig::ownerUserIds(), true);
    }

    public static function canView(int $commentId): bool {
        return self::isPublic($commentId)
            || self::isAuthor($commentId)
            || self::isModerator();
    }

    public static function canDelete(int $commentId): bool {
        return self::isAuthor($commentId) || self::isModerator();
    }

    public static function canSetVisibility(int $commentId): bool {
        return self::isAuthor($commentId);
    }

    /**
     * History payload for display. Legacy Argon data is converted lazily and
     * only persisted for the author/moderator (public readers must not write).
     */
    public static function payload(int $commentId, bool $persist): array {
        $history = self::getStoredHistory($commentId);
        if (empty($history)) {
            $legacy = self::legacyToHistory($commentId);
            if (!empty($legacy)) {
                if ($persist) {
                    self::saveHistory($commentId, $legacy);
                }
                $history = $legacy;
            }
        }
        return [
            'entries'    => $history,
            'visibility' => self::visibility($commentId),
            'public'     => self::isPublic($commentId),
        ];
    }

    // ── GraphQL ────────────────────────────────────────────────────────────

    public static function register(): void {
        if (!function_exists('register_graphql_object_type')) {
            return;
        }

        register_graphql_object_type('MaltoseCommentEdit', [
            'description' => __('评论历史版本。', 'maltose'),
            'fields'      => [
                'id'      => ['type' => 'String', 'description' => __('记录 ID。', 'maltose')],
                'time'    => ['type' => 'Int', 'description' => __('Unix 时间戳。', 'maltose')],
                'content' => ['type' => 'String', 'description' => __('版本内容（当前版本为 null）。', 'maltose')],
                'initial' => ['type' => 'Boolean', 'description' => __('是否原始版本。', 'maltose')],
            ],
        ]);

        register_graphql_object_type('MaltoseCommentHistory', [
            'description' => __('评论编辑历史与可见性。', 'maltose'),
            'fields'      => [
                'entries'    => ['type' => ['list_of' => 'MaltoseCommentEdit'], 'description' => __('版本列表（旧到新）。', 'maltose')],
                'visibility' => ['type' => 'String', 'description' => __('public / private / inherit。', 'maltose')],
                'public'     => ['type' => 'Boolean', 'description' => __('当前实际是否公开。', 'maltose')],
            ],
        ]);

        register_graphql_field('Comment', 'editedAt', [
            'type'        => 'String',
            'description' => __('最近一次编辑时间（ISO 8601，未编辑为 null）。', 'maltose'),
            'resolve'     => static function ($comment) {
                $id = (int) ($comment->databaseId ?? 0);
                $time = $id ? self::latestEditTime($id) : 0;
                return $time ? gmdate('c', $time) : null;
            },
        ]);

        register_graphql_field('Comment', 'historyVisibility', [
            'type'        => 'String',
            'description' => __('public / private / inherit。', 'maltose'),
            'resolve'     => static function ($comment) {
                $id = (int) ($comment->databaseId ?? 0);
                return $id ? self::visibility($id) : 'inherit';
            },
        ]);

        register_graphql_field('Comment', 'historyPublic', [
            'type'        => 'Boolean',
            'description' => __('编辑历史当前实际是否公开（含站点默认与逐条覆盖）。', 'maltose'),
            'resolve'     => static function ($comment) {
                $id = (int) ($comment->databaseId ?? 0);
                return $id ? self::isPublic($id) : false;
            },
        ]);

        register_graphql_field('RootQuery', 'commentEditHistory', [
            'type'        => 'MaltoseCommentHistory',
            'description' => __('单条评论的编辑历史（按权限返回）。', 'maltose'),
            'args'        => [
                'commentId' => ['type' => 'Int', 'description' => __('评论 databaseId。', 'maltose')],
            ],
            'resolve'     => static function ($root, $args) {
                $id = (int) ($args['commentId'] ?? 0);
                if (!$id || !get_comment($id) || !self::canView($id)) {
                    return null;
                }
                $persist = self::isAuthor($id) || self::isModerator();
                return self::payload($id, $persist);
            },
        ]);

        register_graphql_mutation('deleteCommentEditHistoryEntry', [
            'inputFields'  => [
                'commentId' => ['type' => 'Int'],
                'entryId'   => ['type' => 'String'],
            ],
            'outputFields' => [
                'success' => ['type' => 'Boolean'],
            ],
            'mutateAndGetPayload' => static function ($input) {
                $id = (int) ($input['commentId'] ?? 0);
                $entryId = (string) ($input['entryId'] ?? '');
                if (!$id || $entryId === '' || !self::canDelete($id)) {
                    return ['success' => false];
                }
                $history = self::getStoredHistory($id);
                if (empty($history)) {
                    $legacy = self::legacyToHistory($id);
                    if (!empty($legacy)) {
                        $history = $legacy;
                    }
                }
                $index = -1;
                foreach ($history as $i => $entry) {
                    if ((string) ($entry['id'] ?? '') === $entryId) {
                        $index = $i;
                        break;
                    }
                }
                if ($index < 0 || $index === 0 || $index === count($history) - 1) {
                    return ['success' => false];
                }
                array_splice($history, $index, 1);
                self::saveHistory($id, $history);
                return ['success' => true];
            },
        ]);

        register_graphql_mutation('setCommentHistoryVisibility', [
            'inputFields'  => [
                'commentId'  => ['type' => 'Int'],
                'visibility' => ['type' => 'String'],
            ],
            'outputFields' => [
                'success'    => ['type' => 'Boolean'],
                'visibility' => ['type' => 'String'],
                'public'     => ['type' => 'Boolean'],
            ],
            'mutateAndGetPayload' => static function ($input) {
                $id = (int) ($input['commentId'] ?? 0);
                $visibility = (string) ($input['visibility'] ?? '');
                if (!$id || !in_array($visibility, ['inherit', 'public', 'private'], true)) {
                    return ['success' => false, 'visibility' => 'inherit', 'public' => false];
                }
                if (!self::canSetVisibility($id)) {
                    return [
                        'success'    => false,
                        'visibility' => self::visibility($id),
                        'public'     => self::isPublic($id),
                    ];
                }
                if ($visibility === 'inherit') {
                    delete_comment_meta($id, self::META_VISIBILITY);
                } else {
                    update_comment_meta($id, self::META_VISIBILITY, $visibility);
                }
                return [
                    'success'    => true,
                    'visibility' => self::visibility($id),
                    'public'     => self::isPublic($id),
                ];
            },
        ]);
    }
}

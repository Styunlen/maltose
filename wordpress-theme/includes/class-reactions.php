<?php
/**
 * Maltose — reactions GraphQL + cleanup hooks (P1 interactions).
 *
 * Actor resolution:
 *   - logged-in user         → `u:<userId>`
 *   - Astro signed proxy     → trusted header `X-Maltose-Actor: v:<64 hex>`
 *   - header `u:...` rejected (only the session may claim a user actor)
 */

defined('ABSPATH') || exit;

class MaltoseReactions {

    public static function init(): void {
        add_action('graphql_register_types', [self::class, 'registerGraphQL']);
        add_action('deleted_post', [self::class, 'onPostDeleted'], 10, 1);
        add_action('deleted_comment', [self::class, 'onCommentDeleted'], 10, 1);
        add_action('deleted_user', [self::class, 'onUserDeleted'], 10, 1);
    }

    public static function onPostDeleted(int $postId): void {
        MaltoseReactionStore::deleteForObject('post', $postId);
        MaltoseReactionStore::deleteForObject('moment', $postId);
    }

    public static function onCommentDeleted(int $commentId): void {
        MaltoseReactionStore::deleteForObject('comment', $commentId);
    }

    public static function onUserDeleted(int $userId): void {
        MaltoseReactionStore::deleteForUser($userId);
    }

    public static function currentActor(): ?string {
        $userId = get_current_user_id();
        if ($userId > 0) {
            return 'u:' . $userId;
        }
        $header = $_SERVER['HTTP_X_MALTOSE_ACTOR'] ?? '';
        if (is_string($header) && preg_match('/\Av:[a-f0-9]{64}\z/', $header)) {
            return $header;
        }
        return null;
    }

    /**
     * Batch-attach custom emoji metadata to summary reaction rows.
     *
     * @param array<int,array<string,mixed>> $summaries
     * @return array<int,array<string,mixed>>
     */
    public static function attachCustomEmoji(array $summaries): array {
        $keys = [];
        foreach ($summaries as $summary) {
            foreach (($summary['reactions'] ?? []) as $row) {
                $key = is_array($row) ? (string) ($row['key'] ?? '') : '';
                if (str_starts_with($key, 'custom:')) {
                    $keys[] = $key;
                }
            }
        }
        $meta = [];
        if ($keys && class_exists('MaltoseReactionPacks')) {
            $meta = MaltoseReactionPacks::metadataForReactionKeys(array_values(array_unique($keys)));
        }
        foreach ($summaries as &$summary) {
            if (!isset($summary['reactions']) || !is_array($summary['reactions'])) {
                continue;
            }
            foreach ($summary['reactions'] as &$row) {
                $key = is_array($row) ? (string) ($row['key'] ?? '') : '';
                $row['customEmoji'] = str_starts_with($key, 'custom:') ? ($meta[$key] ?? null) : null;
            }
            unset($row);
        }
        unset($summary);
        return $summaries;
    }

    public static function registerGraphQL(): void {
        if (!function_exists('register_graphql_object_type')) {
            return;
        }

        register_graphql_object_type('MaltoseReactionCount', [
            'description' => __('单种表情反应计数。', 'maltose'),
            'fields' => [
                'key'     => ['type' => 'String'],
                'count'   => ['type' => 'Int'],
                'reacted' => ['type' => 'Boolean'],
                'customEmoji' => [
                    'type'    => 'MaltoseReactionCustomEmoji',
                    'resolve' => static function ($reaction) {
                        $meta = is_array($reaction) ? ($reaction['customEmoji'] ?? null) : null;
                        return is_array($meta) ? $meta : null;
                    },
                ],
            ],
        ]);

        register_graphql_object_type('MaltoseReactionSummary', [
            'description' => __('单个对象的互动反应汇总。', 'maltose'),
            'fields' => [
                'objectId'  => ['type' => 'Int'],
                'total'     => ['type' => 'Int'],
                'reactions' => ['type' => ['list_of' => 'MaltoseReactionCount']],
                'reacted'   => ['type' => ['list_of' => 'String']],
            ],
        ]);

        register_graphql_field('RootQuery', 'reactionSummaries', [
            'type'        => ['list_of' => 'MaltoseReactionSummary'],
            'description' => __('批量读取对象的互动反应汇总。', 'maltose'),
            'args'        => [
                'objectType' => [
                    'type' => ['non_null' => 'String'],
                ],
                'ids' => [
                    'type' => ['list_of' => 'Int'],
                ],
            ],
            'resolve' => static function ($source, array $args): array {
                $type = (string) ($args['objectType'] ?? '');
                if (!in_array($type, MaltoseReactionStore::OBJECT_TYPES, true)) {
                    return [];
                }
                $ids = array_map('intval', (array) ($args['ids'] ?? []));
                return self::attachCustomEmoji(MaltoseReactionStore::summarize($type, $ids, self::currentActor()));
            },
        ]);

        register_graphql_mutation('toggleReaction', [
            'description' => __('切换当前 actor 对某对象的某表情反应。', 'maltose'),
            'inputFields' => [
                'objectType' => ['type' => ['non_null' => 'String']],
                'objectId'   => ['type' => ['non_null' => 'Int']],
                'reactionKey' => ['type' => ['non_null' => 'String']],
            ],
            'outputFields' => [
                'summary' => ['type' => 'MaltoseReactionSummary'],
                'postId'  => ['type' => 'Int'],
                'error'   => ['type' => 'String'],
            ],
            'mutateAndGetPayload' => static function (array $input): array {
                $actor = self::currentActor();
                if ($actor === null) {
                    return ['summary' => null, 'postId' => null, 'error' => '无法识别访客身份'];
                }
                try {
                    $result = MaltoseReactionStore::toggle(
                        (string) ($input['objectType'] ?? ''),
                        (int) ($input['objectId'] ?? 0),
                        (string) ($input['reactionKey'] ?? ''),
                        $actor
                    );
                } catch (\Throwable $e) {
                    return ['summary' => null, 'postId' => null, 'error' => $e->getMessage()];
                }
                if (is_wp_error($result)) {
                    return ['summary' => null, 'postId' => null, 'error' => $result->get_error_message()];
                }
                if (!empty($result['added'])) {
                    try {
                        MaltoseReactionNotifications::notifyAdded(
                            (string) ($input['objectType'] ?? ''),
                            (int) ($input['objectId'] ?? 0),
                            $actor,
                            (string) ($input['reactionKey'] ?? '')
                        );
                    } catch (\Throwable $e) {
                        // Notification hiccups must never fail the reaction itself.
                        error_log('[maltose] reaction notification failed: ' . $e->getMessage());
                    }
                }
                $enriched = self::attachCustomEmoji([$result['summary']]);
                return [
                    'summary' => $enriched[0] ?? $result['summary'],
                    'postId'  => $result['postId'],
                    'error'   => null,
                ];
            },
        ]);

        register_graphql_mutation('mergeVisitorReactions', [
            'description' => __('登录后把访客 actor 的反应合并到当前用户。', 'maltose'),
            'inputFields' => [
                'visitorActor' => ['type' => ['non_null' => 'String']],
            ],
            'outputFields' => [
                'merged' => ['type' => 'Int'],
                'error'  => ['type' => 'String'],
            ],
            'mutateAndGetPayload' => static function (array $input): array {
                $userId = get_current_user_id();
                if ($userId <= 0) {
                    return ['merged' => 0, 'error' => '请先登录'];
                }
                try {
                    $merged = MaltoseReactionStore::merge(
                        (string) ($input['visitorActor'] ?? ''),
                        $userId
                    );
                } catch (\Throwable $e) {
                    return ['merged' => 0, 'error' => $e->getMessage()];
                }
                return ['merged' => $merged, 'error' => null];
            },
        ]);
    }
}

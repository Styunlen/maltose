<?php
/**
 * Maltose — 文章群聊成员数据（commentGroupMeta）
 *
 * Post/Page 增加 `commentGroupMeta` 字段，把每篇文章的评论区包装为「群聊」：
 *
 *   memberCount          → distinct 已批准评论者（按 email 去重，注册用户优先）
 *   messageCount         → 该 post 已批准评论总数
 *   members              → top 50 成员摘要（按最近发言倒序），绝不下发 email
 *   viewerHasCommented   → 当前登录用户是否在本篇发过言（user_id / email 命中）
 *
 * 隐私边界：成员列表只下发 databaseId（注册用户 user_id，游客 0）/ name /
 * avatarUrl / messageCount / lastActiveAt，绝不暴露 comment_author_email。
 * 匿名请求 viewerHasCommented 返回 false，由前端用 authorEmail/userId 补查。
 *
 * 数据规模：评论量小（≤数百），用一次 get_comments 全量解码即可；量大时再
 * 经迁移框架加专用聚合/缓存 meta（见 MIGRATIONS.md 约定）。
 */

defined('ABSPATH') || exit;

class MaltoseCommentGroup {

    const MEMBER_LIMIT = 50;

    /** @var array<int,array{direct:array<int,int>,subtree:array<int,int>}> */
    private static $replyStatsCache = [];

    public static function register(): void {
        register_graphql_object_type('MaltoseCommentGroupMember', [
            'description' => __('群聊成员摘要（按 email 去重，绝不含 email）。', 'maltose'),
            'fields'      => [
                'databaseId' => [
                    'type'        => 'Int',
                    'description' => __('注册用户 user_id；游客为 0。', 'maltose'),
                ],
                'name' => [
                    'type'        => 'String',
                    'description' => __('成员昵称。', 'maltose'),
                ],
                'avatarUrl' => [
                    'type'        => 'String',
                    'description' => __('头像 URL（可能为 null）。', 'maltose'),
                ],
                'messageCount' => [
                    'type'        => 'Int',
                    'description' => __('该成员在本篇的发言数。', 'maltose'),
                ],
                'lastActiveAt' => [
                    'type'        => 'String',
                    'description' => __('最近发言时间（ISO8601，站点时区）。', 'maltose'),
                ],
            ],
        ]);

        register_graphql_object_type('MaltoseCommentGroupMeta', [
            'description' => __('文章群聊元数据（成员数 / 消息数 / 成员列表 / 当前用户是否已发言）。', 'maltose'),
            'fields'      => [
                'memberCount' => [
                    'type'        => 'Int',
                    'description' => __('distinct 已批准评论者数量。', 'maltose'),
                ],
                'messageCount' => [
                    'type'        => 'Int',
                    'description' => __('已批准评论总数。', 'maltose'),
                ],
                'members' => [
                    'type'        => ['list_of' => 'MaltoseCommentGroupMember'],
                    'description' => __('成员摘要（top 50，按最近发言倒序）。', 'maltose'),
                ],
                'viewerHasCommented' => [
                    'type'        => 'Boolean',
                    'description' => __('当前登录用户是否在本篇发过言（匿名恒为 false）。', 'maltose'),
                ],
            ],
        ]);

        foreach (['Post', 'Page', 'Moment'] as $type) {
            register_graphql_field($type, 'commentGroupMeta', [
                'type'        => 'MaltoseCommentGroupMeta',
                'description' => __('文章群聊成员与消息统计。', 'maltose'),
                'resolve'     => static function ($post) {
                    $postId = self::postIdFrom($post);
                    if (!$postId) {
                        return null;
                    }
                    return self::build((int) $postId);
                },
            ]);
        }

        self::registerReplyCounts();
    }

    /**
     * Post/Page.commentReplyCounts：每条评论的直接子回复数与全部后代数。
     * 不依赖评论分页窗口；按 post 一次性取父子边并 DP，请求内缓存。
     */
    private static function registerReplyCounts(): void {
        register_graphql_object_type('MaltoseCommentReplyCount', [
            'description' => __('单条评论的直接子回复数。', 'maltose'),
            'fields'      => [
                'commentId' => [
                    'type'        => 'Int',
                    'description' => __('父评论 ID。', 'maltose'),
                ],
                'count' => [
                    'type'        => 'Int',
                    'description' => __('已批准的直接子回复数。', 'maltose'),
                ],
                'subtreeCount' => [
                    'type'        => 'Int',
                    'description' => __('全部后代数（不含自身）。', 'maltose'),
                ],
            ],
        ]);

        // Per-comment live counts (B): new/off-window nodes carry their own
        // numbers, so the client no longer has to rely on an SSR snapshot.
        register_graphql_field('Comment', 'replyCount', [
            'type'        => 'Int',
            'description' => __('该评论的直接子回复数（实时）。', 'maltose'),
            'resolve'     => static function ($comment) {
                $commentId = (int) ($comment->databaseId ?? 0);
                if (!$commentId) {
                    return 0;
                }
                $wpComment = get_comment($commentId);
                if (!$wpComment) {
                    return 0;
                }
                $stats = self::replyStatsFor((int) $wpComment->comment_post_ID);
                return (int) ($stats['direct'][$commentId] ?? 0);
            },
        ]);
        register_graphql_field('Comment', 'subtreeCount', [
            'type'        => 'Int',
            'description' => __('该评论的全部后代数（实时，不含自身）。', 'maltose'),
            'resolve'     => static function ($comment) {
                $commentId = (int) ($comment->databaseId ?? 0);
                if (!$commentId) {
                    return 0;
                }
                $wpComment = get_comment($commentId);
                if (!$wpComment) {
                    return 0;
                }
                $stats = self::replyStatsFor((int) $wpComment->comment_post_ID);
                return (int) ($stats['subtree'][$commentId] ?? 0);
            },
        ]);

        foreach (['Post', 'Page', 'Moment'] as $type) {
            register_graphql_field($type, 'commentReplyCounts', [
                'type'        => ['list_of' => 'MaltoseCommentReplyCount'],
                'description' => __('各评论的直接子回复数，按父评论 ID 分组。', 'maltose'),
                'resolve'     => static function ($post) {
                    $postId = self::postIdFrom($post);
                    if (!$postId) {
                        return [];
                    }
                    $stats = self::replyStatsFor((int) $postId);
                    $items = [];
                    foreach ($stats['direct'] as $commentId => $count) {
                        $items[] = [
                            'commentId'    => (int) $commentId,
                            'count'        => (int) $count,
                            'subtreeCount' => (int) ($stats['subtree'][$commentId] ?? 0),
                        ];
                    }
                    return $items;
                },
            ]);
        }
    }

    /**
     * 一次取父子边，返回：
     *   direct  => [comment_id => 直接子回复数]
     *   subtree => [comment_id => 全部后代数]
     *
     * @return array{direct:array<int,int>,subtree:array<int,int>}
     */
    private static function replyStatsFor(int $postId): array {
        if (isset(self::$replyStatsCache[$postId])) {
            return self::$replyStatsCache[$postId];
        }
        global $wpdb;
        $rows = $wpdb->get_results($wpdb->prepare(
            "SELECT comment_id, comment_parent
             FROM {$wpdb->comments}
             WHERE comment_post_ID = %d
               AND comment_approved = '1'
               AND comment_parent > 0",
            $postId
        ), ARRAY_A);

        $children = [];
        foreach ($rows ?: [] as $row) {
            $parentId = (int) $row['comment_parent'];
            $children[$parentId][] = (int) $row['comment_id'];
        }

        $direct = [];
        foreach ($children as $parentId => $kids) {
            $direct[(int) $parentId] = count($kids);
        }

        // 自底向上数全部后代；深度上限防御异常父链。
        $subtree = [];
        $compute = static function (int $commentId, int $depth = 0) use (&$compute, &$children, &$subtree): int {
            if (isset($subtree[$commentId])) {
                return $subtree[$commentId];
            }
            $sum = 0;
            if ($depth < 50) {
                foreach ($children[$commentId] ?? [] as $childId) {
                    $sum += 1 + $compute($childId, $depth + 1);
                }
            }
            $subtree[$commentId] = $sum;
            return $sum;
        };
        foreach (array_keys($children) as $commentId) {
            $compute((int) $commentId);
        }

        $stats = ['direct' => $direct, 'subtree' => $subtree];
        self::$replyStatsCache[$postId] = $stats;
        return $stats;
    }

    private static function postIdFrom($post): ?int {
        if (is_object($post) && isset($post->databaseId)) {
            return (int) $post->databaseId;
        }
        if (is_object($post) && isset($post->ID)) {
            return (int) $post->ID;
        }
        if (is_numeric($post)) {
            return (int) $post;
        }
        return null;
    }

    /**
     * 计算群聊元数据。$comments 按 comment_date_gmt DESC 返回，因此每个分组
     * 首见即最近一次发言；lastDate 即最近发言时间。
     *
     * @return array{memberCount:int,messageCount:int,members:array,viewerHasCommented:bool}
     */
    public static function build(int $postId): array {
        $comments = get_comments([
            'post_id' => $postId,
            'status'  => 'approve',
            'orderby' => 'comment_date_gmt',
            'order'   => 'DESC',
        ]);

        $messageCount = count($comments);

        $currentUserId = get_current_user_id();
        $currentUserEmail = '';
        if ($currentUserId) {
            $user = wp_get_current_user();
            if ($user && !empty($user->user_email)) {
                $currentUserEmail = strtolower(trim((string) $user->user_email));
            }
        }
        $viewerHasCommented = false;

        $groups = [];
        foreach ($comments as $comment) {
            $email = strtolower(trim((string) $comment->comment_author_email));
            // 去重键：优先 email；无 email 的评论退化为按 user_id 分桶。
            $key = $email !== '' ? 'email:' . $email : 'user:' . (int) $comment->user_id;

            if ($currentUserId && (int) $comment->user_id === $currentUserId) {
                $viewerHasCommented = true;
            } elseif ($currentUserEmail !== '' && $email !== '' && $email === $currentUserEmail) {
                $viewerHasCommented = true;
            }

            if (!isset($groups[$key])) {
                $groups[$key] = [
                    'userId'   => (int) $comment->user_id,
                    'name'     => (string) $comment->comment_author,
                    'email'    => $email,
                    'count'    => 0,
                    'lastDate' => (string) $comment->comment_date_gmt,
                ];
            }
            $groups[$key]['count']++;
            // 注册用户身份优先于游客同邮箱：组内任一评论带 user_id 即采用。
            if ((int) $comment->user_id > 0) {
                $groups[$key]['userId'] = (int) $comment->user_id;
            }
        }

        uasort($groups, static fn(array $a, array $b): int => strcmp($b['lastDate'], $a['lastDate']));

        $members = [];
        $i = 0;
        foreach ($groups as $group) {
            if ($i >= self::MEMBER_LIMIT) {
                break;
            }
            $members[] = self::memberPayload($group);
            $i++;
        }

        return [
            'memberCount'        => count($groups),
            'messageCount'       => $messageCount,
            'members'            => $members,
            'viewerHasCommented' => $viewerHasCommented,
        ];
    }

    private static function memberPayload(array $group): array {
        $name = (string) $group['name'];
        $avatarUrl = null;
        if ($group['userId'] > 0) {
            $user = get_user_by('id', $group['userId']);
            if ($user) {
                $name = $user->display_name ?: $user->user_login ?: $name;
            }
            $avatarUrl = get_avatar_url($group['userId'], ['size' => 96]);
        } elseif ($group['email'] !== '') {
            // get_avatar_url 只返回头像 URL（gravatar 为邮箱 md5），不回传邮箱原文。
            $avatarUrl = get_avatar_url($group['email'], ['size' => 96]);
        }

        $lastActiveAt = null;
        if ($group['lastDate'] !== '') {
            $lastActiveAt = get_date_from_gmt($group['lastDate'], 'c');
            $lastActiveAt = $lastActiveAt ?: null;
        }

        return [
            'databaseId'   => (int) $group['userId'],
            'name'         => $name,
            'avatarUrl'    => $avatarUrl ?: null,
            'messageCount' => (int) $group['count'],
            'lastActiveAt' => $lastActiveAt,
        ];
    }
}

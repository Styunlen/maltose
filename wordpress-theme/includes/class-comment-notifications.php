<?php
/**
 * Maltose — comment notifications (reply + article subscriptions).
 *
 * Delivery has two independent dimensions:
 *   - in-site notifications: always created for registered recipients;
 *   - email: only when the subscriber's per-post toggle is on, then queued and
 *     coalesced by a one-minute cron (5-minute window per recipient/post/type).
 *
 * Email-only guests never get in-site rows; after they log in with the same
 * email their subscriptions are linked to the WP account.
 */

defined('ABSPATH') || exit;

class MaltoseCommentNotifications {

    const CRON_EMAIL = 'maltose_notification_email_cron';
    const CRON_CLEANUP = 'maltose_notification_cleanup_cron';
    const EMAIL_RETRY_LIMIT = 3;

    /** @var array<int,bool> */
    private static $processed = [];

    public static function init(): void {
        add_filter('cron_schedules', [self::class, 'cronSchedules']);
        add_action('init', [self::class, 'scheduleCron']);
        add_action(self::CRON_EMAIL, [self::class, 'processEmailQueue']);
        add_action(self::CRON_CLEANUP, [self::class, 'cleanup']);

        add_action('comment_post', [self::class, 'onComment'], 10, 3);
        add_action('wp_set_comment_status', [self::class, 'onStatus'], 10, 2);
        add_action('wp_login', [self::class, 'onLogin'], 10, 2);
        add_action('deleted_user', [self::class, 'onUserDeleted'], 10, 1);
        add_action('deleted_post', [self::class, 'onPostDeleted'], 10, 1);
        add_action('deleted_comment', [self::class, 'onCommentDeleted'], 10, 1);
        add_action('trashed_comment', [self::class, 'onCommentDeleted'], 10, 1);
        add_action('spammed_comment', [self::class, 'onCommentDeleted'], 10, 1);
        add_action('graphql_register_types', [self::class, 'registerGraphQL']);

        // The new system owns post-author notifications; moderation email stays.
        add_filter('comment_notification_recipients', '__return_empty_array');
    }

    /** @param array<string,int|string> $schedules */
    public static function cronSchedules(array $schedules): array {
        $schedules['maltose_minute'] = [
            'interval' => MINUTE_IN_SECONDS,
            'display'  => __('Maltose 每分钟', 'maltose'),
        ];
        return $schedules;
    }

    public static function scheduleCron(): void {
        if (!wp_next_scheduled(self::CRON_EMAIL)) {
            wp_schedule_event(time() + MINUTE_IN_SECONDS, 'maltose_minute', self::CRON_EMAIL);
        }
        if (!wp_next_scheduled(self::CRON_CLEANUP)) {
            wp_schedule_event(time() + HOUR_IN_SECONDS, 'daily', self::CRON_CLEANUP);
        }
    }

    public static function cleanup(): void {
        if (!MaltoseNotificationStore::tablesExist()) {
            return;
        }
        MaltoseNotificationStore::cleanupTrash(7);
        MaltoseNotificationStore::cleanupAnonymousEmails(30);
    }

    public static function onLogin(string $userLogin, WP_User $user): void {
        self::linkGuestSubscriptions((int) $user->ID, (string) $user->user_email);
    }

    public static function linkGuestSubscriptions(int $userId, string $email): int {
        if (!MaltoseNotificationStore::tablesExist()) {
            return 0;
        }
        return MaltoseNotificationStore::linkGuestSubscriptions($userId, $email);
    }

    public static function onUserDeleted(int $userId): void {
        MaltoseNotificationStore::deleteForUser($userId);
    }

    public static function onPostDeleted(int $postId): void {
        MaltoseNotificationStore::deleteForPost($postId);
    }

    public static function onCommentDeleted(int $commentId): void {
        MaltoseNotificationStore::deleteForComment($commentId);
    }

    public static function onComment(int $commentId, $approved, array $commentdata): void {
        if (!in_array((string) $approved, ['1', 'approve'], true)) {
            return;
        }
        if (!empty($commentdata['comment_type'])
            && in_array((string) $commentdata['comment_type'], ['pingback', 'trackback'], true)) {
            return;
        }
        self::notify($commentId);
    }

    public static function onStatus(int $commentId, $status): void {
        $status = (string) $status;
        if (in_array($status, ['1', 'approve'], true)) {
            self::notify($commentId);
            return;
        }
        if (in_array($status, ['0', 'hold', 'spam', 'trash'], true)) {
            MaltoseNotificationStore::deleteForComment($commentId);
        }
    }

    /**
     * Create in-site rows and queue email for one approved comment.
     * Safe to call twice (comment_post + wp_set_comment_status).
     */
    public static function notify(int $commentId): void {
        if (!MaltoseNotificationStore::tablesExist()) {
            return;
        }
        if (isset(self::$processed[$commentId])) {
            return;
        }
        self::$processed[$commentId] = true;

        $comment = get_comment($commentId);
        if (!$comment || (string) $comment->comment_approved !== '1') {
            return;
        }
        if (in_array((string) $comment->comment_type, ['pingback', 'trackback'], true)) {
            return;
        }
        $post = get_post((int) $comment->comment_post_ID);
        if (!$post || $post->post_status !== 'publish') {
            return;
        }

        $postId = (int) $post->ID;
        $actorUserId = (int) $comment->user_id;
        $actorEmail = MaltoseNotificationStore::normalizeEmail((string) $comment->comment_author_email);
        $actorName = (string) $comment->comment_author;
        $actorKey = $actorUserId > 0
            ? MaltoseNotificationStore::subscriberKeyForUser($actorUserId)
            : MaltoseNotificationStore::subscriberKeyForEmail($actorEmail);

        // A comment subscribes its author; the post author is auto-subscribed.
        MaltoseNotificationStore::upsertSubscription($actorUserId, $actorEmail, $postId);
        $authorId = (int) $post->post_author;
        if ($authorId > 0) {
            MaltoseNotificationStore::upsertSubscription($authorId, MaltoseNotificationStore::userEmail($authorId), $postId);
        }

        $title = MaltoseMoments::titleForPost($post);
        $excerpt = self::excerpt((string) $comment->comment_content);
        $url = (string) get_permalink($post) . '#chat-comment-' . $commentId;
        $replyKey = '';

        $events = [];

        // Direct reply: parent comment author, one notification only.
        $parentId = (int) $comment->comment_parent;
        if ($parentId > 0) {
            $parent = get_comment($parentId);
            if ($parent) {
                $parentUserId = (int) $parent->user_id;
                $parentEmail = MaltoseNotificationStore::normalizeEmail((string) $parent->comment_author_email);
                if ($parentUserId <= 0 && $parentEmail !== '') {
                    $parentUser = get_user_by('email', $parentEmail);
                    if ($parentUser) {
                        $parentUserId = (int) $parentUser->ID;
                        $parentEmail = MaltoseNotificationStore::userEmail($parentUserId) ?: $parentEmail;
                    }
                }
                $parentKey = $parentUserId > 0
                    ? MaltoseNotificationStore::subscriberKeyForUser($parentUserId)
                    : MaltoseNotificationStore::subscriberKeyForEmail($parentEmail);

                if ($parentKey !== '' && $parentKey !== $actorKey) {
                    $sub = MaltoseNotificationStore::upsertSubscription($parentUserId, $parentEmail, $postId);
                    $eligible = $sub && (int) $sub['email_reply'] === 1;
                    if ($parentUserId > 0 || $eligible) {
                        $row = [
                            'user_id' => $parentUserId,
                            'subscriber_key' => $parentKey,
                            'type' => 'reply',
                            'post_id' => $postId,
                            'comment_id' => $commentId,
                            'parent_comment_id' => $parentId,
                            'actor_user_id' => $actorUserId,
                            'actor_name' => $actorName,
                            'title' => $title,
                            'excerpt' => $excerpt,
                            'url' => $url,
                            'email_eligible' => $eligible ? 1 : 0,
                        ];
                        $id = MaltoseNotificationStore::createNotification($row);
                        if ($id && $parentUserId > 0) {
                            $events[] = self::eventFor((int) $parentUserId, $id, $row);
                        }
                    }
                    $replyKey = $parentKey;
                }
            }
        }

        // Article new-comment subscribers (reply recipient excluded).
        foreach (MaltoseNotificationStore::subscriptionsForPost($postId) as $sub) {
            $subKey = (string) ($sub['subscriber_key'] ?? '');
            if ($subKey === '' || $subKey === $actorKey || $subKey === $replyKey) {
                continue;
            }
            $subUserId = (int) ($sub['user_id'] ?? 0);
            $eligible = (int) ($sub['email_post'] ?? 0) === 1;
            if ($subUserId <= 0 && !$eligible) {
                continue;
            }
            $row = [
                'user_id' => $subUserId,
                'subscriber_key' => $subKey,
                'type' => 'post',
                'post_id' => $postId,
                'comment_id' => $commentId,
                'parent_comment_id' => $parentId,
                'actor_user_id' => $actorUserId,
                'actor_name' => $actorName,
                'title' => $title,
                'excerpt' => $excerpt,
                'url' => $url,
                'email_eligible' => $eligible ? 1 : 0,
            ];
            $id = MaltoseNotificationStore::createNotification($row);
            if ($id && $subUserId > 0) {
                $events[] = self::eventFor($subUserId, $id, $row);
            }
        }

        self::publishEvents($events);
    }

    /** @param array<string,mixed> $row */
    private static function eventFor(int $userId, int $notificationId, array $row): array {
        return [
            'userId' => $userId,
            'data' => [
                'id' => $notificationId,
                'type' => (string) $row['type'],
                'title' => (string) $row['title'],
                'excerpt' => (string) $row['excerpt'],
                'url' => (string) $row['url'],
                'actorName' => (string) $row['actor_name'],
                'createdAt' => MaltoseNotificationStore::now(),
            ],
        ];
    }

    /** @param array<int,array{userId:int,data:array<string,mixed>}> $recipients */
    private static function publishEvents(array $recipients): void {
        if (!$recipients) {
            return;
        }
        MaltoseInternalEvents::post([
            'type' => 'notification',
            'recipients' => $recipients,
        ]);
    }

    private static function excerpt(string $content): string {
        $text = wp_strip_all_tags($content);
        $text = preg_replace('/\s+/u', ' ', trim($text)) ?? '';
        if (function_exists('mb_strlen') && mb_strlen($text) > 140) {
            return mb_substr($text, 0, 140) . '…';
        }
        return $text;
    }

    // ── Email queue ────────────────────────────────────────────────────────

    public static function processEmailQueue(): void {
        if (!MaltoseNotificationStore::tablesExist()) {
            return;
        }
        foreach (MaltoseNotificationStore::emailGroups(20) as $group) {
            $subscriberKey = (string) $group['subscriber_key'];
            $postId = (int) $group['post_id'];
            $type = (string) $group['type'];
            $rows = MaltoseNotificationStore::pendingEmailRows($subscriberKey, $postId, $type);
            if (!$rows) {
                continue;
            }
            $ids = array_map(static fn(array $row): int => (int) $row['id'], $rows);
            if ($type === 'reaction') {
                if (!preg_match('/\Au:(\d+)\z/', $subscriberKey, $match)) {
                    MaltoseNotificationStore::markEmailSent($ids);
                    continue;
                }
                $recipientId = (int) $match[1];
                $recipient = get_userdata($recipientId);
                $to = $recipient
                    ? MaltoseNotificationStore::normalizeEmail((string) $recipient->user_email)
                    : '';
                if (!MaltoseNotificationPreferences::reactionEmail($recipientId) || !is_email($to)) {
                    MaltoseNotificationStore::markEmailSent($ids);
                    continue;
                }
            } else {
                $subscription = MaltoseNotificationStore::getSubscription($subscriberKey, $postId);
                if (!$subscription) {
                    MaltoseNotificationStore::markEmailSent($ids);
                    continue;
                }
                $enabled = $type === 'reply'
                    ? (int) $subscription['email_reply'] === 1
                    : (int) $subscription['email_post'] === 1;
                $to = MaltoseNotificationStore::emailForSubscription($subscription);
                if (!$enabled || !is_email($to)) {
                    MaltoseNotificationStore::markEmailSent($ids);
                    continue;
                }
            }

            $first = $rows[0];
            $title = (string) ($first['title'] ?: MaltoseMoments::titleForPost($postId));
            $count = count($rows);
            $items = [];
            // A hot post can queue hundreds of rows; show the latest five and
            // let the subject count communicate the rest without a huge mail.
            foreach (array_slice($rows, -5) as $row) {
                $items[] = [
                    'actor' => (string) $row['actor_name'],
                    'excerpt' => (string) $row['excerpt'],
                    'url' => (string) $row['url'],
                ];
            }
            $isReaction = $type === 'reaction';
            $unsubscribe = MaltoseNotificationToken::unsubscribeUrl($subscriberKey, $postId, $type, $title);
            $actionUrl = (string) ($first['url'] ?: get_permalink($postId));
            $intro = $isReaction
                ? '你在《' . $title . '》的内容收到了新的反应：'
                : ($type === 'reply'
                    ? '你在《' . $title . '》参与的评论有了新回复：'
                    : '《' . $title . '》有新的评论：');
            $html = MaltoseMailTemplate::render([
                'title' => $title,
                'intro' => $intro
                    . ($count > 5 ? '（显示最新 5 条，共 ' . $count . ' 条）' : ''),
                'items' => $items,
                'action' => ['label' => $isReaction ? '查看互动' : '查看评论', 'url' => $actionUrl],
                'unsubscribe' => $unsubscribe,
                'settings' => MaltoseNotificationToken::settingsUrl(),
                'footer' => $isReaction
                    ? '你收到这封邮件是因为你开启了互动反应邮件通知。'
                    : '你收到这封邮件是因为你参与了这篇文章的评论。',
            ]);
            $subject = self::subject($type, $title, $count);
            if (MaltoseMailTemplate::send($to, $subject, $html)) {
                MaltoseNotificationStore::markEmailSent($ids);
            } else {
                MaltoseNotificationStore::incrementEmailAttempts($ids);
                $attempts = (int) ($first['email_attempts'] ?? 0) + 1;
                if ($attempts >= self::EMAIL_RETRY_LIMIT) {
                    MaltoseNotificationStore::markEmailSent($ids);
                }
                error_log('[maltose] comment notification email failed for ' . $to);
            }
        }
    }

    private static function subject(string $type, string $title, int $count): string {
        $site = wp_specialchars_decode(get_bloginfo('name'), ENT_QUOTES);
        if ($type === 'reaction') {
            $body = $count > 1
                ? '《' . $title . '》有 ' . $count . ' 个新互动'
                : '《' . $title . '》有新的互动';
            return '[' . $site . '] ' . $body;
        }
        if ($type === 'reply') {
            $body = $count > 1
                ? '《' . $title . '》有 ' . $count . ' 条新回复'
                : '你在《' . $title . '》的评论有了新回复';
        } else {
            $body = $count > 1
                ? '《' . $title . '》有 ' . $count . ' 条新评论'
                : '《' . $title . '》有新的评论';
        }
        return '[' . $site . '] ' . $body;
    }

    // ── GraphQL ────────────────────────────────────────────────────────────

    public static function registerGraphQL(): void {
        register_graphql_object_type('MaltoseNotificationPreferences', [
            'description' => __('当前用户的互动通知偏好。', 'maltose'),
            'fields'      => [
                'reactionInSite' => ['type' => 'Boolean'],
                'reactionEmail'  => ['type' => 'Boolean'],
            ],
        ]);

        register_graphql_object_type('MaltoseNotification', [
            'description' => __('站内评论通知。', 'maltose'),
            'fields' => [
                'id' => ['type' => 'Int'],
                'type' => ['type' => 'String'],
                'postId' => ['type' => 'Int'],
                'commentId' => ['type' => 'Int'],
                'title' => ['type' => 'String'],
                'excerpt' => ['type' => 'String'],
                'url' => ['type' => 'String'],
                'actorName' => ['type' => 'String'],
                'isRead' => ['type' => 'Boolean'],
                'readAt' => ['type' => 'String'],
                'deletedAt' => ['type' => 'String'],
                'createdAt' => ['type' => 'String'],
            ],
        ]);

        register_graphql_object_type('MaltoseNotificationList', [
            'description' => __('站内通知列表。', 'maltose'),
            'fields' => [
                'nodes' => ['type' => ['list_of' => 'MaltoseNotification']],
                'hasMore' => ['type' => 'Boolean'],
                'unreadCount' => ['type' => 'Int'],
                'trashCount' => ['type' => 'Int'],
            ],
        ]);

        register_graphql_object_type('MaltoseNotificationSubscription', [
            'description' => __('评论邮件订阅。', 'maltose'),
            'fields' => [
                'postId' => ['type' => 'Int'],
                'postTitle' => ['type' => 'String'],
                'postUrl' => ['type' => 'String'],
                'emailReply' => ['type' => 'Boolean'],
                'emailPost' => ['type' => 'Boolean'],
                'updatedAt' => ['type' => 'String'],
            ],
        ]);

        register_graphql_field('User', 'maltoseNotifications', [
            'type' => 'MaltoseNotificationList',
            'description' => __('当前用户的站内通知（仅 viewer 本人）。', 'maltose'),
            'args' => [
                'status' => ['type' => 'String', 'defaultValue' => 'all'],
                'first' => ['type' => 'Int', 'defaultValue' => 20],
                'after' => ['type' => 'Int', 'defaultValue' => 0],
            ],
            'resolve' => static function ($user, array $args) {
                $userId = self::currentUserIdFor($user);
                if ($userId <= 0) {
                    return null;
                }
                $status = in_array((string) ($args['status'] ?? 'all'), ['all', 'unread', 'trash'], true)
                    ? (string) $args['status']
                    : 'all';
                $data = MaltoseNotificationStore::listNotifications(
                    $userId,
                    $status,
                    (int) ($args['after'] ?? 0),
                    (int) ($args['first'] ?? 20)
                );
                $counts = MaltoseNotificationStore::counts($userId);
                return [
                    'nodes' => array_map([self::class, 'mapNotification'], $data['nodes']),
                    'hasMore' => (bool) $data['has_more'],
                    'unreadCount' => $counts['unread'],
                    'trashCount' => $counts['trash'],
                ];
            },
        ]);

        register_graphql_field('User', 'maltoseNotificationUnreadCount', [
            'type' => 'Int',
            'description' => __('当前用户未读站内通知数。', 'maltose'),
            'resolve' => static function ($user) {
                $userId = self::currentUserIdFor($user);
                if ($userId <= 0) {
                    return 0;
                }
                return MaltoseNotificationStore::counts($userId)['unread'];
            },
        ]);

        register_graphql_field('User', 'maltoseNotificationPreferences', [
            'type'        => 'MaltoseNotificationPreferences',
            'description' => __('当前用户的互动通知偏好（仅 viewer 本人）。', 'maltose'),
            'resolve'     => static function ($user) {
                $userId = self::currentUserIdFor($user);
                if ($userId <= 0) {
                    return null;
                }
                return MaltoseNotificationPreferences::get($userId);
            },
        ]);

        register_graphql_field('User', 'maltoseNotificationSubscriptions', [
            'type' => ['list_of' => 'MaltoseNotificationSubscription'],
            'description' => __('当前用户的评论邮件订阅（按文章）。', 'maltose'),
            'resolve' => static function ($user) {
                $userId = self::currentUserIdFor($user);
                if ($userId <= 0) {
                    return [];
                }
                return self::subscriptionsForUser($userId);
            },
        ]);

        self::registerMutations();
    }

    private static function currentUserIdFor($user): int {
        $current = get_current_user_id();
        $databaseId = is_object($user) && isset($user->databaseId) ? (int) $user->databaseId : 0;
        return $current > 0 && $databaseId === $current ? $current : 0;
    }

    /** @param array<string,mixed> $row */
    private static function mapNotification(array $row): array {
        return [
            'id' => (int) $row['id'],
            'type' => (string) $row['type'],
            'postId' => (int) $row['post_id'],
            'commentId' => (int) $row['comment_id'],
            'title' => (string) $row['title'],
            'excerpt' => (string) $row['excerpt'],
            'url' => (string) $row['url'],
            'actorName' => (string) $row['actor_name'],
            'isRead' => !empty($row['read_at']),
            'readAt' => $row['read_at'] ?: null,
            'deletedAt' => $row['deleted_at'] ?: null,
            'createdAt' => (string) $row['created_at'],
        ];
    }

    private static function subscriptionsForUser(int $userId): array {
        global $wpdb;
        $table = MaltoseNotificationStore::subscriptionsTable();
        $rows = $wpdb->get_results(
            $wpdb->prepare(
                "SELECT * FROM {$table} WHERE subscriber_key = %s ORDER BY updated_at DESC LIMIT 200",
                MaltoseNotificationStore::subscriberKeyForUser($userId)
            ),
            ARRAY_A
        );
        $out = [];
        foreach (is_array($rows) ? $rows : [] as $row) {
            $postId = (int) $row['post_id'];
            $post = get_post($postId);
            if (!$post) {
                continue;
            }
            $out[] = [
                'postId' => $postId,
                'postTitle' => MaltoseMoments::titleForPost($post),
                'postUrl' => (string) get_permalink($post),
                'emailReply' => (int) $row['email_reply'] === 1,
                'emailPost' => (int) $row['email_post'] === 1,
                'updatedAt' => (string) $row['updated_at'],
            ];
        }
        return $out;
    }

    private static function registerMutations(): void {
        register_graphql_mutation('markMaltoseNotificationsRead', [
            'inputFields' => [
                'ids' => ['type' => ['list_of' => 'Int']],
                'read' => ['type' => 'Boolean', 'defaultValue' => true],
            ],
            'outputFields' => [
                'updated' => ['type' => 'Int'],
                'error' => ['type' => 'String'],
            ],
            'mutateAndGetPayload' => static function (array $input): array {
                $userId = get_current_user_id();
                if ($userId <= 0) {
                    return ['updated' => 0, 'error' => '请先登录'];
                }
                return [
                    'updated' => MaltoseNotificationStore::markRead(
                        $userId,
                        (array) ($input['ids'] ?? []),
                        (bool) ($input['read'] ?? true)
                    ),
                    'error' => null,
                ];
            },
        ]);

        register_graphql_mutation('markAllMaltoseNotificationsRead', [
            'inputFields' => [],
            'outputFields' => [
                'updated' => ['type' => 'Int'],
                'error' => ['type' => 'String'],
            ],
            'mutateAndGetPayload' => static function (): array {
                $userId = get_current_user_id();
                if ($userId <= 0) {
                    return ['updated' => 0, 'error' => '请先登录'];
                }
                return ['updated' => MaltoseNotificationStore::markAllRead($userId), 'error' => null];
            },
        ]);

        foreach ([
            'trashMaltoseNotifications' => 'trash',
            'restoreMaltoseNotifications' => 'restore',
        ] as $mutation => $method) {
            register_graphql_mutation($mutation, [
                'inputFields' => ['ids' => ['type' => ['list_of' => 'Int']]],
                'outputFields' => [
                    'updated' => ['type' => 'Int'],
                    'error' => ['type' => 'String'],
                ],
                'mutateAndGetPayload' => static function (array $input) use ($method): array {
                    $userId = get_current_user_id();
                    if ($userId <= 0) {
                        return ['updated' => 0, 'error' => '请先登录'];
                    }
                    return [
                        'updated' => MaltoseNotificationStore::$method($userId, (array) ($input['ids'] ?? [])),
                        'error' => null,
                    ];
                },
            ]);
        }

        register_graphql_mutation('emptyMaltoseNotificationTrash', [
            'inputFields' => [],
            'outputFields' => [
                'deleted' => ['type' => 'Int'],
                'error' => ['type' => 'String'],
            ],
            'mutateAndGetPayload' => static function (): array {
                $userId = get_current_user_id();
                if ($userId <= 0) {
                    return ['deleted' => 0, 'error' => '请先登录'];
                }
                return ['deleted' => MaltoseNotificationStore::emptyTrash($userId), 'error' => null];
            },
        ]);

        register_graphql_mutation('updateMaltoseNotificationSubscription', [
            'inputFields' => [
                'postId' => ['type' => ['non_null' => 'Int']],
                'emailReply' => ['type' => 'Boolean'],
                'emailPost' => ['type' => 'Boolean'],
            ],
            'outputFields' => [
                'subscription' => ['type' => 'MaltoseNotificationSubscription'],
                'error' => ['type' => 'String'],
            ],
            'mutateAndGetPayload' => static function (array $input): array {
                $userId = get_current_user_id();
                if ($userId <= 0) {
                    return ['subscription' => null, 'error' => '请先登录'];
                }
                $postId = (int) ($input['postId'] ?? 0);
                $post = get_post($postId);
                if (!$post) {
                    return ['subscription' => null, 'error' => '文章不存在'];
                }
                $sub = MaltoseNotificationStore::upsertSubscription(
                    $userId,
                    MaltoseNotificationStore::userEmail($userId),
                    $postId
                );
                if (!$sub) {
                    return ['subscription' => null, 'error' => '订阅不存在'];
                }
                $fields = [];
                if (array_key_exists('emailReply', $input)) {
                    $fields['email_reply'] = (bool) $input['emailReply'];
                }
                if (array_key_exists('emailPost', $input)) {
                    $fields['email_post'] = (bool) $input['emailPost'];
                }
                if ($fields) {
                    MaltoseNotificationStore::updateSubscription(
                        (string) $sub['subscriber_key'],
                        $postId,
                        $fields
                    );
                    $sub = MaltoseNotificationStore::getSubscription((string) $sub['subscriber_key'], $postId);
                }
                return [
                    'subscription' => $sub ? [
                        'postId' => $postId,
                        'postTitle' => MaltoseMoments::titleForPost($post),
                        'postUrl' => (string) get_permalink($post),
                        'emailReply' => (int) $sub['email_reply'] === 1,
                        'emailPost' => (int) $sub['email_post'] === 1,
                        'updatedAt' => (string) $sub['updated_at'],
                    ] : null,
                    'error' => null,
                ];
            },
        ]);

        register_graphql_mutation('updateMaltoseNotificationPreferences', [
            'inputFields' => [
                'reactionInSite' => ['type' => 'Boolean'],
                'reactionEmail' => ['type' => 'Boolean'],
            ],
            'outputFields' => [
                'preferences' => ['type' => 'MaltoseNotificationPreferences'],
                'error' => ['type' => 'String'],
            ],
            'mutateAndGetPayload' => static function (array $input): array {
                $userId = get_current_user_id();
                if ($userId <= 0) {
                    return ['preferences' => null, 'error' => '请先登录'];
                }
                $fields = [];
                if (array_key_exists('reactionInSite', $input)) {
                    $fields['reactionInSite'] = (bool) $input['reactionInSite'];
                }
                if (array_key_exists('reactionEmail', $input)) {
                    $fields['reactionEmail'] = (bool) $input['reactionEmail'];
                }
                $prefs = MaltoseNotificationPreferences::update($userId, $fields);
                return ['preferences' => $prefs, 'error' => null];
            },
        ]);
    }
}

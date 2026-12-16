<?php
/**
 * Maltose — in-site notifications for reactions (post/comment/moment).
 *
 * One row per (recipient, target object, reactor): adding another emoji or
 * re-adding after removal refreshes the same notification to unread; removing
 * a reaction leaves it untouched. In-site only (email_eligible = 0, so the
 * email cron never picks these rows up).
 */

defined('ABSPATH') || exit;

class MaltoseReactionNotifications {

    public static function notifyAdded(
        string $objectType,
        int $objectId,
        string $actorKey,
        string $reactionKey
    ): void {
        if (!MaltoseNotificationStore::tablesExist()) {
            return;
        }
        $target = self::resolveTarget($objectType, $objectId);
        if ($target === null) {
            return;
        }
        $ownerUserId = (int) $target['ownerUserId'];
        $reactor = self::resolveActor($actorKey);
        if ($ownerUserId <= 0 || $ownerUserId === (int) $reactor['userId']) {
            return;
        }
        if (str_starts_with($reactionKey, 'unicode:')) {
            $emoji = trim(substr($reactionKey, strlen('unicode:')));
        } elseif (str_starts_with($reactionKey, 'custom:')) {
            $emoji = class_exists('MaltoseReactionPacks')
                ? MaltoseReactionPacks::notificationLabel($reactionKey)
                : '';
        } else {
            return;
        }
        if ($emoji === '') {
            return;
        }

        $prefs = MaltoseNotificationPreferences::get($ownerUserId);
        $inSite = (bool) ($prefs['reactionInSite'] ?? true);
        $email = (bool) ($prefs['reactionEmail'] ?? false);
        if (!$inSite && !$email) {
            return;
        }

        $excerpt = $emoji;
        $targetExcerpt = (string) $target['excerpt'];
        if ($targetExcerpt !== '') {
            $excerpt = self::truncate($emoji . ' · ' . $targetExcerpt, 140);
        }
        $title = self::truncate((string) $target['title'], 255);
        $dedupKey = 'reaction:' . $objectType . ':' . $objectId . ':'
            . substr(hash('sha256', $actorKey), 0, 32);

        $row = [
            'user_id'           => $ownerUserId,
            'subscriber_key'    => MaltoseNotificationStore::subscriberKeyForUser($ownerUserId),
            'dedup_key'         => $dedupKey,
            'type'              => 'reaction',
            'post_id'           => (int) $target['postId'],
            'comment_id'        => (int) $target['commentId'],
            'parent_comment_id' => 0,
            'actor_user_id'     => (int) $reactor['userId'],
            'actor_name'        => (string) $reactor['name'],
            'title'             => $title,
            'excerpt'           => $excerpt,
            'url'               => (string) $target['url'],
            'email_eligible'    => $email ? 1 : 0,
            'in_site'           => $inSite ? 1 : 0,
        ];
        $id = MaltoseNotificationStore::upsertReactionNotification($row);
        if ($id <= 0 || !$inSite) {
            return;
        }
        MaltoseInternalEvents::post([
            'type'       => 'notification',
            'recipients' => [[
                'userId' => $ownerUserId,
                'data'   => [
                    'id'        => $id,
                    'type'      => 'reaction',
                    'postId'    => (int) $target['postId'],
                    'commentId' => (int) $target['commentId'],
                    'title'     => $title,
                    'excerpt'   => $excerpt,
                    'url'       => (string) $target['url'],
                    'actorName' => (string) $reactor['name'],
                    'createdAt' => MaltoseNotificationStore::now(),
                ],
            ]],
        ]);
    }

    /**
     * @return array{ownerUserId:int,postId:int,commentId:int,title:string,excerpt:string,url:string}|null
     */
    private static function resolveTarget(string $objectType, int $objectId): ?array {
        if ($objectId <= 0) {
            return null;
        }
        if ($objectType === 'post') {
            $post = get_post($objectId);
            if (!$post
                || $post->post_status !== 'publish'
                || !in_array((string) $post->post_type, ['post', 'page'], true)) {
                return null;
            }
            return [
                'ownerUserId' => (int) $post->post_author,
                'postId'      => (int) $post->ID,
                'commentId'   => 0,
                'title'       => MaltoseMoments::titleForPost($post),
                'excerpt'     => '',
                'url'         => (string) get_permalink($post),
            ];
        }
        if ($objectType === 'comment') {
            $comment = get_comment($objectId);
            if (!$comment
                || (string) $comment->comment_approved !== '1'
                || in_array((string) $comment->comment_type, ['pingback', 'trackback'], true)) {
                return null;
            }
            $postId = (int) $comment->comment_post_ID;
            $post = $postId > 0 ? get_post($postId) : null;
            if (!$post || $post->post_status !== 'publish') {
                return null;
            }
            $ownerUserId = (int) $comment->user_id;
            if ($ownerUserId <= 0) {
                // Guest commenter may still own a WP account under the same email.
                $email = MaltoseNotificationStore::normalizeEmail(
                    (string) $comment->comment_author_email
                );
                if ($email !== '') {
                    $user = get_user_by('email', $email);
                    if ($user) {
                        $ownerUserId = (int) $user->ID;
                    }
                }
            }
            return [
                'ownerUserId' => $ownerUserId,
                'postId'      => $postId,
                'commentId'   => (int) $comment->comment_ID,
                'title'       => MaltoseMoments::titleForPost($post),
                'excerpt'     => self::excerpt((string) $comment->comment_content),
                'url'         => (string) get_permalink($post) . '#chat-comment-' . (int) $comment->comment_ID,
            ];
        }
        if ($objectType === 'moment') {
            $post = get_post($objectId);
            if (!$post
                || $post->post_status !== 'publish'
                || !in_array((string) $post->post_type, ['moment'], true)) {
                return null;
            }
            $title = MaltoseMoments::titleForPost($post);
            return [
                'ownerUserId' => (int) $post->post_author,
                'postId'      => (int) $post->ID,
                'commentId'   => 0,
                'title'       => $title !== '' ? $title : '说说',
                'excerpt'     => self::excerpt((string) $post->post_content),
                'url'         => (string) get_permalink($post),
            ];
        }
        return null;
    }

    /** @return array{userId:int,name:string} */
    private static function resolveActor(string $actorKey): array {
        if (preg_match('/\Au:([1-9][0-9]*)\z/', $actorKey, $matches)) {
            $userId = (int) $matches[1];
            $user = get_userdata($userId);
            $name = $user ? (string) $user->display_name : '';
            if ($name === '' && $user) {
                $name = (string) $user->user_login;
            }
            return ['userId' => $userId, 'name' => $name !== '' ? $name : '有人'];
        }
        // Guest actor (`v:<64 hex>`) has no public identity.
        return ['userId' => 0, 'name' => '访客'];
    }

    private static function excerpt(string $content): string {
        $text = wp_strip_all_tags($content);
        $text = preg_replace('/\s+/u', ' ', trim($text)) ?? '';
        return self::truncate($text, 100);
    }

    private static function truncate(string $text, int $limit): string {
        if (function_exists('mb_strlen') && mb_strlen($text) > $limit) {
            return mb_substr($text, 0, $limit) . '…';
        }
        return $text;
    }
}

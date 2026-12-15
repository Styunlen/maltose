<?php
/**
 * Comment lifecycle events for the public post SSE channel.
 *
 * Publishes metadata only (comment id / parent / block anchor / status) — no
 * content, author name or email. Clients fetch the public comment payload
 * through the existing GraphQL queries after receiving an event.
 */

defined('ABSPATH') || exit;

class MaltoseCommentEvents {

    /** @var array<string,bool> */
    private static $sent = [];

    public static function init(): void {
        add_action('comment_post', [self::class, 'onCommentPost'], 20, 3);
        add_action('wp_set_comment_status', [self::class, 'onStatus'], 10, 2);
        add_action('edit_comment', [self::class, 'onEdit'], 10, 2);
        add_action('deleted_comment', [self::class, 'onDeleted'], 10, 2);
        add_action('trashed_comment', [self::class, 'onDeleted'], 10, 2);
        add_action('spammed_comment', [self::class, 'onDeleted'], 10, 2);
        add_action('untrashed_comment', [self::class, 'onRestored'], 10, 2);
    }

    public static function onCommentPost(int $commentId, $approved, array $commentdata = []): void {
        if (!in_array((string) $approved, ['1', 'approve'], true)) {
            return;
        }
        $type = (string) ($commentdata['comment_type'] ?? '');
        if (in_array($type, ['pingback', 'trackback'], true)) {
            return;
        }
        self::publish('comment.created', $commentId);
    }

    public static function onStatus(int $commentId, $status): void {
        $status = (string) $status;
        if (in_array($status, ['1', 'approve'], true)) {
            self::publish('comment.created', $commentId);
            return;
        }
        if (in_array($status, ['0', 'hold', 'spam', 'trash'], true)) {
            self::publish('comment.deleted', $commentId);
        }
    }

    public static function onEdit(int $commentId, $data = null): void {
        self::publish('comment.updated', $commentId);
    }

    public static function onDeleted(int $commentId, $comment = null): void {
        self::publish('comment.deleted', $commentId, $comment);
    }

    public static function onRestored(int $commentId, $comment = null): void {
        self::publish('comment.updated', $commentId, $comment);
    }

    private static function publish(string $event, int $commentId, $comment = null): void {
        if ($commentId <= 0) {
            return;
        }
        $key = $event . ':' . $commentId;
        if (isset(self::$sent[$key])) {
            return;
        }
        self::$sent[$key] = true;

        if (!is_object($comment) || !isset($comment->comment_post_ID)) {
            $comment = get_comment($commentId);
        }
        if (!$comment) {
            return;
        }
        $post = get_post((int) $comment->comment_post_ID);
        if (!$post || $post->post_status !== 'publish') {
            return;
        }
        if (in_array((string) $comment->comment_type, ['pingback', 'trackback'], true)) {
            return;
        }

        $blockClientId = null;
        $rawRef = get_comment_meta($commentId, 'maltose_block_ref', true);
        if (is_string($rawRef) && $rawRef !== '') {
            $decoded = json_decode($rawRef, true);
            if (is_array($decoded) && !empty($decoded['clientId'])) {
                $blockClientId = (string) $decoded['clientId'];
            }
        }

        $payload = [
            'type'    => 'post-event',
            'postId'  => (int) $post->ID,
            'event'   => $event,
            'eventId' => 'comment:' . $commentId . ':' . $event . ':' . wp_generate_uuid4(),
            'data'    => [
                'commentId'     => $commentId,
                'parentId'      => (int) $comment->comment_parent,
                'blockClientId' => $blockClientId,
                'approved'      => (string) $comment->comment_approved === '1',
            ],
        ];
        MaltoseInternalEvents::post($payload);
    }
}

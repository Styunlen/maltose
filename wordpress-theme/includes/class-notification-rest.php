<?php
/**
 * Maltose — signed REST endpoint used by Astro to apply email unsubscribes.
 *
 * Public access is not enough: the request must carry the same
 * X-Maltose-Timestamp / X-Maltose-Signature pair as the document slots, and
 * the token itself is HMAC-signed. Astro verifies the token before calling.
 */

defined('ABSPATH') || exit;

class MaltoseNotificationRest {

    public static function init(): void {
        add_action('rest_api_init', [self::class, 'register']);
    }

    public static function register(): void {
        register_rest_route('maltose/v1', '/notifications/unsubscribe', [
            'methods'             => WP_REST_Server::CREATABLE,
            'permission_callback' => [self::class, 'canWrite'],
            'callback'            => [self::class, 'unsubscribe'],
        ]);
    }

    public static function canWrite(): bool {
        $timestamp = (string) ($_SERVER['HTTP_X_MALTOSE_TIMESTAMP'] ?? '');
        $signature = (string) ($_SERVER['HTTP_X_MALTOSE_SIGNATURE'] ?? '');
        if ($timestamp === '' || $signature === '') {
            return false;
        }
        $secret = (string) get_option('maltose_secret_key', '');
        if ($secret === '') {
            return false;
        }
        if (abs(time() - (int) $timestamp) > 60) {
            return false;
        }
        return hash_equals(hash('sha256', $secret . $timestamp), $signature);
    }

    public static function unsubscribe(WP_REST_Request $request): WP_REST_Response {
        $token = (string) $request->get_param('token');
        $payload = MaltoseNotificationToken::verify($token);
        if (!$payload) {
            return new WP_REST_Response(['error' => '链接无效或已过期'], 400);
        }
        $subscriberKey = (string) ($payload['sub'] ?? '');
        $postId = (int) ($payload['post'] ?? 0);
        $type = (string) ($payload['type'] ?? '');
        if ($subscriberKey === '' || $postId <= 0 || !in_array($type, ['reply', 'post', 'reaction'], true)) {
            return new WP_REST_Response(['error' => '订阅参数不完整'], 400);
        }
        if ($type === 'reaction') {
            if (!preg_match('/\Au:(\d+)\z/', $subscriberKey, $match)
                || !MaltoseNotificationPreferences::setReactionEmail((int) $match[1], false)) {
                return new WP_REST_Response(['error' => '退订失败，请稍后重试'], 500);
            }
            return rest_ensure_response([
                'ok' => true,
                'type' => $type,
                'postId' => $postId,
                'title' => (string) ($payload['title'] ?? ''),
            ]);
        }
        $ok = MaltoseNotificationStore::unsubscribe($subscriberKey, $postId, $type);
        if (!$ok) {
            return new WP_REST_Response(['error' => '退订失败，请稍后重试'], 500);
        }
        return rest_ensure_response([
            'ok' => true,
            'type' => $type,
            'postId' => $postId,
            'title' => (string) ($payload['title'] ?? ''),
        ]);
    }
}

<?php
/**
 * Maltose — signed tokens for email unsubscribe links.
 *
 * The token is self-contained (no DB lookup needed to render the confirmation
 * page): subscriber key, post id, type, title and expiry, signed with the
 * theme secret. Astro verifies the same HMAC before calling the WP endpoint.
 */

defined('ABSPATH') || exit;

class MaltoseNotificationToken {

    const VERSION = 1;
    const TTL = YEAR_IN_SECONDS;

    private static function secret(): string {
        return (string) get_option('maltose_secret_key', '');
    }

    private static function base64UrlEncode(string $value): string {
        return rtrim(strtr(base64_encode($value), '+/', '-_'), '=');
    }

    private static function base64UrlDecode(string $value): string {
        $value = strtr($value, '-_', '+/');
        $pad = strlen($value) % 4;
        if ($pad > 0) {
            $value .= str_repeat('=', 4 - $pad);
        }
        $decoded = base64_decode($value, true);
        return false === $decoded ? '' : $decoded;
    }

    /** @param array<string,mixed> $payload */
    public static function sign(array $payload): string {
        $secret = self::secret();
        if ($secret === '') {
            return '';
        }
        $payload['v'] = self::VERSION;
        $payload['exp'] = time() + self::TTL;
        $body = self::base64UrlEncode((string) wp_json_encode($payload));
        $sig = hash_hmac('sha256', $body, $secret);
        return $body . '.' . $sig;
    }

    /** @return array<string,mixed>|null */
    public static function verify(string $token): ?array {
        $secret = self::secret();
        if ($secret === '' || $token === '') {
            return null;
        }
        $parts = explode('.', $token);
        if (count($parts) !== 2) {
            return null;
        }
        [$body, $sig] = $parts;
        if (!hash_equals(hash_hmac('sha256', $body, $secret), $sig)) {
            return null;
        }
        $json = self::base64UrlDecode($body);
        if ($json === '') {
            return null;
        }
        $payload = json_decode($json, true);
        if (!is_array($payload) || (int) ($payload['v'] ?? 0) !== self::VERSION) {
            return null;
        }
        if ((int) ($payload['exp'] ?? 0) < time()) {
            return null;
        }
        return $payload;
    }

    public static function unsubscribeUrl(string $subscriberKey, int $postId, string $type, string $title): string {
        $token = self::sign([
            'sub' => $subscriberKey,
            'post' => $postId,
            'type' => $type,
            'title' => $title,
        ]);
        if ($token === '') {
            return '';
        }
        return home_url('/unsubscribe?token=' . rawurlencode($token));
    }

    public static function settingsUrl(): string {
        return home_url('/me/notification-settings');
    }
}

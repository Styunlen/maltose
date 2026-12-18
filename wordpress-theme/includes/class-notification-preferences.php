<?php
/**
 * Maltose — per-user notification preferences (reaction notifications).
 *
 * Stored as user meta so preferences follow the account across devices and
 * can be exported/imported with the user login identity. Defaults: in-site
 * reaction notifications on, reaction email off.
 */

defined('ABSPATH') || exit;

class MaltoseNotificationPreferences {

    const META_REACTION_IN_SITE = 'maltose_notify_reaction_in_site';
    const META_REACTION_EMAIL   = 'maltose_notify_reaction_email';

    public static function reactionInSite(int $userId): bool {
        return self::readBool($userId, self::META_REACTION_IN_SITE, true);
    }

    public static function reactionEmail(int $userId): bool {
        return self::readBool($userId, self::META_REACTION_EMAIL, false);
    }

    /** @return array{reactionInSite:bool,reactionEmail:bool} */
    public static function get(int $userId): array {
        return [
            'reactionInSite' => self::reactionInSite($userId),
            'reactionEmail'  => self::reactionEmail($userId),
        ];
    }

    /**
     * @param array<string,mixed> $fields keys: reactionInSite / reactionEmail
     * @return array{reactionInSite:bool,reactionEmail:bool}
     */
    public static function update(int $userId, array $fields): array {
        if ($userId <= 0) {
            return ['reactionInSite' => true, 'reactionEmail' => false];
        }
        if (array_key_exists('reactionInSite', $fields)) {
            $value = self::coerceBool($fields['reactionInSite'], true);
            update_user_meta($userId, self::META_REACTION_IN_SITE, $value ? '1' : '0');
        }
        if (array_key_exists('reactionEmail', $fields)) {
            $value = self::coerceBool($fields['reactionEmail'], false);
            update_user_meta($userId, self::META_REACTION_EMAIL, $value ? '1' : '0');
        }
        return self::get($userId);
    }

    public static function setReactionInSite(int $userId, bool $enabled): bool {
        if ($userId <= 0) {
            return false;
        }
        update_user_meta($userId, self::META_REACTION_IN_SITE, $enabled ? '1' : '0');
        return true;
    }

    public static function setReactionEmail(int $userId, bool $enabled): bool {
        if ($userId <= 0) {
            return false;
        }
        update_user_meta($userId, self::META_REACTION_EMAIL, $enabled ? '1' : '0');
        return true;
    }

    private static function readBool(int $userId, string $key, bool $default): bool {
        if ($userId <= 0) {
            return $default;
        }
        $raw = get_user_meta($userId, $key, true);
        if ($raw === '' || $raw === null || $raw === false) {
            return $default;
        }
        if (is_bool($raw)) {
            return $raw;
        }
        return in_array(strtolower((string) $raw), ['1', 'true', 'yes', 'on'], true);
    }

    private static function coerceBool(mixed $value, bool $default): bool {
        if (is_bool($value)) {
            return $value;
        }
        if ($value === null || $value === '') {
            return $default;
        }
        if (is_string($value)) {
            return in_array(strtolower($value), ['1', 'true', 'yes', 'on'], true);
        }
        return (bool) $value;
    }
}

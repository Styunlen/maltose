<?php
/**
 * Opaque cache-version token for public asset/slot payloads (ADR-0067).
 *
 * Public responses must not expose raw WordPress/theme/plugin versions. They
 * only need a stable value that changes when any of those change, so this
 * class folds the raw versions into an HMAC token and keeps the raw inventory
 * for the admin-only manifest.
 */

defined('ABSPATH') || exit;

class MaltoseVersionToken {

    const SALT_OPTION = 'maltose_cache_salt';

    /** @var string|null Per-request memo. */
    private static $cache = null;

    public static function cacheVersion(): string {
        if (null !== self::$cache) {
            return self::$cache;
        }
        $payload = implode('|', [
            (string) get_bloginfo('version'),
            self::themeVersion(),
            self::pluginsHash(),
            (string) get_option('maltose_document_policy_version', 1),
        ]);
        self::$cache = substr(hash_hmac('sha256', $payload, self::salt()), 0, 32);
        return self::$cache;
    }

    /**
     * Admin-only inventory: raw versions, active plugins and the token source.
     */
    public static function rawVersions(): array {
        return [
            'wp' => (string) get_bloginfo('version'),
            'theme' => [
                'name' => (string) wp_get_theme()->get('Name'),
                'version' => (string) wp_get_theme()->get('Version'),
            ],
            'plugins' => self::plugins(),
            'pluginsHash' => self::pluginsHash(),
            'cacheVersion' => self::cacheVersion(),
            'policyVersion' => (int) get_option('maltose_document_policy_version', 1),
            'saltSource' => 'option:' . self::SALT_OPTION,
        ];
    }

    public static function pluginsHash(): string {
        return md5((string) wp_json_encode(self::plugins()));
    }

    /**
     * Active plugins (site + network), sorted by file for a deterministic hash.
     */
    public static function plugins(): array {
        if (!function_exists('get_plugin_data')) {
            require_once ABSPATH . 'wp-admin/includes/plugin.php';
        }
        $active = (array) get_option('active_plugins', []);
        if (is_multisite()) {
            $network = (array) get_site_option('active_sitewide_plugins', []);
            $active = array_merge($active, array_keys($network));
        }
        $out = [];
        foreach (array_unique($active) as $file) {
            $file = (string) $file;
            $path = WP_PLUGIN_DIR . '/' . $file;
            if ('' === $file || !file_exists($path)) {
                continue;
            }
            $data = get_plugin_data($path, false, false);
            $out[] = [
                'file' => $file,
                'name' => (string) ($data['Name'] ?? $file),
                'version' => (string) ($data['Version'] ?? ''),
            ];
        }
        usort($out, static fn(array $a, array $b): int => strcmp($a['file'], $b['file']));
        return $out;
    }

    private static function themeVersion(): string {
        $theme = wp_get_theme();
        return (string) $theme->get('Name') . '@' . (string) $theme->get('Version');
    }

    /**
     * Per-site random salt. Rotating it invalidates every public cache key.
     */
    private static function salt(): string {
        $salt = get_option(self::SALT_OPTION, '');
        if (!is_string($salt) || strlen($salt) < 32) {
            $salt = wp_generate_password(64, false, false);
            update_option(self::SALT_OPTION, $salt, false);
        }
        return $salt;
    }
}

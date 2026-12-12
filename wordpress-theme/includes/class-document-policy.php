<?php
/**
 * Site policy for document slots, head ownership and content-filter
 * compatibility (ADR-0067).
 */

defined('ABSPATH') || exit;

class MaltoseDocumentPolicy {

    const OPTION = 'maltose_document_policy';
    const VERSION_OPTION = 'maltose_document_policy_version';

    public static function defaults(): array {
        return [
            'head' => [
                'default' => 'plugin',
                // Test/preview safety: Astro's robots decision must not be
                // overridden by a core/SEO default.
                'overrides' => ['meta:robots' => 'astro'],
            ],
            'contentFilters' => [
                'documentLevel' => [],
            ],
            'cache' => [
                'ttl' => 300,
            ],
            'repoUrl' => '',
        ];
    }

    public static function get(): array {
        $saved = get_option(self::OPTION, []);
        if (!is_array($saved)) {
            $saved = [];
        }
        return self::merge(self::defaults(), $saved);
    }

    /** @param array $input Raw policy payload from the admin app. */
    public static function save(array $input): array {
        $policy = self::sanitize($input);
        update_option(self::OPTION, $policy, false);
        self::bumpVersion();
        return self::get();
    }

    public static function bumpVersion(): int {
        $version = time();
        update_option(self::VERSION_OPTION, $version, false);
        return $version;
    }

    public static function policyVersion(): int {
        return (int) get_option(self::VERSION_OPTION, 1);
    }

    public static function purgeCaches(): void {
        global $wpdb;
        $wpdb->query(
            "DELETE FROM {$wpdb->options} WHERE option_name LIKE '_transient_maltose_document_slots_%'"
            . " OR option_name LIKE '_transient_timeout_maltose_document_slots_%'"
        );
        self::bumpVersion();
    }

    public static function manifestPayload(): array {
        return [
            'versions' => MaltoseVersionToken::rawVersions(),
            'policy' => self::get(),
            'contentFilters' => MaltoseContentFilters::manifest(),
            'cache' => [
                'ttl' => (int) (self::get()['cache']['ttl'] ?? 300),
                'policyVersion' => self::policyVersion(),
            ],
        ];
    }

    private static function sanitize(array $input): array {
        $defaults = self::defaults();
        $head = (array) ($input['head'] ?? []);
        $default = (string) ($head['default'] ?? $defaults['head']['default']);
        if (!in_array($default, ['plugin', 'astro'], true)) {
            $default = 'plugin';
        }
        $overrides = [];
        foreach ((array) ($head['overrides'] ?? []) as $key => $value) {
            $key = (string) $key;
            $value = (string) $value;
            if (!preg_match('/^(title|canonical|robots|meta:[a-z0-9:_-]+|og:[a-z0-9:_-]+|twitter:[a-z0-9:_-]+|script:.+|style:.+)$/i', $key)) {
                continue;
            }
            if (!in_array($value, ['plugin', 'astro'], true)) {
                continue;
            }
            $overrides[$key] = $value;
        }

        $documentLevel = [];
        foreach ((array) ($input['contentFilters']['documentLevel'] ?? []) as $id => $entry) {
            $id = (string) $id;
            if ('' === $id || !preg_match('/^(function|class|closure):/', $id)) {
                continue;
            }
            $entry = (array) $entry;
            $status = (string) ($entry['status'] ?? 'unsupported');
            if (!in_array($status, ['supported', 'planned', 'unsupported', 'ignored'], true)) {
                $status = 'unsupported';
            }
            $component = isset($entry['component']) ? sanitize_text_field((string) $entry['component']) : '';
            $issue = isset($entry['issue']) ? esc_url_raw((string) $entry['issue']) : '';
            if ('supported' === $status && '' === $component) {
                $status = 'unsupported';
            }
            $documentLevel[$id] = [
                'status' => $status,
                'component' => $component,
                'issue' => $issue,
            ];
        }

        $ttl = (int) ($input['cache']['ttl'] ?? $defaults['cache']['ttl']);
        $ttl = max(60, min(3600, $ttl));

        return [
            'head' => [
                'default' => $default,
                'overrides' => $overrides,
            ],
            'contentFilters' => [
                'documentLevel' => $documentLevel,
            ],
            'cache' => ['ttl' => $ttl],
            'repoUrl' => isset($input['repoUrl']) ? esc_url_raw((string) $input['repoUrl']) : '',
        ];
    }

    private static function merge(array $base, array $saved): array {
        foreach ($saved as $key => $value) {
            if (is_array($value) && isset($base[$key]) && is_array($base[$key])) {
                $base[$key] = self::merge($base[$key], $value);
            } else {
                $base[$key] = $value;
            }
        }
        return $base;
    }
}

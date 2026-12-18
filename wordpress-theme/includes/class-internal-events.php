<?php
/**
 * Shared signed HTTP transport from WordPress to Astro internal endpoints.
 *
 * Used by comment events (and available to notification code) so every
 * backend → frontend event goes through one signature implementation.
 */

defined('ABSPATH') || exit;

class MaltoseInternalEvents {

    public static function eventUrl(): string {
        $default = defined('MALTOSE_ASTRO_EVENT_URL')
            ? (string) MALTOSE_ASTRO_EVENT_URL
            : 'http://127.0.0.1:8080/api/internal/events';
        return (string) apply_filters('maltose_astro_event_url', $default);
    }

    /** @param array<string,mixed> $payload */
    public static function post(array $payload): bool {
        $secret = (string) get_option('maltose_secret_key', '');
        if ($secret === '') {
            return false;
        }
        $url = self::eventUrl();
        if ($url === '') {
            return false;
        }
        $timestamp = (string) time();
        $response = wp_remote_post($url, [
            'timeout'  => 2,
            'blocking' => false,
            'headers'  => [
                'Content-Type'          => 'application/json',
                'X-Maltose-Timestamp'   => $timestamp,
                'X-Maltose-Signature'   => hash('sha256', $secret . $timestamp),
            ],
            'body' => wp_json_encode($payload),
        ]);
        return !is_wp_error($response);
    }
}

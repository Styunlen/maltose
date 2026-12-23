<?php
/**
 * Maltose — top-level admin menu + React app shell (ADR-0044).
 *
 * Replaces the legacy "设置 → Maltose" options pages with a single top-level
 * menu entry whose page mounts the prebuilt React bundle from
 * wordpress-theme/assets/admin/. Assets are committed to the repo; the theme
 * enqueues them only on this page.
 */

defined('ABSPATH') || exit;

class MaltoseAdminApp {

    const MENU_SLUG = 'maltose';
    const ASSET_DIR = 'assets/admin';
    const HANDLE_JS  = 'maltose-admin-app';
    const HANDLE_CSS = 'maltose-admin-app-css';

    public static function init(): void {
        add_action('admin_menu', [self::class, 'addAdminMenu']);
        add_action('admin_enqueue_scripts', [self::class, 'enqueueAssets']);
    }

    public static function addAdminMenu(): void {
        add_menu_page(
            __('Maltose 主题后台', 'maltose'),
            'Maltose',
            'manage_options',
            self::MENU_SLUG,
            [self::class, 'renderAdminPage'],
            'dashicons-art',
            21
        );
    }

    public static function enqueueAssets(string $hook): void {
        // Load the bundle only on our own page.
        if ($hook !== 'toplevel_page_' . self::MENU_SLUG) {
            return;
        }

        // Theme-agnostic: get_theme_file_* resolves the active theme's
        // assets, so the bundle ships with this theme.
        $js  = get_theme_file_path(self::ASSET_DIR . '/admin.js');
        $css = get_theme_file_path(self::ASSET_DIR . '/admin.css');

        // Media scripts must be enqueued (and localized) before the admin app
        // so `wp.media` / `_wpMediaViewsL10n` are fully available when the
        // React bundle runs. The handle also declares media-editor as a
        // dependency so WordPress prints the media stack first.
        if (function_exists('wp_enqueue_media')) {
            wp_enqueue_media();
        }

        if (file_exists($js)) {
            wp_enqueue_script(
                self::HANDLE_JS,
                get_theme_file_uri(self::ASSET_DIR . '/admin.js'),
                ['media-editor'],
                (string) filemtime($js),
                true
            );
        }
        if (file_exists($css)) {
            wp_enqueue_style(
                self::HANDLE_CSS,
                get_theme_file_uri(self::ASSET_DIR . '/admin.css'),
                [],
                (string) filemtime($css)
            );
        }

        wp_localize_script(self::HANDLE_JS, 'MaltoseAdminConfig', [
            'restUrl'  => esc_url_raw(rest_url('maltose/v1')),
            'nonce'    => wp_create_nonce('wp_rest'),
            'userName' => wp_get_current_user()->display_name,
        ]);
    }

    public static function renderAdminPage(): void {
        if (!current_user_can('manage_options')) {
            wp_die(esc_html__('你没有权限访问此页面。', 'maltose'));
        }
        // The React app mounts here; the bundle and styles are enqueued above.
        echo '<div id="maltose-admin-root"></div>';
    }
}

<?php
/**
 * Maltose — REST controller for the React admin app (ADR-0044).
 *
 * All routes require `manage_options`; writes reuse the exact sanitizers used
 * by the legacy Settings-API forms (MaltoseAdminSettings / MaltoseSiteConfig),
 * so the data contract (option keys, value shapes) stays identical.
 */

defined('ABSPATH') || exit;

class MaltoseRestController {

    const NAMESPACE = 'maltose/v1';

    public static function init(): void {
        add_action('rest_api_init', [self::class, 'registerRoutes']);
    }

    public static function registerRoutes(): void {
        // Admin-only raw version/plugin/filter inventory; public payloads only
        // expose the opaque cacheVersion.
        register_rest_route(self::NAMESPACE, '/admin/manifest', [
            'methods'             => WP_REST_Server::READABLE,
            'permission_callback' => [self::class, 'canManage'],
            'callback'            => [self::class, 'adminManifest'],
        ]);
        register_rest_route(self::NAMESPACE, '/document-policy', [
            'methods'             => WP_REST_Server::READABLE,
            'permission_callback' => [self::class, 'canManage'],
            'callback'            => [self::class, 'getDocumentPolicy'],
        ]);
        register_rest_route(self::NAMESPACE, '/document-policy', [
            'methods'             => WP_REST_Server::EDITABLE,
            'permission_callback' => [self::class, 'canManage'],
            'callback'            => [self::class, 'updateDocumentPolicy'],
        ]);
        register_rest_route(self::NAMESPACE, '/document-policy/rescan', [
            'methods'             => WP_REST_Server::EDITABLE,
            'permission_callback' => [self::class, 'canManage'],
            'callback'            => [self::class, 'rescanDocumentPolicy'],
        ]);
        register_rest_route(self::NAMESPACE, '/document-policy/purge-cache', [
            'methods'             => WP_REST_Server::EDITABLE,
            'permission_callback' => [self::class, 'canManage'],
            'callback'            => [self::class, 'purgeDocumentCache'],
        ]);
        register_rest_route(self::NAMESPACE, '/settings', [
            'methods'             => WP_REST_Server::READABLE,
            'permission_callback' => [self::class, 'canManage'],
            'callback'            => [self::class, 'getSettings'],
        ]);
        register_rest_route(self::NAMESPACE, '/settings', [
            'methods'             => WP_REST_Server::EDITABLE,
            'permission_callback' => [self::class, 'canManage'],
            'callback'            => [self::class, 'updateSettings'],
        ]);
        register_rest_route(self::NAMESPACE, '/customization', [
            'methods'             => WP_REST_Server::READABLE,
            'permission_callback' => [self::class, 'canManage'],
            'callback'            => [self::class, 'getCustomization'],
        ]);
        register_rest_route(self::NAMESPACE, '/customization', [
            'methods'             => WP_REST_Server::EDITABLE,
            'permission_callback' => [self::class, 'canManage'],
            'callback'            => [self::class, 'updateCustomization'],
        ]);
        register_rest_route(self::NAMESPACE, '/customization/preview', [
            'methods'             => WP_REST_Server::CREATABLE,
            'permission_callback' => [self::class, 'canManage'],
            'callback'            => [self::class, 'saveCustomizationPreview'],
        ]);
        register_rest_route(self::NAMESPACE, '/customization/preview', [
            'methods'             => WP_REST_Server::DELETABLE,
            'permission_callback' => [self::class, 'canManage'],
            'callback'            => [self::class, 'deleteCustomizationPreview'],
        ]);
        register_rest_route(self::NAMESPACE, '/customization-preview', [
            'methods'             => WP_REST_Server::READABLE,
            'permission_callback' => '__return_true',
            'callback'            => [self::class, 'getCustomizationPreview'],
        ]);
        // Seasonal decorations: admin config/preview writes plus signed
        // reads for the Astro front end. Dev and production configs are
        // separate options; preview drafts are bound to one environment.
        register_rest_route(self::NAMESPACE, '/decorations/(?P<env>dev|production)', [
            'methods'             => WP_REST_Server::READABLE,
            'permission_callback' => [self::class, 'canManageDecoration'],
            'callback'            => [self::class, 'getDecorationConfig'],
        ]);
        register_rest_route(self::NAMESPACE, '/decorations/(?P<env>dev|production)', [
            'methods'             => WP_REST_Server::EDITABLE,
            'permission_callback' => [self::class, 'canManageDecoration'],
            'callback'            => [self::class, 'updateDecorationConfig'],
        ]);
        register_rest_route(self::NAMESPACE, '/decorations/preview', [
            'methods'             => WP_REST_Server::CREATABLE,
            'permission_callback' => [self::class, 'canManageDecoration'],
            'callback'            => [self::class, 'saveDecorationPreview'],
        ]);
        register_rest_route(self::NAMESPACE, '/decorations/preview', [
            'methods'             => WP_REST_Server::DELETABLE,
            'permission_callback' => [self::class, 'canManageDecoration'],
            'callback'            => [self::class, 'deleteDecorationPreview'],
        ]);
        register_rest_route(self::NAMESPACE, '/decorations/preview', [
            'methods'             => WP_REST_Server::READABLE,
            'permission_callback' => [self::class, 'canReadSigned'],
            'callback'            => [self::class, 'getDecorationPreview'],
        ]);
        register_rest_route(self::NAMESPACE, '/decorations/published/(?P<env>dev|production)', [
            'methods'             => WP_REST_Server::READABLE,
            'permission_callback' => [self::class, 'canReadSigned'],
            'callback'            => [self::class, 'getPublishedDecorations'],
        ]);
        register_rest_route(self::NAMESPACE, '/announcements', [
            'methods'             => WP_REST_Server::READABLE,
            'permission_callback' => [self::class, 'canManage'],
            'callback'            => [self::class, 'listAnnouncements'],
        ]);
        register_rest_route(self::NAMESPACE, '/announcements', [
            'methods'             => WP_REST_Server::CREATABLE,
            'permission_callback' => [self::class, 'canManage'],
            'callback'            => [self::class, 'createAnnouncement'],
        ]);
        register_rest_route(self::NAMESPACE, '/announcements/(?P<id>\d+)', [
            'methods'             => WP_REST_Server::EDITABLE,
            'permission_callback' => [self::class, 'canManage'],
            'callback'            => [self::class, 'updateAnnouncement'],
        ]);
        register_rest_route(self::NAMESPACE, '/announcements/(?P<id>\d+)', [
            'methods'             => WP_REST_Server::DELETABLE,
            'permission_callback' => [self::class, 'canManage'],
            'callback'            => [self::class, 'deleteAnnouncement'],
        ]);
        register_rest_route(self::NAMESPACE, '/data/overview', [
            'methods'             => WP_REST_Server::READABLE,
            'permission_callback' => [self::class, 'canManage'],
            'callback'            => [self::class, 'dataOverview'],
        ]);
        register_rest_route(self::NAMESPACE, '/data/export', [
            'methods'             => WP_REST_Server::READABLE,
            'permission_callback' => [self::class, 'canManage'],
            'callback'            => [self::class, 'dataExport'],
        ]);
        register_rest_route(self::NAMESPACE, '/data/import', [
            'methods'             => WP_REST_Server::CREATABLE,
            'permission_callback' => [self::class, 'canManage'],
            'callback'            => [self::class, 'dataImport'],
        ]);
        register_rest_route(self::NAMESPACE, '/data/cleanup', [
            'methods'             => WP_REST_Server::CREATABLE,
            'permission_callback' => [self::class, 'canManage'],
            'callback'            => [self::class, 'dataCleanup'],
        ]);
        register_rest_route(self::NAMESPACE, '/data/migrate-clientids', [
            'methods'             => WP_REST_Server::CREATABLE,
            'permission_callback' => [self::class, 'canManage'],
            'callback'            => [self::class, 'dataMigrateClientIds'],
        ]);
        register_rest_route(self::NAMESPACE, '/uninstall', [
            'methods'             => WP_REST_Server::READABLE,
            'permission_callback' => [self::class, 'canManage'],
            'callback'            => [self::class, 'uninstallOverview'],
        ]);
        register_rest_route(self::NAMESPACE, '/uninstall', [
            'methods'             => WP_REST_Server::CREATABLE,
            'permission_callback' => [self::class, 'canManage'],
            'callback'            => [self::class, 'runUninstall'],
        ]);
        register_rest_route(self::NAMESPACE, '/orphans', [
            'methods'             => WP_REST_Server::READABLE,
            'permission_callback' => [self::class, 'canManage'],
            'callback'            => [self::class, 'orphanComments'],
        ]);
        register_rest_route(self::NAMESPACE, '/migrations', [
            'methods'             => WP_REST_Server::READABLE,
            'permission_callback' => [self::class, 'canManage'],
            'callback'            => [self::class, 'migrationsStatus'],
        ]);
        register_rest_route(self::NAMESPACE, '/migrations/run', [
            'methods'             => WP_REST_Server::CREATABLE,
            'permission_callback' => [self::class, 'canManage'],
            'callback'            => [self::class, 'migrationsRun'],
        ]);
        register_rest_route(self::NAMESPACE, '/reactions/legacy-preview', [
            'methods'             => WP_REST_Server::READABLE,
            'permission_callback' => [self::class, 'canManage'],
            'callback'            => [self::class, 'reactionsLegacyPreview'],
        ]);
        register_rest_route(self::NAMESPACE, '/reactions/legacy-migrate', [
            'methods'             => WP_REST_Server::CREATABLE,
            'permission_callback' => [self::class, 'canManage'],
            'callback'            => [self::class, 'reactionsLegacyMigrate'],
        ]);
        register_rest_route(self::NAMESPACE, '/reaction-packs', [
            'methods'             => WP_REST_Server::READABLE,
            'permission_callback' => [self::class, 'canManage'],
            'callback'            => [self::class, 'reactionPacksList'],
        ]);
        register_rest_route(self::NAMESPACE, '/reaction-packs', [
            'methods'             => WP_REST_Server::CREATABLE,
            'permission_callback' => [self::class, 'canManage'],
            'callback'            => [self::class, 'reactionPackCreate'],
        ]);
        register_rest_route(self::NAMESPACE, '/reaction-packs/(?P<id>\d+)', [
            'methods'             => WP_REST_Server::EDITABLE,
            'permission_callback' => [self::class, 'canManage'],
            'callback'            => [self::class, 'reactionPackUpdate'],
        ]);
        register_rest_route(self::NAMESPACE, '/reaction-packs/(?P<id>\d+)', [
            'methods'             => WP_REST_Server::DELETABLE,
            'permission_callback' => [self::class, 'canManage'],
            'callback'            => [self::class, 'reactionPackDelete'],
        ]);
        register_rest_route(self::NAMESPACE, '/reaction-packs/(?P<id>\d+)/emojis', [
            'methods'             => WP_REST_Server::CREATABLE,
            'permission_callback' => [self::class, 'canManage'],
            'callback'            => [self::class, 'reactionEmojiCreate'],
        ]);
        register_rest_route(self::NAMESPACE, '/reaction-emojis/(?P<id>\d+)', [
            'methods'             => WP_REST_Server::EDITABLE,
            'permission_callback' => [self::class, 'canManage'],
            'callback'            => [self::class, 'reactionEmojiUpdate'],
        ]);
        register_rest_route(self::NAMESPACE, '/reaction-emojis/(?P<id>\d+)', [
            'methods'             => WP_REST_Server::DELETABLE,
            'permission_callback' => [self::class, 'canManage'],
            'callback'            => [self::class, 'reactionEmojiDelete'],
        ]);
        register_rest_route(self::NAMESPACE, '/test-comments', [
            'methods'             => WP_REST_Server::READABLE,
            'permission_callback' => [self::class, 'canManageTestData'],
            'callback'            => [self::class, 'testCommentsStatus'],
        ]);
        register_rest_route(self::NAMESPACE, '/test-comments/generate', [
            'methods'             => WP_REST_Server::CREATABLE,
            'permission_callback' => [self::class, 'canManageTestData'],
            'callback'            => [self::class, 'testCommentsGenerate'],
        ]);
        register_rest_route(self::NAMESPACE, '/test-comments/cleanup', [
            'methods'             => WP_REST_Server::CREATABLE,
            'permission_callback' => [self::class, 'canManageTestData'],
            'callback'            => [self::class, 'testCommentsCleanup'],
        ]);
    }

    public static function canManage(): bool {
        return current_user_can('manage_options');
    }

    public static function adminManifest(): WP_REST_Response {
        return rest_ensure_response(MaltoseDocumentPolicy::manifestPayload());
    }

    public static function getDocumentPolicy(): WP_REST_Response {
        return rest_ensure_response(MaltoseDocumentPolicy::manifestPayload());
    }

    public static function updateDocumentPolicy(WP_REST_Request $request): WP_REST_Response {
        $params = $request->get_json_params();
        $input = is_array($params) && isset($params['policy']) && is_array($params['policy'])
            ? $params['policy']
            : (is_array($params) ? $params : []);
        MaltoseDocumentPolicy::save($input);
        return rest_ensure_response(MaltoseDocumentPolicy::manifestPayload());
    }

    public static function rescanDocumentPolicy(): WP_REST_Response {
        return rest_ensure_response(MaltoseDocumentPolicy::manifestPayload());
    }

    public static function purgeDocumentCache(): WP_REST_Response {
        MaltoseDocumentPolicy::purgeCaches();
        return rest_ensure_response(MaltoseDocumentPolicy::manifestPayload());
    }

    /**
     * Test data is destructive: require a real admin session plus the REST
     * cookie nonce explicitly. This keeps the endpoint out of reach even if a
     * caller somehow resolves as an administrator without the admin UI nonce.
     */
    public static function canManageTestData(WP_REST_Request $request): bool {
        if (!is_user_logged_in() || !current_user_can('manage_options')) {
            return false;
        }
        $nonce = $request->get_header('X-WP-Nonce');
        return is_string($nonce) && $nonce !== '' && (bool) wp_verify_nonce($nonce, 'wp_rest');
    }

    private static function intOption(string $key, int $default): int {
        return (int) get_option($key, $default);
    }

    public static function getSettings(): WP_REST_Response {
        // fields => 'all' returns WP_User objects; an array of field names
        // would return stdClass rows and break the typed callback below.
        $users = array_map(
            static fn($user): array => [
                'id'   => (int) $user->ID,
                'name' => (string) $user->display_name,
            ],
            get_users([
                'fields'  => 'all',
                'number'  => 500,
                'orderby' => 'display_name',
                'order'   => 'ASC',
            ])
        );

        return rest_ensure_response([
            'options' => [
                'secret_key'           => (string) get_option('maltose_secret_key', ''),
                'sign_expire'          => self::intOption('maltose_sign_expire', 60),
                'debug_mode'           => self::intOption('maltose_debug_mode', 0),
                'preview_enabled'      => self::intOption('maltose_preview_enabled', 1),
                'preview_delay'        => self::intOption('maltose_preview_delay', 300),
                'preview_excerpt_len'  => self::intOption('maltose_preview_excerpt_len', 120),
                'preview_wpm'          => self::intOption('maltose_preview_wpm', 400),
                'preview_cache_ttl'    => self::intOption('maltose_preview_cache_ttl', 300),
                'preview_recent'       => self::intOption('maltose_preview_recent', 3),
                'site_birthday'        => (string) get_option('maltose_site_birthday', ''),
                'social_links'         => MaltoseSiteConfig::socialLinks(),
                'owner_user_ids'       => MaltoseSiteConfig::ownerUserIds(),
                'friends_page_url'     => MaltoseSiteConfig::friendsPageUrl(),
                'about_page_url'       => MaltoseSiteConfig::aboutPageUrl(),
                'nav_menu'             => MaltoseSiteConfig::navMenuOption(),
                'html_cache_mode'      => MaltoseSiteConfig::htmlCacheMode(),
                'html_cache_max_age'   => MaltoseSiteConfig::htmlCacheMaxAge(),
                'html_cache_swr'       => MaltoseSiteConfig::htmlCacheSwr(),
                'nav_menus'            => array_map(
                    static fn($menu): array => [
                        'id'   => (int) $menu->term_id,
                        'name' => (string) $menu->name,
                    ],
                    wp_get_nav_menus()
                ),
                'comment_history_public' => MaltoseSiteConfig::commentHistoryPublicDefault() ? 1 : 0,
                'comment_group_title'  => MaltoseSiteConfig::commentGroupTitle(),
                'comment_group_join_copy' => MaltoseSiteConfig::commentGroupJoinCopy(),
                'comment_group_join_label' => MaltoseSiteConfig::commentGroupJoinLabel(),
                'thread_comments_depth' => MaltoseSiteConfig::threadCommentsDepth(),
                'comment_group_title_presets' => MaltoseSiteConfig::COMMENT_GROUP_TITLE_PRESETS,
            ],
            'users' => $users,
        ]);
    }

    public static function updateSettings(WP_REST_Request $request): WP_REST_Response|WP_Error {
        $body = $request->get_json_params();
        if (!is_array($body)) {
            return new WP_Error('invalid_body', '请求体必须是 JSON 对象', ['status' => 400]);
        }

        if (array_key_exists('secret_key', $body)) {
            update_option('maltose_secret_key', sanitize_text_field((string) $body['secret_key']));
        }
        if (array_key_exists('site_birthday', $body)) {
            update_option('maltose_site_birthday', MaltoseAdminSettings::sanitizeDate($body['site_birthday']));
        }
        if (array_key_exists('social_links', $body)) {
            update_option(
                MaltoseSiteConfig::OPTION_SOCIAL_LINKS,
                MaltoseSiteConfig::sanitizeSocialLinks(wp_json_encode($body['social_links']))
            );
        }
        if (array_key_exists('owner_user_ids', $body)) {
            update_option(
                MaltoseSiteConfig::OPTION_OWNER_USER_IDS,
                MaltoseSiteConfig::sanitizeOwnerUserIds($body['owner_user_ids'])
            );
        }
        $pageUrlKeys = [
            'friends_page_url' => MaltoseSiteConfig::OPTION_FRIENDS_PAGE_URL,
            'about_page_url'   => MaltoseSiteConfig::OPTION_ABOUT_PAGE_URL,
        ];
        foreach ($pageUrlKeys as $field => $option) {
            if (!array_key_exists($field, $body)) {
                continue;
            }
            $raw = (string) $body[$field];
            $clean = MaltoseSiteConfig::sanitizePageUrl($raw);
            if (trim($raw) !== '' && $clean === '') {
                return new WP_Error(
                    'invalid_page_url',
                    sprintf('%s 必须是站内路径（/ 开头）或 http(s) 完整地址。', $field),
                    ['status' => 400]
                );
            }
            update_option($option, $clean);
        }
        if (array_key_exists('nav_menu', $body)) {
            update_option(
                MaltoseSiteConfig::OPTION_NAV_MENU,
                MaltoseSiteConfig::sanitizeNavMenu($body['nav_menu'])
            );
        }
        if (array_key_exists('html_cache_mode', $body)) {
            update_option(
                MaltoseSiteConfig::OPTION_HTML_CACHE_MODE,
                MaltoseSiteConfig::sanitizeHtmlCacheMode($body['html_cache_mode'])
            );
        }
        if (array_key_exists('html_cache_max_age', $body)) {
            update_option(
                MaltoseSiteConfig::OPTION_HTML_CACHE_MAX_AGE,
                MaltoseSiteConfig::sanitizeHtmlCacheMaxAge($body['html_cache_max_age'])
            );
        }
        if (array_key_exists('html_cache_swr', $body)) {
            update_option(
                MaltoseSiteConfig::OPTION_HTML_CACHE_SWR,
                MaltoseSiteConfig::sanitizeHtmlCacheSwr($body['html_cache_swr'])
            );
        }
        if (array_key_exists('comment_history_public', $body)) {
            update_option(
                MaltoseSiteConfig::OPTION_COMMENT_HISTORY_PUBLIC,
                absint($body['comment_history_public']) ? 1 : 0
            );
        }
        if (array_key_exists('comment_group_title', $body)) {
            update_option(
                MaltoseSiteConfig::OPTION_COMMENT_GROUP_TITLE,
                MaltoseAdminSettings::sanitizeCommentGroupTitle($body['comment_group_title'])
            );
        }
        if (array_key_exists('comment_group_join_copy', $body)) {
            update_option(
                MaltoseSiteConfig::OPTION_COMMENT_GROUP_JOIN_COPY,
                MaltoseAdminSettings::sanitizeCommentGroupJoinCopy($body['comment_group_join_copy'])
            );
        }
        if (array_key_exists('comment_group_join_label', $body)) {
            update_option(
                MaltoseSiteConfig::OPTION_COMMENT_GROUP_JOIN_LABEL,
                MaltoseAdminSettings::sanitizeCommentGroupJoinLabel($body['comment_group_join_label'])
            );
        }

        $intKeys = [
            'sign_expire',
            'debug_mode',
            'preview_enabled',
            'preview_delay',
            'preview_excerpt_len',
            'preview_wpm',
            'preview_cache_ttl',
            'preview_recent',
        ];
        foreach ($intKeys as $key) {
            if (array_key_exists($key, $body)) {
                update_option('maltose_' . $key, absint($body[$key]));
            }
        }

        return self::getSettings();
    }

    // ── Theme customization (Head / Footer / Left sidebar) ───────────────

    public static function getCustomization(): WP_REST_Response {
        return rest_ensure_response(MaltoseCustomization::adminPayload());
    }

    public static function updateCustomization(WP_REST_Request $request): WP_REST_Response|WP_Error {
        $body = $request->get_json_params();
        if (!is_array($body)) {
            return new WP_Error('invalid_body', '请求体必须是 JSON 对象', ['status' => 400]);
        }
        $result = MaltoseCustomization::updateAdminOptions($body);
        if (is_wp_error($result)) {
            return $result;
        }
        return rest_ensure_response($result);
    }

    public static function saveCustomizationPreview(WP_REST_Request $request): WP_REST_Response|WP_Error {
        $body = $request->get_json_params();
        if (!is_array($body)) {
            return new WP_Error('invalid_body', '请求体必须是 JSON 对象', ['status' => 400]);
        }
        $token = is_string($body['token'] ?? null) ? $body['token'] : '';
        $values = isset($body['values']) && is_array($body['values']) ? $body['values'] : [];
        $payload = MaltoseCustomization::savePreviewDraft($token, $values);
        if ($payload === null) {
            return new WP_Error('invalid_preview_token', '预览 token 无效。', ['status' => 400]);
        }
        return rest_ensure_response(['ok' => true, 'payload' => $payload]);
    }

    public static function deleteCustomizationPreview(WP_REST_Request $request): WP_REST_Response {
        $body = $request->get_json_params();
        $token = is_array($body) && is_string($body['token'] ?? null) ? $body['token'] : '';
        if ($token === '') {
            $queryToken = $request->get_param('token');
            $token = is_string($queryToken) ? $queryToken : '';
        }
        MaltoseCustomization::deletePreviewDraft($token);
        return rest_ensure_response(['ok' => true]);
    }

    public static function getCustomizationPreview(WP_REST_Request $request): WP_REST_Response|WP_Error {
        if (!MaltoseCustomization::verifySignedRequest()) {
            return new WP_Error('forbidden', '签名校验失败。', ['status' => 403]);
        }
        $rawToken = $request->get_param('token');
        $payload = MaltoseCustomization::getPreviewDraft(is_string($rawToken) ? $rawToken : '');
        if ($payload === null) {
            return new WP_Error('preview_not_found', '预览草稿不存在或已过期。', ['status' => 404]);
        }
        $response = rest_ensure_response($payload);
        $response->header('Cache-Control', 'private, no-store');
        $response->header('X-Robots-Tag', 'noindex');
        return $response;
    }

    // ── Announcements (CPT maltose_announcement) ─────────────────────────

    private static function announcementPayload(WP_Post $post): array {
        return [
            'id'       => (int) $post->ID,
            'date'     => $post->post_date_gmt,
            'modified' => $post->post_modified_gmt,
            'content'  => $post->post_content,
            'sticky'   => (bool) get_post_meta($post->ID, MaltoseAnnouncements::STICKY_META_KEY, true),
            'status'   => $post->post_status === 'publish' ? 'publish' : 'draft',
        ];
    }

    public static function listAnnouncements(): WP_REST_Response {
        $posts = get_posts([
            'post_type'   => MaltoseAnnouncements::POST_TYPE,
            'post_status' => ['publish', 'draft'],
            'numberposts' => 100,
            'orderby'     => 'date',
            'order'       => 'DESC',
        ]);

        return rest_ensure_response([
            'items' => array_map([self::class, 'announcementPayload'], $posts),
        ]);
    }

    private static function readAnnouncementBody(WP_REST_Request $request): array|WP_Error {
        $body = $request->get_json_params();
        if (!is_array($body)) {
            return new WP_Error('invalid_body', '请求体必须是 JSON 对象', ['status' => 400]);
        }
        $content = isset($body['content']) ? (string) $body['content'] : '';
        if (trim(wp_strip_all_tags($content)) === '') {
            return new WP_Error('empty_content', '公告内容不能为空', ['status' => 400]);
        }
        $status = ($body['status'] ?? 'publish') === 'draft' ? 'draft' : 'publish';
        return [
            'content' => $content,
            'status'  => $status,
            'sticky'  => !empty($body['sticky']),
        ];
    }

    public static function createAnnouncement(WP_REST_Request $request): WP_REST_Response|WP_Error {
        $data = self::readAnnouncementBody($request);
        if ($data instanceof WP_Error) return $data;

        $postId = wp_insert_post([
            'post_type'    => MaltoseAnnouncements::POST_TYPE,
            'post_status'  => $data['status'],
            'post_content' => $data['content'],
            'post_title'   => '',
        ], true);
        if (is_wp_error($postId)) {
            return new WP_Error('insert_failed', $postId->get_error_message(), ['status' => 500]);
        }
        update_post_meta($postId, MaltoseAnnouncements::STICKY_META_KEY, $data['sticky'] ? '1' : '');

        return rest_ensure_response(self::announcementPayload(get_post($postId)));
    }

    public static function updateAnnouncement(WP_REST_Request $request): WP_REST_Response|WP_Error {
        $postId = (int) $request['id'];
        $post = get_post($postId);
        if (!$post || $post->post_type !== MaltoseAnnouncements::POST_TYPE) {
            return new WP_Error('not_found', '公告不存在', ['status' => 404]);
        }
        $data = self::readAnnouncementBody($request);
        if ($data instanceof WP_Error) return $data;

        $result = wp_update_post([
            'ID'           => $postId,
            'post_status'  => $data['status'],
            'post_content' => $data['content'],
        ], true);
        if (is_wp_error($result)) {
            return new WP_Error('update_failed', $result->get_error_message(), ['status' => 500]);
        }
        update_post_meta($postId, MaltoseAnnouncements::STICKY_META_KEY, $data['sticky'] ? '1' : '');

        return rest_ensure_response(self::announcementPayload(get_post($postId)));
    }

    public static function deleteAnnouncement(WP_REST_Request $request): WP_REST_Response|WP_Error {
        $postId = (int) $request['id'];
        $post = get_post($postId);
        if (!$post || $post->post_type !== MaltoseAnnouncements::POST_TYPE) {
            return new WP_Error('not_found', '公告不存在', ['status' => 404]);
        }
        wp_delete_post($postId, true);
        return rest_ensure_response(['deleted' => true, 'id' => $postId]);
    }

    // ── Data management / uninstall / orphan comments ────────────────────

    private static function dataPreview(): array {
        $preview = [];
        foreach (MaltoseDataRegistry::previewClean() as $key => $row) {
            $preview[] = [
                'key'     => $key,
                'label'   => $row['label'],
                'cleanup' => $row['cleanup'],
                'count'   => (int) $row['count'],
            ];
        }
        return $preview;
    }

    private static function exportables(): array {
        $out = [];
        foreach (MaltoseDataRegistry::exportable() as $key => $def) {
            $out[] = [
                'key'    => $key,
                'label'  => $def['label'],
                'medium' => $def['medium'],
            ];
        }
        return $out;
    }

    private static function otpUsers(): array {
        $users = get_users([
            'meta_key' => 'maltose_otp_user',
            'fields'   => 'all',
        ]);
        return array_map(
            static fn($user): array => [
                'id'       => (int) $user->ID,
                'login'    => (string) $user->user_login,
                'email'    => (string) $user->user_email,
                'created'  => (string) $user->user_registered,
            ],
            $users
        );
    }

    private static function dataItems(): array {
        $out = [];
        foreach (MaltoseDataRegistry::items() as $key => $def) {
            $out[] = [
                'key'        => $key,
                'label'      => $def['label'],
                'medium'     => $def['medium'],
                'cleanup'    => $def['cleanup'],
                'exportable' => (bool) $def['exportable'],
                'count'      => MaltoseDataRegistry::countFor($key),
            ];
        }
        return $out;
    }

    public static function dataOverview(): WP_REST_Response {
        return rest_ensure_response([
            'items'       => self::dataItems(),
            'preview'     => self::dataPreview(),
            'otpUsers'    => self::otpUsers(),
            'exportables' => self::exportables(),
        ]);
    }

    public static function dataExport(WP_REST_Request $request): WP_REST_Response {
        $categories = $request->get_param('categories');
        $categories = is_array($categories)
            ? array_values(array_map('sanitize_text_field', $categories))
            : null;
        $payload = MaltoseDataRegistry::export($categories);
        return rest_ensure_response([
            'filename' => 'maltose-export-' . gmdate('Ymd-His') . '.json',
            'payload'  => $payload,
        ]);
    }

    public static function dataImport(WP_REST_Request $request): WP_REST_Response|WP_Error {
        $body = $request->get_json_params();
        if (!is_array($body) || !is_array($body['payload'] ?? null)) {
            return new WP_Error('invalid_import', '导入数据必须是 Maltose 导出 JSON', ['status' => 400]);
        }
        if (($body['payload']['theme'] ?? '') !== 'maltose') {
            return new WP_Error('invalid_theme', '无效的 Maltose 导出文件', ['status' => 400]);
        }
        $mode = ($body['mode'] ?? 'restore') === 'migrate' ? 'migrate' : 'restore';
        $report = MaltoseDataRegistry::import($body['payload']['data'] ?? [], $mode);
        return rest_ensure_response(['report' => $report]);
    }

    public static function dataCleanup(WP_REST_Request $request): WP_REST_Response {
        $body = $request->get_json_params();
        $categories = is_array($body) && is_array($body['categories'] ?? null)
            ? array_values(array_map('sanitize_text_field', array_filter($body['categories'], 'is_string')))
            : null;
        $deleted = MaltoseDataRegistry::clean($categories);
        return rest_ensure_response(['deleted' => $deleted]);
    }

    public static function dataMigrateClientIds(): WP_REST_Response {
        // 改走迁移注册表（ADR-0051）：幂等、记录时间与结果。
        return rest_ensure_response(MaltoseMigrations::run('block-client-ids@1'));
    }

    public static function uninstallOverview(): WP_REST_Response {
        return self::dataOverview();
    }

    public static function runUninstall(WP_REST_Request $request): WP_REST_Response {
        $body = $request->get_json_params();
        $mode = is_array($body) ? ($body['mode'] ?? 'keep') : 'keep';
        $allowed = ['export_clean', 'export_keep', 'clean', 'keep'];
        if (!in_array($mode, $allowed, true)) $mode = 'keep';

        // Optional scope: null = everything (legacy behaviour), [] = nothing,
        // otherwise only the checked registry keys. export()/clean() already
        // filter by exportable / cleanup=keep internally.
        $scope = is_array($body) && is_array($body['categories'] ?? null)
            ? array_values(array_map('sanitize_text_field', array_filter($body['categories'], 'is_string')))
            : null;

        $export = null;
        if ($mode === 'export_clean' || $mode === 'export_keep') {
            $payload = MaltoseDataRegistry::export($scope);
            if (!empty($payload['data'])) {
                $export = [
                    'filename' => 'maltose-export-' . gmdate('Ymd-His') . '.json',
                    'payload'  => $payload,
                ];
            }
        }
        $deleted = [];
        if ($mode === 'export_clean' || $mode === 'clean') {
            $deleted = MaltoseDataRegistry::clean($scope);
        }
        return rest_ensure_response([
            'mode'    => $mode,
            'deleted' => $deleted,
            'export'  => $export,
        ]);
    }

    public static function orphanComments(): WP_REST_Response {
        global $wpdb;
        $rows = $wpdb->get_results(
            "SELECT cm.comment_id, cm.meta_value, c.comment_post_ID, c.comment_author,
                    c.comment_author_email, c.comment_content, c.comment_date
             FROM {$wpdb->commentmeta} cm
             INNER JOIN {$wpdb->comments} c ON c.comment_ID = cm.comment_id
             WHERE cm.meta_key = 'maltose_block_ref'
             ORDER BY c.comment_date DESC
             LIMIT 100"
        );
        $items = array_map(static function ($row): array {
            $decoded = json_decode((string) $row->meta_value, true);
            $permalink = get_permalink((int) $row->comment_post_ID);
            return [
                'commentId'     => (int) $row->comment_id,
                'author'        => (string) $row->comment_author,
                'authorEmail'   => (string) $row->comment_author_email,
                'clientId'      => (string) ($decoded['clientId'] ?? ''),
                'snippet'       => (string) ($decoded['snippet'] ?? ''),
                'content'       => (string) $row->comment_content,
                'date'          => (string) $row->comment_date,
                'link'          => $permalink ? $permalink . '#chat-comment-' . (int) $row->comment_id : '',
            ];
        }, $rows ?: []);
        return rest_ensure_response(['items' => $items]);
    }

    // ── 迁移与版本（ADR-0051） ──────────────────────────────────────────────

    public static function migrationsStatus(): WP_REST_Response {
        return rest_ensure_response(MaltoseMigrations::status());
    }

    public static function migrationsRun(WP_REST_Request $request): WP_REST_Response|WP_Error {
        $body = $request->get_json_params();
        $key = is_array($body) && isset($body['key']) ? sanitize_text_field((string) $body['key']) : '';
        if ($key === '') {
            return new WP_Error('invalid_key', '缺少 migration key', ['status' => 400]);
        }
        return rest_ensure_response(MaltoseMigrations::run($key));
    }

    // ── 互动反应（P1）：旧 Argon upvotes 预览 / 迁移 ────────────────────────

    public static function reactionsLegacyPreview(): WP_REST_Response {
        return rest_ensure_response(MaltoseReactionStore::legacyPreview());
    }

    public static function reactionsLegacyMigrate(): WP_REST_Response|WP_Error {
        if (!MaltoseReactionStore::tablesExist()) {
            MaltoseReactionStore::install();
            if (!MaltoseReactionStore::tablesExist()) {
                return new WP_Error('reactions_table_failed', '创建互动反应表失败', ['status' => 500]);
            }
        }
        $result = MaltoseMigrations::run('argon-upvotes@1');
        if (!empty($result['already'])) {
            // Keep the migration record intact but re-sync weights idempotently
            // so the admin "重新同步" action reflects the current legacy meta.
            try {
                MaltoseReactionStore::importLegacyUpvotes();
            } catch (\Throwable $e) {
                return new WP_Error('reactions_import_failed', $e->getMessage(), ['status' => 500]);
            }
        }
        $preview = MaltoseReactionStore::legacyPreview();
        return rest_ensure_response([
            'applied' => true,
            'already' => !empty($result['already']),
            'result'  => $result,
            'preview' => $preview,
        ]);
    }

    // ── 自定义表情包（Reaction Packs）─────────────────────────────────────

    /** @return array<string,mixed> */
    private static function requestBody(WP_REST_Request $request): array {
        $body = $request->get_json_params();
        if (!is_array($body)) {
            $body = (array) $request->get_params();
        }
        return $body;
    }

    public static function reactionPacksList(): WP_REST_Response {
        return rest_ensure_response(['packs' => MaltoseReactionPacks::listPacks(true)]);
    }

    public static function reactionPackCreate(WP_REST_Request $request): WP_REST_Response|WP_Error {
        $result = MaltoseReactionPacks::createPack(self::requestBody($request));
        if (is_wp_error($result)) {
            return $result;
        }
        return rest_ensure_response(['pack' => $result]);
    }

    public static function reactionPackUpdate(WP_REST_Request $request): WP_REST_Response|WP_Error {
        $result = MaltoseReactionPacks::updatePack((int) $request['id'], self::requestBody($request));
        if (is_wp_error($result)) {
            return $result;
        }
        return rest_ensure_response(['pack' => $result]);
    }

    public static function reactionPackDelete(WP_REST_Request $request): WP_REST_Response|WP_Error {
        $result = MaltoseReactionPacks::deletePack((int) $request['id']);
        if (is_wp_error($result)) {
            return $result;
        }
        return rest_ensure_response(['ok' => true]);
    }

    public static function reactionEmojiCreate(WP_REST_Request $request): WP_REST_Response|WP_Error {
        $result = MaltoseReactionPacks::createEmoji((int) $request['id'], self::requestBody($request));
        if (is_wp_error($result)) {
            return $result;
        }
        return rest_ensure_response(['emoji' => $result]);
    }

    public static function reactionEmojiUpdate(WP_REST_Request $request): WP_REST_Response|WP_Error {
        $result = MaltoseReactionPacks::updateEmoji((int) $request['id'], self::requestBody($request));
        if (is_wp_error($result)) {
            return $result;
        }
        return rest_ensure_response(['emoji' => $result]);
    }

    public static function reactionEmojiDelete(WP_REST_Request $request): WP_REST_Response|WP_Error {
        $result = MaltoseReactionPacks::deleteEmoji((int) $request['id']);
        if (is_wp_error($result)) {
            return $result;
        }
        return rest_ensure_response(['ok' => true]);
    }

    // ── 节日限定装饰（Holiday Decorations）────────────────────────────────

    public static function canManageDecoration(WP_REST_Request $request): bool {
        if (!is_user_logged_in() || !current_user_can('manage_options')) {
            return false;
        }
        $nonce = $request->get_header('X-WP-Nonce');
        return is_string($nonce) && $nonce !== '' && (bool) wp_verify_nonce($nonce, 'wp_rest');
    }

    public static function canReadSigned(): bool {
        return MaltoseCustomization::verifySignedRequest();
    }

    public static function getDecorationConfig(WP_REST_Request $request): WP_REST_Response|WP_Error {
        $env = (string) $request['env'];
        if (!in_array($env, ['dev', 'production'], true)) {
            return new WP_Error('invalid_env', '未知装饰环境。', ['status' => 400]);
        }
        $payload = MaltoseDecorations::adminPayload($env);
        $response = rest_ensure_response(['ok' => true] + $payload);
        $response->header('Cache-Control', 'private, no-store');
        return $response;
    }

    public static function updateDecorationConfig(WP_REST_Request $request): WP_REST_Response|WP_Error {
        $env = (string) $request['env'];
        if (!in_array($env, ['dev', 'production'], true)) {
            return new WP_Error('invalid_env', '未知装饰环境。', ['status' => 400]);
        }
        $result = MaltoseDecorations::saveAdminConfig($env, self::requestBody($request));
        if (is_wp_error($result)) {
            return $result;
        }
        $response = rest_ensure_response([
            'ok'        => true,
            'unchanged' => !empty($result['unchanged']),
        ] + $result['payload']);
        $response->header('Cache-Control', 'private, no-store');
        return $response;
    }

    public static function saveDecorationPreview(WP_REST_Request $request): WP_REST_Response|WP_Error {
        $body = self::requestBody($request);
        $env = isset($body['env']) && is_string($body['env']) ? $body['env'] : '';
        $result = MaltoseDecorations::savePreview($env, $body);
        if (is_wp_error($result)) {
            return $result;
        }
        $response = rest_ensure_response($result);
        $response->header('Cache-Control', 'private, no-store');
        return $response;
    }

    public static function deleteDecorationPreview(WP_REST_Request $request): WP_REST_Response|WP_Error {
        $result = MaltoseDecorations::deletePreview(self::requestBody($request));
        if (is_wp_error($result)) {
            return $result;
        }
        return rest_ensure_response($result);
    }

    public static function getDecorationPreview(WP_REST_Request $request): WP_REST_Response|WP_Error {
        $env = $request->get_param('env');
        $token = $request->get_param('token');
        $result = MaltoseDecorations::previewPayload(
            is_string($env) ? $env : '',
            is_string($token) ? $token : ''
        );
        if (is_wp_error($result)) {
            return $result;
        }
        $response = rest_ensure_response($result);
        $response->header('Cache-Control', 'private, no-store');
        $response->header('X-Robots-Tag', 'noindex');
        return $response;
    }

    public static function getPublishedDecorations(WP_REST_Request $request): WP_REST_Response|WP_Error {
        $env = (string) $request['env'];
        if (!in_array($env, ['dev', 'production'], true)) {
            return new WP_Error('invalid_env', '未知装饰环境。', ['status' => 400]);
        }
        $response = rest_ensure_response(MaltoseDecorations::publishedPayload($env));
        $response->header('Cache-Control', 'private, no-store');
        $response->header('X-Robots-Tag', 'noindex');
        return $response;
    }

    // ── 测试数据（/分页测试，ADR-0051） ─────────────────────────────────────

    public static function testCommentsStatus(): WP_REST_Response {
        return rest_ensure_response(MaltoseTestData::status());
    }

    public static function testCommentsGenerate(WP_REST_Request $request): WP_REST_Response {
        $body = $request->get_json_params();
        $count = is_array($body) && isset($body['count']) ? (int) $body['count'] : 0;
        // The UI only offers 120/500; reject arbitrary resource-heavy counts.
        if (!in_array($count, [120, 500], true)) {
            $count = 120;
        }
        $nested = is_array($body) && !empty($body['nested']);
        $depth = is_array($body) && isset($body['depth']) ? (int) $body['depth'] : 5;
        $depth = max(2, min(5, $depth));

        // Batched mode: the admin sends one short request per 20 top-level
        // comments. Without `batch`, keep the legacy single-request behaviour.
        $hasBatch = is_array($body) && isset($body['batch']);
        $offset = is_array($body) && isset($body['offset']) ? max(0, (int) $body['offset']) : 0;
        $batch = $hasBatch ? max(1, (int) $body['batch']) : $count;
        $batch = min($batch, 100);
        $final = !$hasBatch || !empty($body['final']);
        $latestReplyId = is_array($body) && isset($body['latestReplyId'])
            ? max(0, (int) $body['latestReplyId'])
            : 0;

        return rest_ensure_response(MaltoseTestData::generateBatch(
            $count,
            $offset,
            $batch,
            $nested,
            $depth,
            $final,
            $latestReplyId
        ));
    }

    public static function testCommentsCleanup(WP_REST_Request $request): WP_REST_Response {
        $body = $request->get_json_params();
        $deletePage = is_array($body) && !empty($body['deletePage']);
        return rest_ensure_response(MaltoseTestData::cleanup($deletePage));
    }
}

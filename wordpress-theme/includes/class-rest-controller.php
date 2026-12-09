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
        // Block registry introspection. Public on purpose: it only exposes
        // block names/handles/asset URLs (no content, no credentials) and lets
        // a headless front-end support plugin blocks it has never heard of.
        register_rest_route(self::NAMESPACE, '/block-types', [
            'methods'             => WP_REST_Server::READABLE,
            'permission_callback' => '__return_true',
            'callback'            => [self::class, 'listBlockTypes'],
        ]);
        register_rest_route(self::NAMESPACE, '/block-assets', [
            'methods'             => WP_REST_Server::READABLE,
            'permission_callback' => '__return_true',
            'callback'            => [self::class, 'listBlockAssets'],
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

    public static function testCommentsCleanup(): WP_REST_Response {
        return rest_ensure_response(MaltoseTestData::cleanup());
    }

    /* ── Block registry (audit + asset bridge) ───────────────────────── */

    /**
     * Every registered block type (core + theme + plugins).
     * `dynamic` mirrors WP_Block_Type::is_dynamic(): a render_callback exists,
     * so the front-end must not expect saved innerHTML for it.
     */
    public static function listBlockTypes(): WP_REST_Response {
        $registry = WP_Block_Type_Registry::get_instance();
        $out = [];
        foreach ($registry->get_all_registered() as $name => $block) {
            $out[] = [
                'name'      => (string) $name,
                'title'     => (string) ($block->title ?? $name),
                'category'  => (string) ($block->category ?? ''),
                'dynamic'   => is_callable($block->render_callback),
                'apiVersion' => (int) ($block->api_version ?? 0),
                'styles' => array_values(array_filter((array) ($block->style_handles ?? []))),
                'scripts' => array_values(array_filter((array) ($block->view_script_handles ?? []))),
            ];
        }
        usort($out, static fn($a, $b) => strcmp($a['name'], $b['name']));
        return rest_ensure_response($out);
    }

    /**
     * Resolve the stylesheet URLs a set of blocks needs.
     *
     * GET /maltose/v1/block-assets?names=core/verse,foo/bar
     * → { styles: [{ handle, src, version }], scripts: [{ handle, src, version }] }
     *
     * This is the piece that makes unknown plugin blocks look right: the
     * plugin registers `style` in block.json, WP stores the handle, and we
     * resolve it to a real URL without the plugin knowing we exist.
     */
    public static function listBlockAssets(WP_REST_Request $request): WP_REST_Response {
        $raw = (string) $request->get_param('names');
        $names = array_values(array_filter(array_map('trim', explode(',', $raw))));
        $registry = WP_Block_Type_Registry::get_instance();

        // Core styles are already handled by the front-end theme; only the
        // per-block handles (usually plugin-provided) are resolved here.
        // `includeGlobal=1` opts back in to `wp-block-library` (the front-end
        // proxies it through its own same-origin CSS route).
        $includeGlobal = (bool) $request->get_param('includeGlobal');
        $styleHandles = [];
        if ($includeGlobal) {
            $styleHandles['wp-block-library'] = true;
        }
        $scriptHandles = [];
        foreach ($names as $name) {
            $block = $registry->get_registered($name);
            if (!$block) {
                continue;
            }
            foreach ((array) ($block->style_handles ?? []) as $handle) {
                $styleHandles[(string) $handle] = true;
            }
            // Older plugins only set the deprecated `style` property.
            foreach ((array) ($block->style ?? []) as $handle) {
                $styleHandles[(string) $handle] = true;
            }
            foreach ((array) ($block->view_script_handles ?? []) as $handle) {
                $scriptHandles[(string) $handle] = true;
            }
        }

        return rest_ensure_response([
            // Part of the cache contract: a WP upgrade changes block CSS in
            // place, so clients key their caches on this version.
            'wpVersion' => (string) get_bloginfo('version'),
            'styles'  => self::resolveAssetHandles(array_keys($styleHandles), 'styles', $includeGlobal),
            'scripts' => self::resolveAssetHandles(array_keys($scriptHandles), 'scripts'),
        ]);
    }

    /**
     * Walk a handle list (plus their deps) and resolve each to a URL.
     * Unknown handles are skipped silently — a broken plugin must not break
     * the response for the rest.
     */
    private static function resolveAssetHandles(array $handles, string $kind, bool $allowGlobal = false): array {
        $registry = $kind === 'styles' ? wp_styles() : wp_scripts();
        // Global WordPress assets assume a classic/block theme wrapper and would
        // fight our own design (margins, alignwide widths, resets). Plugin
        // block styles often list `wp-block-library` in their deps, so it has
        // to be filtered here, not only at the top-level request.
        $ignored = [
            'wp-block-library',
            'wp-block-library-theme',
            'classic-theme-styles',
            'global-styles',
            'wp-block-directory',
        ];
        $seen = [];
        $queue = $handles;
        $out = [];
        while ($queue) {
            $handle = (string) array_shift($queue);
            if ('' === $handle || isset($seen[$handle])) {
                continue;
            }
            if (!$allowGlobal && in_array($handle, $ignored, true)) {
                continue;
            }
            $seen[$handle] = true;
            $item = $registry->query($handle, 'registered');
            if (!$item) {
                continue;
            }
            foreach ((array) ($item->deps ?? []) as $dep) {
                $queue[] = (string) $dep;
            }
            $src = (string) ($item->src ?? '');
            if ('' === $src) {
                continue;
            }
            if (0 !== strpos($src, 'http://') && 0 !== strpos($src, 'https://')) {
                $src = home_url('/' . ltrim($src, '/'));
            }
            $out[] = [
                'handle'  => $handle,
                'src'     => $src,
                'version' => (string) ($item->ver ?? ''),
            ];
        }
        return $out;
    }
}

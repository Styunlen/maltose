<?php
/**
 * Maltose — 说说（Moment）CPT + 固定链接 + 旧数据迁移。
 *
 * 内容类型只用 `moment`（不再使用 `shuoshuo`）。固定链接沿用
 * `/moments/post-<ID>.html` 形态；旧 `shuoshuo` 行由迁移 `moments@1`
 * 一次性归并为 `moment`，保留 ID/评论/meta。
 */

defined('ABSPATH') || exit;

class MaltoseMoments {

    const POST_TYPE = 'moment';
    const AUTO_TITLE_PREFIX = '说说 · ';
    const REWRITE_OPTION = 'maltose_moments_rewrite_version';
    const REWRITE_VERSION = '1';

    public static function init(): void {
        self::registerPostType();
        self::registerTaxonomy();
        self::registerHooks();
        self::registerRewriteRules();
        self::maybeFlushRewrites();
    }

    /** Dedicated non-hierarchical tags for moments; never post_tag. */
    private static function registerTaxonomy(): void {
        register_taxonomy('moment_tag', self::POST_TYPE, [
            'labels'              => [
                'name'                       => __('说说标签', 'maltose'),
                'singular_name'              => __('说说标签', 'maltose'),
                'search_items'               => __('搜索说说标签', 'maltose'),
                'all_items'                  => __('全部说说标签', 'maltose'),
                'edit_item'                  => __('编辑说说标签', 'maltose'),
                'update_item'                => __('更新说说标签', 'maltose'),
                'add_new_item'               => __('添加说说标签', 'maltose'),
                'new_item_name'              => __('新说说标签名称', 'maltose'),
                'menu_name'                  => __('说说标签', 'maltose'),
                'not_found'                  => __('未找到说说标签', 'maltose'),
                'no_terms'                   => __('没有说说标签', 'maltose'),
                'items_list_navigation'      => __('说说标签列表导航', 'maltose'),
                'items_list'                 => __('说说标签列表', 'maltose'),
            ],
            'public'              => true,
            'publicly_queryable'  => false,
            'hierarchical'        => false,
            'show_ui'             => true,
            'show_admin_column'   => true,
            'show_in_nav_menus'   => false,
            'show_in_rest'        => true,
            'show_in_graphql'     => true,
            'graphql_single_name' => 'MomentTag',
            'graphql_plural_name' => 'MomentTags',
            'rewrite'             => false,
            'query_var'           => false,
        ]);
    }

    private static function registerPostType(): void {
        register_post_type(self::POST_TYPE, [
            'labels'              => [
                'name'               => __('说说', 'maltose'),
                'singular_name'      => __('说说', 'maltose'),
                'add_new'            => __('添加说说', 'maltose'),
                'add_new_item'       => __('添加说说', 'maltose'),
                'edit_item'          => __('编辑说说', 'maltose'),
                'new_item'           => __('新说说', 'maltose'),
                'view_item'          => __('查看说说', 'maltose'),
                'view_items'         => __('查看说说', 'maltose'),
                'search_items'       => __('搜索说说', 'maltose'),
                'not_found'          => __('未找到说说', 'maltose'),
                'not_found_in_trash' => __('回收站中无说说', 'maltose'),
                'all_items'          => __('全部说说', 'maltose'),
                'menu_name'          => __('说说', 'maltose'),
            ],
            'public'              => true,
            'show_ui'             => true,
            'show_in_menu'        => true,
            'show_in_rest'        => true,
            'show_in_graphql'     => true,
            'graphql_single_name' => 'Moment',
            'graphql_plural_name' => 'Moments',
            'supports'            => ['title', 'editor', 'comments', 'revisions', 'thumbnail'],
            'has_archive'         => false,
            'rewrite'             => false,
            'publicly_queryable'  => true,
            'exclude_from_search' => false,
            'menu_position'       => 20,
            'menu_icon'           => 'dashicons-format-status',
            'capability_type'     => 'post',
            'map_meta_cap'        => true,
        ]);
    }

    private static function registerHooks(): void {
        add_filter('post_type_link', [self::class, 'filterPostTypeLink'], 10, 2);
        add_filter('wp_insert_post_data', [self::class, 'filterInsertPostData'], 10, 2);
        add_filter('get_default_comment_status', [self::class, 'filterDefaultCommentStatus'], 10, 3);
    }

    /** Rewrite `/moments/post-<ID>.html` to the singular moment query. */
    public static function registerRewriteRules(): void {
        add_rewrite_rule(
            '^moments/post-(\d+)\.html$',
            'index.php?post_type=' . self::POST_TYPE . '&p=$matches[1]',
            'top'
        );
    }

    public static function maybeFlushRewrites(): void {
        if (get_option(self::REWRITE_OPTION, '') === self::REWRITE_VERSION) {
            return;
        }
        self::registerRewriteRules();
        flush_rewrite_rules(false);
        update_option(self::REWRITE_OPTION, self::REWRITE_VERSION, false);
    }

    /** @param string $link */
    public static function filterPostTypeLink($link, $post) {
        if ($post instanceof WP_Post && $post->post_type === self::POST_TYPE) {
            return home_url('/moments/post-' . (int) $post->ID . '.html');
        }
        return $link;
    }

    /**
     * Empty moment titles auto-fill for admin manageability; the Astro UI
     * hides this prefix and shows the date header instead.
     *
     * @param array<string,mixed> $data
     * @param array<string,mixed> $postarr
     * @return array<string,mixed>
     */
    public static function filterInsertPostData($data, $postarr = []) {
        if (($data['post_type'] ?? '') !== self::POST_TYPE) {
            return $data;
        }
        if (in_array((string) ($data['post_status'] ?? ''), ['auto-draft', 'inherit'], true)) {
            return $data;
        }
        if (trim((string) ($data['post_title'] ?? '')) !== '') {
            return $data;
        }
        $date = (string) ($postarr['post_date'] ?? ($data['post_date'] ?? ''));
        if ($date === '' || str_starts_with($date, '0000-00-00')) {
            $date = current_time('mysql');
        }
        $data['post_title'] = self::AUTO_TITLE_PREFIX . mysql2date('Y-m-d H:i', $date, false);
        return $data;
    }

    /** New moments default to comments open. */
    public static function filterDefaultCommentStatus($status, $postType = 'post', $commentType = 'comment') {
        if ($postType === self::POST_TYPE) {
            return 'open';
        }
        return $status;
    }

    /**
     * Notification/subscription display title fallback for moments.
     *
     * @param int|WP_Post|null $post
     */
    public static function titleForPost($post): string {
        $post = get_post($post);
        if (!$post) {
            return '';
        }
        $title = trim((string) $post->post_title);
        if ($post->post_type !== self::POST_TYPE || $title !== '') {
            return $title;
        }
        return self::AUTO_TITLE_PREFIX . mysql2date('Y-m-d H:i', (string) $post->post_date, false);
    }

    /**
     * Repair stale `posts` object-cache entries left over from the legacy
     * `shuoshuo` → `moment` conversion. The persistent object cache may still
     * hold a pre-migration object whose post_type is `shuoshuo`, which makes
     * get_post()/admin/REST/GraphQL treat a valid moment as the unregistered
     * legacy type. Delete by ID first, then clean the related caches; do not
     * call get_post() before removing the stale entry.
     *
     * @return array{checked:int,deleted:int}
     */
    public static function repairCachedPostTypes(): array {
        global $wpdb;
        $ids = $wpdb->get_col(
            $wpdb->prepare("SELECT ID FROM {$wpdb->posts} WHERE post_type = %s", self::POST_TYPE)
        );
        $checked = 0;
        $deleted = 0;
        foreach (is_array($ids) ? $ids : [] as $rawId) {
            $id = (int) $rawId;
            if ($id <= 0) {
                continue;
            }
            $checked++;
            $cached = wp_cache_get($id, 'posts');
            if ($cached === false) {
                continue;
            }
            $cachedType = is_object($cached) ? (string) ($cached->post_type ?? '') : '';
            if ($cachedType !== self::POST_TYPE) {
                wp_cache_delete($id, 'posts');
                clean_post_cache($id);
                $deleted++;
            }
        }
        return ['checked' => $checked, 'deleted' => $deleted];
    }

    /**
     * Migration `moments@1`: merge legacy `shuoshuo` posts into `moment`.
     * Idempotent; preserves IDs, comments and all meta.
     *
     * @return array{converted:int,remaining_legacy:int,rewrite_flushed:bool}
     */
    public static function migrateLegacy(): array {
        global $wpdb;
        $legacyIds = $wpdb->get_col(
            $wpdb->prepare("SELECT ID FROM {$wpdb->posts} WHERE post_type = %s", 'shuoshuo')
        );
        $legacy = is_array($legacyIds) ? count($legacyIds) : 0;
        if ($legacy > 0) {
            $wpdb->query(
                $wpdb->prepare("UPDATE {$wpdb->posts} SET post_type = %s WHERE post_type = %s", self::POST_TYPE, 'shuoshuo')
            );
            foreach ($legacyIds as $rawId) {
                $id = (int) $rawId;
                if ($id > 0) {
                    wp_cache_delete($id, 'posts');
                    clean_post_cache($id);
                }
            }
            wp_cache_flush();
        }
        $remaining = (int) $wpdb->get_var(
            $wpdb->prepare("SELECT COUNT(*) FROM {$wpdb->posts} WHERE post_type = %s", 'shuoshuo')
        );
        delete_option(self::REWRITE_OPTION);
        self::registerRewriteRules();
        flush_rewrite_rules(false);
        update_option(self::REWRITE_OPTION, self::REWRITE_VERSION, false);
        return [
            'converted' => $legacy - $remaining,
            'remaining_legacy' => $remaining,
            'rewrite_flushed' => true,
        ];
    }
}

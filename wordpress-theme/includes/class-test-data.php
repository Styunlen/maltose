<?php
/**
 * Maltose — 分页测试数据（`/分页测试` 页 + 可清理测试评论）
 *
 * 供前端压测「最新分页 / 双向无限滚动 / 虚拟列表 / 块过滤计数 / 成员面板」：
 *
 *   - 创建/确保 Page slug `分页测试`（URL `/分页测试`），comments open，
 *     打 `maltose_test_page` post_meta，`wp_robots` noindex，不进 sitemap。
 *   - 生成可配置数量的顶层测试评论（默认 120，可传 500 压测），多 test
 *     author；可选 2–5 层嵌套（默认 5），每隔 8 条形成一条回复链，第 5 条
 *     额外带并列子回复，其链条末端为全局最新评论；每条带
 *     `maltose_pagination_test` comment_meta。
 *   - 后台按每批 20 条顶层评论分批生成，避免长请求触发网关回源超时；
 *     清理使用分块 SQL + comment_count 重算。
 *   - 提供幂等清理：删除测试评论 + 测试页。
 *
 * 仅后台/命令行触发（manage_options + nonce，或 WP-CLI），绝不自动在生产
 * 环境执行。测试页与评论可随时删除。
 */

defined('ABSPATH') || exit;

class MaltoseTestData {

    const PAGE_TITLE    = '分页测试';
    const PAGE_SLUG     = '分页测试';
    const PAGE_META_KEY = 'maltose_test_page';
    const COMMENT_META_KEY = 'maltose_pagination_test';
    const DEFAULT_COUNT = 120;

    /** @var string[] 测试作者名池，用于制造多个「成员」以验证成员面板/头像条。 */
    const TEST_AUTHORS = ['阿茶', '北辰', '木鱼', '青叶', '星野', '南栀', '老白', 'Kira'];

    public static function init(): void {
        // 测试页 noindex + 不进内置 sitemap（仅在页面存在时生效）。
        add_filter('wp_robots', [self::class, 'filterRobots']);
        add_filter('wp_sitemaps_posts_query_args', [self::class, 'filterSitemap'], 10, 2);
    }

    public static function filterRobots(array $robots): array {
        if (is_singular() && self::isTestPage(get_queried_object_id())) {
            $robots['noindex'] = true;
        }
        return $robots;
    }

    public static function filterSitemap(array $args, string $postType): array {
        if ($postType === 'page') {
            $args['meta_query'][] = [
                'key'     => self::PAGE_META_KEY,
                'compare' => 'NOT EXISTS',
            ];
        }
        return $args;
    }

    private static function isTestPage(int $postId): bool {
        return $postId > 0 && (bool) get_post_meta($postId, self::PAGE_META_KEY, true);
    }

    /**
     * 确保测试页存在：comments open + 标记 meta。返回页面 ID（失败返回 0）。
     */
    public static function ensurePage(): int {
        $slug = sanitize_title_for_query(self::PAGE_SLUG);
        $existing = get_page_by_path($slug, OBJECT, 'page');

        if ($existing) {
            $pageId = (int) $existing->ID;
        } else {
            $pageId = wp_insert_post([
                'post_type'      => 'page',
                'post_status'    => 'publish',
                'post_title'     => self::PAGE_TITLE,
                'post_name'      => $slug,
                'post_content'   => '<!-- wp:paragraph --><p>这是分页 / 无限滚动 / 虚拟列表压测页，可随时删除。</p><!-- /wp:paragraph -->',
                'comment_status' => 'open',
            ], true);
            if (is_wp_error($pageId)) {
                return 0;
            }
            $pageId = (int) $pageId;
        }

        wp_update_post([
            'ID'             => $pageId,
            'comment_status' => 'open',
        ]);
        update_post_meta($pageId, self::PAGE_META_KEY, '1');

        return $pageId;
    }

    /**
     * 单次生成（兼容旧调用）：等价于 offset=0 的一批。
     */
    public static function generateComments(int $count = 0, bool $nested = true, int $depth = 5): array {
        return self::generateBatch(
            $count > 0 ? $count : self::DEFAULT_COUNT,
            0,
            $count > 0 ? $count : self::DEFAULT_COUNT,
            $nested,
            $depth,
            true,
            0
        );
    }

    /**
     * 分批生成测试评论。
     *
     * $offset/$batch 以顶层评论计数；每批只创建本批的顶层评论及其回复链，
     * 避免单次请求超过网关回源超时。第 5 条（index 4）的链末端由包含它的
     * 批次返回 latestReplyId，最后由 $final 批次把它的时间更新为当前时间。
     *
     * 返回：
     * ['pageId'=>int,'created'=>int,'nested'=>int,'latestReplyTarget'=>int,
     *  'maxDepth'=>int,'latestReplyId'=>int]
     */
    public static function generateBatch(
        int $count,
        int $offset,
        int $batch,
        bool $nested,
        int $depth,
        bool $final,
        int $latestReplyId = 0
    ): array {
        $count = $count > 0 ? $count : self::DEFAULT_COUNT;
        $depth = max(2, min(5, $depth));
        $offset = max(0, min($offset, $count));
        $pageId = self::ensurePage();
        if (!$pageId) {
            return [
                'pageId'            => 0,
                'created'           => 0,
                'nested'            => 0,
                'latestReplyTarget' => 0,
                'maxDepth'          => 1,
                'latestReplyId'     => 0,
            ];
        }
        if ($offset >= $count) {
            return [
                'pageId'            => $pageId,
                'created'           => 0,
                'nested'            => 0,
                'latestReplyTarget' => 0,
                'maxDepth'          => 1,
                'latestReplyId'     => $latestReplyId,
            ];
        }
        $batch = max(1, min($batch, $count - $offset));
        $end = $offset + $batch;

        $created = 0;
        $commentIds = [];
        // 历史评论按时间递增写入；嵌套回复集中在最近的时间段。
        $base = time() - ($count * 60);

        for ($i = $offset; $i < $end; $i++) {
            $author = self::TEST_AUTHORS[$i % count(self::TEST_AUTHORS)];
            $commentId = self::insertTestComment(
                $pageId,
                0,
                $author,
                self::testEmail($i),
                sprintf(
                    '测试评论 #%d —— %s 的第 %d 条发言。',
                    $i + 1,
                    $author,
                    (int) floor($i / count(self::TEST_AUTHORS)) + 1
                ),
                $base + $i * 60
            );
            if ($commentId) {
                $commentIds[$i] = $commentId;
                $created++;
            }
        }

        $nestedCount = 0;
        $latestReplyTarget = 0;
        $maxDepth = 1;
        $createdLatestId = 0;

        if (!$nested) {
            return [
                'pageId'            => $pageId,
                'created'           => $created,
                'nested'            => 0,
                'latestReplyTarget' => 0,
                'maxDepth'          => 1,
                'latestReplyId'     => $latestReplyId,
            ];
        }

        // 全局链条根：i % 8 === 2，外加第 5 条（index 4）。
        $first = $offset;
        while ($first < $end && $first % 8 !== 2) {
            $first++;
        }
        $chainRoots = [];
        for ($i = $first; $i < $end; $i += 8) {
            $chainRoots[] = $i;
        }
        $hasBase5 = ($offset <= 4 && 4 < $end);
        if ($hasBase5) {
            $chainRoots[] = 4;
        }
        $chainRoots = array_values(array_unique($chainRoots));
        sort($chainRoots);

        $now = time();
        $chainReplyCount = count($chainRoots) * ($depth - 1);
        $sequence = 0;
        $start = $now - 60 - ($chainReplyCount * 15);

        foreach ($chainRoots as $rootIdx) {
            if (!isset($commentIds[$rootIdx])) {
                continue;
            }
            $parentId = (int) $commentIds[$rootIdx];
            for ($level = 2; $level <= $depth; $level++) {
                $isLatestTail = ($rootIdx === 4 && $level === $depth);
                $timestamp = $isLatestTail ? $now : $start + $sequence * 15;
                $author = self::TEST_AUTHORS[($rootIdx + $level) % count(self::TEST_AUTHORS)];
                $content = $isLatestTail
                    ? sprintf('最新回复：第 %d 层嵌套 → 测试评论 #%d。', $level, $rootIdx + 1)
                    : sprintf('第 %d 层嵌套回复 → 测试评论 #%d。', $level, $rootIdx + 1);
                $childId = self::insertTestComment(
                    $pageId,
                    $parentId,
                    $author,
                    sprintf('test-chain-%d-%d@example.invalid', $rootIdx, $level),
                    $content,
                    $timestamp
                );
                if ($childId) {
                    $nestedCount++;
                    $parentId = $childId;
                    $maxDepth = max($maxDepth, $level);
                    if ($isLatestTail) {
                        $createdLatestId = $childId;
                    }
                }
                $sequence++;
            }
        }

        // 第 5 条的第二个直接子回复：验证「↳ 2」与多分支弹窗。
        if ($hasBase5 && isset($commentIds[4])) {
            $latestReplyTarget = (int) $commentIds[4];
            $siblingId = self::insertTestComment(
                $pageId,
                $latestReplyTarget,
                '南栀',
                self::testEmail(9998),
                '并列回复 → 测试评论 #5（验证多子回复）。',
                $now - 45
            );
            if ($siblingId) {
                $nestedCount++;
            }
        }

        $latestReplyId = $createdLatestId > 0 ? $createdLatestId : $latestReplyId;
        if ($final && $latestReplyId > 0) {
            self::touchLatestComment($latestReplyId);
        }

        return [
            'pageId'            => $pageId,
            'created'           => $created,
            'nested'            => $nestedCount,
            'latestReplyTarget' => $latestReplyTarget,
            'maxDepth'          => $maxDepth,
            'latestReplyId'     => $latestReplyId,
        ];
    }

    /**
     * 插入一条测试评论并打标记。$timestamp 为 UTC 时间戳。
     */
    private static function insertTestComment(
        int $pageId,
        int $parentId,
        string $author,
        string $email,
        string $content,
        int $timestamp
    ): int {
        $gmt = gmdate('Y-m-d H:i:s', $timestamp);
        $commentId = wp_insert_comment([
            'comment_post_ID'      => $pageId,
            'comment_author'       => $author,
            'comment_author_email' => $email,
            'comment_author_url'   => '',
            'comment_content'      => $content,
            'comment_type'         => 'comment',
            'comment_parent'       => $parentId,
            'comment_approved'     => 1,
            'comment_date'         => get_date_from_gmt($gmt, 'Y-m-d H:i:s'),
            'comment_date_gmt'     => $gmt,
        ]);
        if ($commentId) {
            update_comment_meta((int) $commentId, self::COMMENT_META_KEY, '1');
            return (int) $commentId;
        }
        return 0;
    }

    /**
     * 把第 5 条链末端更新为当前时间，保证它仍是全局最新评论。
     */
    private static function touchLatestComment(int $commentId): void {
        if ($commentId <= 0 || !get_comment_meta($commentId, self::COMMENT_META_KEY, true)) {
            return;
        }
        $gmt = gmdate('Y-m-d H:i:s');
        wp_update_comment([
            'comment_ID'       => $commentId,
            'comment_date'     => get_date_from_gmt($gmt, 'Y-m-d H:i:s'),
            'comment_date_gmt' => $gmt,
        ]);
        clean_comment_cache($commentId);
    }

    /**
     * 幂等清理：批量删除所有带 `maltose_pagination_test` 标记的评论；
     * 默认保留测试页，仅当 `$deletePage` 为 true 时同步删除测试页。
     *
     * 走批量 SQL 而不是逐条 wp_delete_comment：629+ 条评论时逐条删除会触发
     * 大量 hook/缓存更新，容易超过网关超时。代价是绕过删除 hook，所以这里
     * 手动清理评论缓存并重算所属文章的 comment_count。
     *
     * 返回 ['comments' => int, 'page' => bool]。
     */
    public static function cleanup(bool $deletePage = false): array {
        global $wpdb;

        $rows = $wpdb->get_results($wpdb->prepare(
            "SELECT c.comment_id, c.comment_post_ID
             FROM {$wpdb->comments} c
             INNER JOIN {$wpdb->commentmeta} m ON m.comment_id = c.comment_id
             WHERE m.meta_key = %s",
            self::COMMENT_META_KEY
        ), ARRAY_A);

        $commentIds = [];
        $postIds = [];
        foreach ($rows ?: [] as $row) {
            $commentId = (int) $row['comment_id'];
            if ($commentId <= 0) {
                continue;
            }
            $commentIds[] = $commentId;
            $postIds[(int) $row['comment_post_ID']] = true;
        }

        $commentIds = array_values(array_unique($commentIds));
        $deletedComments = 0;
        foreach (array_chunk($commentIds, 200) as $chunk) {
            $placeholders = implode(',', array_fill(0, count($chunk), '%d'));
            $wpdb->query($wpdb->prepare(
                "DELETE FROM {$wpdb->commentmeta} WHERE comment_id IN ($placeholders)",
                $chunk
            ));
            $deletedComments += (int) $wpdb->query($wpdb->prepare(
                "DELETE FROM {$wpdb->comments} WHERE comment_id IN ($placeholders)",
                $chunk
            ));
        }

        if ($commentIds) {
            // 批量 SQL 不触发 wp_delete_comment 的缓存清理；这里补上。
            clean_comment_cache($commentIds);
            // comment_count 不会自动重算，否则页面/GraphQL 仍显示旧评论数。
            foreach (array_keys($postIds) as $postId) {
                if ($postId > 0) {
                    wp_update_comment_count($postId);
                }
            }
        }

        $pageDeleted = false;
        if ($deletePage) {
            $page = get_page_by_path(sanitize_title_for_query(self::PAGE_SLUG), OBJECT, 'page');
            if ($page && self::isTestPage((int) $page->ID)) {
                $pageDeleted = (bool) wp_delete_post((int) $page->ID, true);
            }
        }

        return ['comments' => $deletedComments, 'page' => $pageDeleted];
    }

    /** 测试页状态（供后台 / REST 展示）。 */
    public static function status(): array {
        global $wpdb;
        $page = get_page_by_path(sanitize_title_for_query(self::PAGE_SLUG), OBJECT, 'page');
        $commentCount = (int) $wpdb->get_var($wpdb->prepare(
            "SELECT COUNT(*) FROM {$wpdb->commentmeta} WHERE meta_key = %s",
            self::COMMENT_META_KEY
        ));
        return [
            'pageId'       => $page ? (int) $page->ID : 0,
            'pageUrl'      => $page ? get_permalink((int) $page->ID) : null,
            'hasPage'      => $page !== null,
            'commentCount' => $commentCount,
        ];
    }

    private static function testEmail(int $i): string {
        return sprintf('test-%d@example.invalid', $i);
    }
}

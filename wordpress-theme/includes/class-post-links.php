<?php
/**
 * Maltose — 相邻文章链接 / 归档月份聚合
 *
 * 文章页的上一篇/下一篇目前用 WPGraphQL dateQuery 查询，成本约 2.5s；这里用
 * 一次 SQL 直接取相邻 post，供 ArticleBundle 在 SSR 阶段输出 SEO 内链。
 * archiveMonths 同理，用 GROUP BY 替代首页全量文章扫描，只给侧栏归档链接。
 */

defined('ABSPATH') || exit;

class MaltosePostLinks {

    /** @var array<int,array{previous:?array,next:?array}> */
    private static $adjacentCache = [];

    /** @var array<int,array<int,array{month:string,count:int}>> */
    private static $archiveCache = [];

    public static function register(): void {
        register_graphql_object_type('MaltoseAdjacentLink', [
            'description' => __('相邻文章的链接信息。', 'maltose'),
            'fields'      => [
                'title' => ['type' => 'String', 'description' => __('文章标题。', 'maltose')],
                'uri'   => ['type' => 'String', 'description' => __('文章 URI。', 'maltose')],
                'date'  => ['type' => 'String', 'description' => __('发布时间（ISO8601）。', 'maltose')],
            ],
        ]);

        register_graphql_object_type('MaltoseAdjacentLinks', [
            'description' => __('上一篇/下一篇。', 'maltose'),
            'fields'      => [
                'previous' => ['type' => 'MaltoseAdjacentLink'],
                'next'     => ['type' => 'MaltoseAdjacentLink'],
            ],
        ]);

        foreach (['Post', 'Page', 'Moment'] as $type) {
            register_graphql_field($type, 'adjacentLinks', [
                'type'        => 'MaltoseAdjacentLinks',
                'description' => __('按发布时间排序的上一篇/下一篇（仅 title/uri/date）。', 'maltose'),
                'resolve'     => static function ($post) {
                    $postId = (int) ($post->databaseId ?? 0);
                    if (!$postId) {
                        return null;
                    }
                    return self::adjacentFor($postId);
                },
            ]);
        }

        register_graphql_object_type('MaltoseArchiveMonth', [
            'description' => __('归档月份与文章数。', 'maltose'),
            'fields'      => [
                'month' => ['type' => 'String', 'description' => __('YYYY-MM。', 'maltose')],
                'count' => ['type' => 'Int', 'description' => __('该月已发布文章数。', 'maltose')],
            ],
        ]);

        register_graphql_field('RootQuery', 'archiveMonths', [
            'type'        => ['list_of' => 'MaltoseArchiveMonth'],
            'description' => __('已发布文章的月份归档（倒序）。', 'maltose'),
            'resolve'     => static function () {
                global $wpdb;
                $cacheKey = 0;
                if (isset(self::$archiveCache[$cacheKey])) {
                    return self::$archiveCache[$cacheKey];
                }
                $rows = $wpdb->get_results(
                    "SELECT DATE_FORMAT(post_date, '%Y-%m') AS month, COUNT(*) AS cnt
                     FROM {$wpdb->posts}
                     WHERE post_type = 'post' AND post_status = 'publish'
                     GROUP BY month
                     ORDER BY month DESC",
                    ARRAY_A
                );
                $items = [];
                foreach ($rows ?: [] as $row) {
                    $items[] = [
                        'month' => (string) $row['month'],
                        'count' => (int) $row['cnt'],
                    ];
                }
                self::$archiveCache[$cacheKey] = $items;
                return $items;
            },
        ]);
    }

    /**
     * @return array{previous:?array,next:?array}
     */
    private static function adjacentFor(int $postId): array {
        if (isset(self::$adjacentCache[$postId])) {
            return self::$adjacentCache[$postId];
        }
        $post = get_post($postId);
        if (!$post) {
            return ['previous' => null, 'next' => null];
        }
        global $wpdb;
        $previous = $wpdb->get_row($wpdb->prepare(
            "SELECT ID, post_title, post_date FROM {$wpdb->posts}
             WHERE post_type = %s AND post_status = 'publish'
               AND post_date < %s AND ID <> %d
             ORDER BY post_date DESC LIMIT 1",
            $post->post_type,
            $post->post_date,
            $postId
        ), ARRAY_A);
        $next = $wpdb->get_row($wpdb->prepare(
            "SELECT ID, post_title, post_date FROM {$wpdb->posts}
             WHERE post_type = %s AND post_status = 'publish'
               AND post_date > %s AND ID <> %d
             ORDER BY post_date ASC LIMIT 1",
            $post->post_type,
            $post->post_date,
            $postId
        ), ARRAY_A);

        $map = static function (?array $row): ?array {
            if (!$row) {
                return null;
            }
            return [
                'title' => (string) $row['post_title'],
                'uri'   => (string) get_permalink((int) $row['ID']),
                'date'  => (string) get_post_time('c', true, (int) $row['ID']),
            ];
        };

        $result = ['previous' => $map($previous), 'next' => $map($next)];
        self::$adjacentCache[$postId] = $result;
        return $result;
    }
}

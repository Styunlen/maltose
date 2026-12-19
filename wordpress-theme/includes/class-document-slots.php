<?php
/**
 * Maltose — document slots (ADR-0067).
 *
 * One capture renders WordPress' real front-end lifecycle
 * (head → body_open → the_content → footer) inside the template enhancement
 * output buffer, so CSS that WordPress hoists into the head at the end of the
 * request (`wp_hoist_late_printed_styles`) is included. Astro consumes
 * head/body-open/footer verbatim; the article body still comes from GraphQL
 * blocks.
 *
 * Transports are front-end requests (not REST), because plugins and core gate
 * on-demand block assets on `wp_is_rest_endpoint()`:
 *   - `?maltose_document=<postId>` for a specific post/page
 *   - `?maltose_document_uri=1` for the current URI (archives/home/search)
 */

defined('ABSPATH') || exit;

class MaltoseDocumentSlots {

    const CACHE_TTL = 5 * MINUTE_IN_SECONDS;
    const PIPELINE_VERSION = 'doc_v2';

    public static function canRead(): bool {
        $timestamp = (string) ($_SERVER['HTTP_X_MALTOSE_TIMESTAMP'] ?? '');
        $signature = (string) ($_SERVER['HTTP_X_MALTOSE_SIGNATURE'] ?? '');
        if ('' === $timestamp || '' === $signature) {
            return false;
        }
        $secret = (string) get_option('maltose_secret_key', '');
        if ('' === $secret) {
            return false;
        }
        if (abs(time() - (int) $timestamp) > 60) {
            return false;
        }
        return hash_equals(hash('sha256', $secret . $timestamp), $signature);
    }

    /** `template_redirect` handler for both document-slot transports. */
    public static function maybeServeDocument(): void {
        $postId = isset($_GET['maltose_document']) ? (int) $_GET['maltose_document'] : 0;
        $byUri = isset($_GET['maltose_document_uri']);
        if ($postId <= 0 && !$byUri) {
            return;
        }
        if (!self::canRead()) {
            status_header(403);
            header('Content-Type: application/json; charset=utf-8');
            echo wp_json_encode(['error' => 'forbidden']);
            exit;
        }
        $payload = $postId > 0 ? self::forPost($postId) : self::forUri();
        status_header(null === $payload ? 404 : 200);
        header('Content-Type: application/json; charset=utf-8');
        header('Cache-Control: private, no-store');
        header('X-Robots-Tag: noindex');
        echo wp_json_encode($payload);
        exit;
    }

    public static function forPost(int $postId): ?array {
        $post = $postId > 0 ? get_post($postId) : null;
        if (!$post) {
            return null;
        }
        // Attachments use post_status=inherit; MediaItem pages pass their
        // attachment id through the postId transport.
        $isPublished = 'publish' === $post->post_status;
        $isAttachment = 'attachment' === $post->post_type && 'inherit' === $post->post_status;
        if (!$isPublished && !$isAttachment) {
            return null;
        }

        $cacheKey = 'maltose_document_slots_' . self::PIPELINE_VERSION . '_' . $postId . '_'
            . MaltoseVersionToken::cacheVersion() . '_'
            . md5((string) $post->post_modified_gmt);
        $cached = get_transient($cacheKey);
        if (is_array($cached)) {
            return $cached;
        }

        $payload = self::capturePost($post);
        set_transient($cacheKey, $payload, self::CACHE_TTL);
        return $payload;
    }

    public static function forUri(): ?array {
        $requestUri = (string) ($_SERVER['REQUEST_URI'] ?? '/');
        $path = (string) parse_url($requestUri, PHP_URL_PATH);
        $queryString = (string) parse_url($requestUri, PHP_URL_QUERY);
        $query = [];
        if ('' !== $queryString) {
            parse_str($queryString, $query);
        }
        unset($query['maltose_document'], $query['maltose_document_uri'], $query['_'], $query['styleMode']);
        ksort($query);
        $cleanUri = $path . ('' !== http_build_query($query) ? '?' . http_build_query($query) : '');

        $queried = get_queried_object();
        $modified = $queried instanceof WP_Post ? (string) $queried->post_modified_gmt : '';
        $cacheKey = 'maltose_document_slots_uri_' . self::PIPELINE_VERSION . '_'
            . MaltoseVersionToken::cacheVersion() . '_' . md5($cleanUri);
        $cached = get_transient($cacheKey);
        if (is_array($cached)) {
            return $cached;
        }

        $payload = self::captureUri($modified);
        set_transient($cacheKey, $payload, self::CACHE_TTL);
        return $payload;
    }

    /**
     * Capture one published post in a synthetic singular request. The post is
     * put in the main-query slot before `wp_head()` so conditional enqueues
     * (`has_block()`, post meta, plugins) behave like a real front-end request.
     */
    private static function capturePost(WP_Post $post): array {
        $previousQuery = $GLOBALS['wp_query'] ?? null;
        $previousTheQuery = $GLOBALS['wp_the_query'] ?? null;
        $previousPost = $GLOBALS['post'] ?? null;
        $serverBackup = [];
        foreach (['HTTP_ACCEPT', 'CONTENT_TYPE', 'HTTP_CONTENT_TYPE'] as $key) {
            $serverBackup[$key] = $_SERVER[$key] ?? null;
        }
        $_SERVER['HTTP_ACCEPT'] = 'text/html';
        unset($_SERVER['CONTENT_TYPE'], $_SERVER['HTTP_CONTENT_TYPE']);

        $query = new WP_Query([
            'p' => $post->ID,
            'post_type' => $post->post_type,
            'post_status' => 'attachment' === $post->post_type ? 'inherit' : 'publish',
            'posts_per_page' => 1,
            'no_found_rows' => true,
        ]);
        $GLOBALS['wp_query'] = $query;
        $GLOBALS['wp_the_query'] = $query;
        $query->the_post();

        try {
            return self::renderDocument(
                (string) $post->post_modified_gmt,
                $post,
                static function (): void {
                    ob_start();
                    the_content();
                    ob_end_clean();
                }
            );
        } finally {
            wp_reset_postdata();
            if (null !== $previousQuery) {
                $GLOBALS['wp_query'] = $previousQuery;
            }
            if (null !== $previousTheQuery) {
                $GLOBALS['wp_the_query'] = $previousTheQuery;
            }
            if (null !== $previousPost) {
                $GLOBALS['post'] = $previousPost;
            }
            foreach ($serverBackup as $key => $value) {
                if (null === $value) {
                    unset($_SERVER[$key]);
                } else {
                    $_SERVER[$key] = $value;
                }
            }
        }
    }

    /**
     * Capture the current front-end URI with its real main query. Archives and
     * the home loop are rendered (and discarded) so block/plugin enqueues that
     * happen inside the loop reach the footer capture.
     */
    private static function captureUri(string $modified): array {
        $queried = get_queried_object();
        $post = $queried instanceof WP_Post ? $queried : null;

        return self::renderDocument(
            $modified,
            $post,
            static function (): void {
                if (is_singular()) {
                    if (have_posts()) {
                        the_post();
                    }
                    ob_start();
                    the_content();
                    ob_end_clean();
                    wp_reset_postdata();
                    return;
                }
                while (have_posts()) {
                    the_post();
                    ob_start();
                    the_content();
                    ob_end_clean();
                }
                wp_reset_postdata();
            }
        );
    }

    /**
     * Render a minimal complete document and let WordPress finalize it.
     *
     * `wp_start_template_enhancement_output_buffer()` is what a classic theme
     * request uses before including its template; the finalize callback runs
     * `wp_template_enhancement_output_buffer`, where
     * `wp_hoist_late_printed_styles()` moves block CSS enqueued while rendering
     * the content back into the head.
     *
     * @param callable():void $renderContent Renders (and discards) the content.
     */
    private static function renderDocument(
        string $modified,
        ?WP_Post $post,
        callable $renderContent
    ): array {
        $obLevel = ob_get_level();
        // Outer capture. The template enhancement buffer must be finalized
        // with `ob_end_flush()`; `ob_get_clean()` ends it with the CLEAN flag,
        // and `wp_finalize_template_enhancement_output_buffer()` deliberately
        // skips CLEAN, so hoisted block CSS would be lost.
        ob_start();
        $started = function_exists('wp_start_template_enhancement_output_buffer')
            && wp_start_template_enhancement_output_buffer();
        if (!$started) {
            // Older WordPress, or a site that opted out of the enhancement
            // buffer: install the same hooks and apply the filter manually.
            do_action('wp_template_enhancement_output_buffer_started');
        }

        $bodyClasses = array_values(array_unique(array_map('strval', (array) get_body_class())));
        $bodyClassAttr = implode(' ', array_map('esc_attr', $bodyClasses));
        $html = '';

        try {
            header('Content-Type: text/html; charset=UTF-8');
            echo '<!doctype html><html ' . get_language_attributes() . '><head>';
            wp_head();
            echo '</head><body class="' . $bodyClassAttr . '">';
            echo '<!--maltose:body-open-->';
            wp_body_open();
            echo '<!--maltose:content-->';
            $renderContent();
            echo '<!--maltose:footer-->';
            wp_footer();
            echo '</body></html>';

            // Close any buffer a plugin left open inside the enhancement
            // buffer (outer + enhancement = $obLevel + 2), then flush the
            // enhancement buffer into the outer capture so its finalize filter
            // runs.
            while (ob_get_level() > $obLevel + 2) {
                ob_end_clean();
            }
            if ($started) {
                ob_end_flush();
            }
            $html = (string) ob_get_clean();
            if (!$started) {
                $html = (string) apply_filters('wp_template_enhancement_output_buffer', $html, $html);
            }
        } finally {
            while (ob_get_level() > $obLevel) {
                ob_end_clean();
            }
        }

        $headHtml = '';
        if (preg_match('#<head\b[^>]*>(.*?)</head>#is', $html, $matches)) {
            $headHtml = (string) $matches[1];
        }
        $bodyOpenHtml = '';
        if (preg_match('#<body\b[^>]*>(.*?)<!--maltose:content-->#is', $html, $matches)) {
            $bodyOpenHtml = (string) $matches[1];
        }
        $bodyOpenHtml = str_replace('<!--maltose:body-open-->', '', $bodyOpenHtml);
        $footerHtml = '';
        if (preg_match('#<!--maltose:footer-->(.*?)</body>#is', $html, $matches)) {
            $footerHtml = (string) $matches[1];
        }

        return [
            'cacheVersion' => MaltoseVersionToken::cacheVersion(),
            'modified' => $modified,
            'document' => [
                'head' => self::headTags($headHtml),
                'bodyClasses' => $bodyClasses,
                'bodyOpenHtml' => trim($bodyOpenHtml),
                'footerHtml' => trim($footerHtml),
            ],
            'shortcodesHtml' => $post instanceof WP_Post ? self::shortcodesHtml($post) : [],
            'headPolicy' => MaltoseDocumentPolicy::get()['head'],
            'contentFilters' => [
                'perBlockSafe' => MaltoseContentFilters::PER_BLOCK_SAFE,
                'documentLevel' => [],
            ],
        ];
    }

    /**
     * Parse the finalized head into mergeable tag records. Astro needs keys to
     * decide ownership without shipping a DOM parser to the client.
     *
     * @return array<int, array{key:string, kind:string, source:string, html:string}>
     */
    private static function headTags(string $html): array {
        $html = trim($html);
        if ('' === $html) {
            return [];
        }
        $doc = new DOMDocument();
        $previous = libxml_use_internal_errors(true);
        $doc->loadHTML(
            '<!doctype html><html><head><meta charset="utf-8">' . $html . '</head></html>',
            LIBXML_HTML_NOIMPLIED | LIBXML_HTML_NODEFDTD
        );
        libxml_clear_errors();
        libxml_use_internal_errors($previous);

        $head = $doc->getElementsByTagName('head')->item(0);
        if (!$head) {
            return [];
        }
        $themePrefixes = array_values(array_filter([
            get_template_directory_uri(),
            get_stylesheet_directory_uri(),
        ]));
        $pluginPrefix = content_url('/plugins');
        $corePrefix = includes_url();

        $out = [];
        foreach ($head->childNodes as $node) {
            if (!$node instanceof DOMElement) {
                continue;
            }
            $tag = strtolower($node->nodeName);
            $outer = (string) $doc->saveHTML($node);
            if ('' === trim($outer)) {
                continue;
            }

            $url = '';
            if ('link' === $tag) {
                $url = (string) $node->getAttribute('href');
            } elseif ('script' === $tag) {
                $url = (string) $node->getAttribute('src');
            }
            $source = 'inline';
            if ('' !== $url) {
                if (preg_match('#^//#', $url)) {
                    $url = (is_ssl() ? 'https:' : 'http:') . $url;
                }
                $isTheme = false;
                foreach ($themePrefixes as $prefix) {
                    if ('' !== $prefix && str_starts_with($url, $prefix)) {
                        $isTheme = true;
                        break;
                    }
                }
                if ($isTheme) {
                    $source = 'theme';
                } elseif (str_starts_with($url, $pluginPrefix)) {
                    $source = 'plugin';
                } elseif (str_starts_with($url, $corePrefix)) {
                    $source = 'core';
                } else {
                    $source = 'external';
                }
            }

            $key = 'tag:' . $tag . ':' . sha1($outer);
            if ('title' === $tag) {
                $key = 'title';
            } elseif ('meta' === $tag) {
                $name = strtolower((string) (
                    $node->hasAttribute('charset')
                        ? 'charset'
                        : ($node->getAttribute('name')
                            ?: $node->getAttribute('property')
                            ?: $node->getAttribute('http-equiv'))
                ));
                $key = 'meta:' . ('' !== $name ? $name : 'unknown');
            } elseif ('link' === $tag) {
                $rel = strtolower((string) $node->getAttribute('rel'));
                $href = (string) $node->getAttribute('href');
                $key = 'canonical' === $rel ? 'canonical' : 'link:' . $rel . ':' . $href;
            } elseif ('script' === $tag) {
                $src = (string) $node->getAttribute('src');
                $id = (string) $node->getAttribute('id');
                $key = '' !== $src
                    ? 'script:' . $src
                    : ('' !== $id ? 'script-id:' . $id : 'inline:script:' . sha1($outer));
            }

            $out[] = [
                'key' => $key,
                'kind' => $tag,
                'source' => $source,
                'html' => $outer,
            ];
        }
        return $out;
    }

    /**
     * Map standalone shortcode blocks to their rendered HTML, keyed by the
     * same stable clientId the GraphQL block tree uses.
     */
    private static function shortcodesHtml(WP_Post $post): array {
        $flat = [];
        $walk = static function (array $blocks) use (&$walk, &$flat): void {
            foreach ($blocks as $block) {
                if (!empty($block['blockName'])) {
                    $flat[] = $block;
                }
                if (!empty($block['innerBlocks'])) {
                    $walk($block['innerBlocks']);
                }
            }
        };
        $walk(parse_blocks($post->post_content));

        MaltoseBlockReference::resetStableClientIdSequence();
        $out = [];
        foreach ($flat as $block) {
            $html = trim((string) ($block['innerHTML'] ?? ''));
            if ('' === $html || !preg_match('/^\s*\[[^\]]+\]\s*$/', $html)) {
                continue;
            }
            // NextGEN returns a placeholder during do_shortcode_tag and swaps
            // it in a later the_content filter; by now a second call yields the
            // full gallery HTML.
            $output = do_shortcode($html);
            if (false !== strpos($output, '_placeholder')) {
                $output = do_shortcode($html);
            }
            if (false !== strpos($output, '_placeholder')) {
                $output = (string) apply_filters('the_content', $output);
            }
            if ('' === trim($output)) {
                continue;
            }
            $clientId = (string) ($block['attrs']['clientId'] ?? '');
            if ('' === $clientId) {
                $clientId = MaltoseBlockReference::stableClientId($block);
            }
            if ('' !== $clientId) {
                $out[$clientId] = (string) $output;
            }
        }
        return $out;
    }
}

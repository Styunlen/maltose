<?php
/**
 * Document-shell slots for the Astro front end (ADR-0067).
 *
 * Runs a real singular main query, captures head/body/footer structure and
 * footer-localized inline configs, but never returns the article body. The
 * body stays on the GraphQL block renderer. Shortcode-only blocks are returned
 * as a small clientId-keyed map because the discarded the_content() output
 * cannot feed the block renderer.
 */

defined('ABSPATH') || exit;

class MaltoseDocumentSlots {

    const CACHE_TTL = 5 * MINUTE_IN_SECONDS;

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

    public static function listForPost(WP_REST_Request $request): WP_REST_Response {
        $payload = self::forPost((int) $request->get_param('postId'));
        return null === $payload
            ? new WP_REST_Response(['error' => 'post not found'], 404)
            : rest_ensure_response($payload);
    }

    public static function forPost(int $postId): ?array {
        $post = $postId > 0 ? get_post($postId) : null;
        if (!$post || 'publish' !== $post->post_status) {
            return null;
        }

        $cacheKey = 'maltose_document_slots_' . $postId . '_'
            . MaltoseVersionToken::cacheVersion() . '_'
            . md5((string) $post->post_modified_gmt);
        $cached = get_transient($cacheKey);
        if (is_array($cached)) {
            return $cached;
        }

        $payload = self::capture($post);
        set_transient($cacheKey, $payload, self::CACHE_TTL);
        return $payload;
    }

    /**
     * Execute the front-end lifecycle in order:
     * head → body_open → the_content (discarded) → footer.
     */
    private static function capture(WP_Post $post): array {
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
            'post_status' => 'publish',
            'posts_per_page' => 1,
            'no_found_rows' => true,
        ]);
        $GLOBALS['wp_query'] = $query;
        $GLOBALS['wp_the_query'] = $query;
        $query->the_post();

        $obLevel = ob_get_level();
        $headHtml = '';
        $bodyOpenHtml = '';
        $footerHtml = '';
        $bodyClasses = [];
        $inlineScripts = [];
        $shortcodesHtml = [];

        try {
            ob_start();
            wp_head();
            $headHtml = (string) ob_get_clean();

            ob_start();
            wp_body_open();
            $bodyOpenHtml = (string) ob_get_clean();

            // Execute but discard: enqueues and shortcode side effects matter,
            // the HTML is rendered by GraphQL blocks.
            ob_start();
            the_content();
            ob_end_clean();

            ob_start();
            wp_footer();
            $footerHtml = (string) ob_get_clean();

            $bodyClasses = array_values(array_unique(array_map('strval', (array) get_body_class())));
            $inlineScripts = self::inlineScripts();
            $shortcodesHtml = self::shortcodesHtml($post);
        } finally {
            while (ob_get_level() > $obLevel) {
                ob_end_clean();
            }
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

        return [
            'cacheVersion' => MaltoseVersionToken::cacheVersion(),
            'modified' => (string) $post->post_modified_gmt,
            'document' => [
                'head' => self::headTags($headHtml),
                'bodyClasses' => $bodyClasses,
                'bodyOpenHtml' => $bodyOpenHtml,
                'footerHtml' => $footerHtml,
            ],
            'shortcodesHtml' => $shortcodesHtml,
            'inlineScripts' => $inlineScripts,
            // Head ownership is stored now and consumed by the head-policy
            // phase; raw head/footer are already captured above.
            'headPolicy' => MaltoseDocumentPolicy::get()['head'],
            'contentFilters' => [
                'perBlockSafe' => MaltoseContentFilters::PER_BLOCK_SAFE,
                'documentLevel' => [],
            ],
        ];
    }

    /**
     * Front-end head capture for the default wordpressHead CSS mode. Runs
     * wp_head() in a real front-end request (REST_REQUEST false) and returns
     * styles and stylesheet links as well.
     */
    public static function frontendHead(int $postId): ?array {
        $post = $postId > 0 ? get_post($postId) : null;
        if (!$post || 'publish' !== $post->post_status) {
            return null;
        }
        $cacheKey = 'maltose_frontend_head_' . $postId . '_'
            . MaltoseVersionToken::cacheVersion() . '_'
            . md5((string) $post->post_modified_gmt);
        $cached = get_transient($cacheKey);
        if (is_array($cached)) {
            return $cached;
        }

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
            'post_status' => 'publish',
            'posts_per_page' => 1,
            'no_found_rows' => true,
        ]);
        $GLOBALS['wp_query'] = $query;
        $GLOBALS['wp_the_query'] = $query;
        $query->the_post();
        $headHtml = '';
        $obLevel = ob_get_level();
        try {
            ob_start();
            wp_head();
            $headHtml = (string) ob_get_clean();
        } finally {
            while (ob_get_level() > $obLevel) {
                ob_end_clean();
            }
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

        $payload = [
            'cacheVersion' => MaltoseVersionToken::cacheVersion(),
            'modified' => (string) $post->post_modified_gmt,
            'head' => self::headTags($headHtml, true),
            'headPolicy' => MaltoseDocumentPolicy::get()['head'],
        ];
        set_transient($cacheKey, $payload, self::CACHE_TTL);
        return $payload;
    }

    /**
     * Front-end head capture for the current request URI (archives, home,
     * search, singular). Uses the already-resolved main query; theme/plugin
     * head output is therefore exactly what WordPress would print.
     */
    public static function frontendHeadUri(): ?array {
        $requestUri = (string) ($_SERVER['REQUEST_URI'] ?? '/');
        $path = (string) parse_url($requestUri, PHP_URL_PATH);
        $queryString = (string) parse_url($requestUri, PHP_URL_QUERY);
        $query = [];
        if ('' !== $queryString) {
            parse_str($queryString, $query);
        }
        unset($query['maltose_head_uri'], $query['_'], $query['styleMode']);
        ksort($query);
        $cleanUri = $path . ('' !== http_build_query($query) ? '?' . http_build_query($query) : '');
        $cacheKey = 'maltose_frontend_head_uri_' . MaltoseVersionToken::cacheVersion()
            . '_' . md5($cleanUri);
        $cached = get_transient($cacheKey);
        if (is_array($cached)) {
            return $cached;
        }

        $obLevel = ob_get_level();
        $headHtml = '';
        try {
            ob_start();
            wp_head();
            $headHtml = (string) ob_get_clean();
        } finally {
            while (ob_get_level() > $obLevel) {
                ob_end_clean();
            }
        }

        $queried = get_queried_object();
        $modified = $queried instanceof WP_Post ? (string) $queried->post_modified_gmt : '';
        $payload = [
            'cacheVersion' => MaltoseVersionToken::cacheVersion(),
            'modified' => $modified,
            'head' => self::headTags($headHtml, true),
            'headPolicy' => MaltoseDocumentPolicy::get()['head'],
        ];
        set_transient($cacheKey, $payload, self::CACHE_TTL);
        return $payload;
    }

    /** `template_redirect` handler for `?maltose_head_uri=1`. */
    public static function maybeServeFrontendHeadUri(): void {
        if (!isset($_GET['maltose_head_uri'])) {
            return;
        }
        if (!self::canRead()) {
            status_header(403);
            header('Content-Type: application/json; charset=utf-8');
            echo wp_json_encode(['error' => 'forbidden']);
            exit;
        }
        $payload = self::frontendHeadUri();
        status_header(null === $payload ? 404 : 200);
        header('Content-Type: application/json; charset=utf-8');
        header('Cache-Control: private, no-store');
        header('X-Robots-Tag: noindex');
        echo wp_json_encode($payload);
        exit;
    }

    /** `template_redirect` handler for `?maltose_head=<id>`. */
    public static function maybeServeFrontendHead(): void {
        $postId = isset($_GET['maltose_head']) ? (int) $_GET['maltose_head'] : 0;
        if ($postId <= 0) {
            return;
        }
        if (!self::canRead()) {
            status_header(403);
            header('Content-Type: application/json; charset=utf-8');
            echo wp_json_encode(['error' => 'forbidden']);
            exit;
        }
        $payload = self::frontendHead($postId);
        status_header(null === $payload ? 404 : 200);
        header('Content-Type: application/json; charset=utf-8');
        header('Cache-Control: private, no-store');
        header('X-Robots-Tag: noindex');
        echo wp_json_encode($payload);
        exit;
    }

    /**
     * Parse wp_head() output into mergeable tag records. Astro needs keys to
     * decide plugin-first/astro-first ownership without shipping a DOM parser
     * to the client.
     *
     * @return array<int, array{key:string, kind:string, source:string, html:string}>
     */
    private static function headTags(string $html, bool $includeStyles = false): array {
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

            if ('style' === $tag && !$includeStyles) {
                // Astro owns the CSS layer; block/global CSS travels through
                // the asset bridge, and theme CSS must not leak in.
                continue;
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
            if ('link' === $tag && 'core' === $source && !$includeStyles) {
                // Core block styles are delivered per block by Astro.
                continue;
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

    /**
     * Footer-localized inline scripts (`wp_localize_script` data and
     * `wp_add_inline_script` before/after) for plugin handles.
     *
     * Theme assets are excluded by src prefix; the slots consumer additionally
     * filters to handles the block pipeline actually injects.
     */
    private static function inlineScripts(): array {
        $registry = wp_scripts();
        $themePrefixes = array_values(array_filter([
            get_template_directory_uri(),
            get_stylesheet_directory_uri(),
        ]));
        $out = [];
        $seen = [];
        foreach ((array) $registry->queue as $handle) {
            $handle = (string) $handle;
            if ('' === $handle || 0 === strpos($handle, 'wp-block-')) {
                continue;
            }
            $item = $registry->query($handle, 'registered');
            if (!$item) {
                continue;
            }
            $src = (string) ($item->src ?? '');
            if ('' !== $src) {
                if (0 !== strpos($src, 'http://') && 0 !== strpos($src, 'https://')) {
                    $src = home_url('/' . ltrim($src, '/'));
                }
                $isTheme = false;
                foreach ($themePrefixes as $prefix) {
                    if ('' !== $prefix && 0 === strpos($src, $prefix)) {
                        $isTheme = true;
                        break;
                    }
                }
                if ($isTheme) {
                    continue;
                }
            }

            $entries = [];
            $data = $registry->get_data($handle, 'data');
            if (is_string($data) && '' !== trim($data)) {
                $entries[] = ['position' => 'data', 'code' => $data];
            }
            foreach (['before', 'after'] as $position) {
                $snippets = $registry->get_data($handle, $position);
                if (!is_array($snippets)) {
                    continue;
                }
                foreach ($snippets as $code) {
                    if (is_string($code) && '' !== trim($code)) {
                        $entries[] = ['position' => $position, 'code' => $code];
                    }
                }
            }
            foreach ($entries as $entry) {
                $key = $handle . '|' . $entry['position'] . '|' . $entry['code'];
                if (isset($seen[$key])) {
                    continue;
                }
                $seen[$key] = true;
                $out[] = [
                    'handle' => $handle,
                    'position' => $entry['position'],
                    'code' => $entry['code'],
                ];
            }
        }
        return $out;
    }
}

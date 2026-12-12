<?php
/**
 * Maltose — block asset bridge service (ADR-0065).
 *
 * Single implementation of "what assets does WordPress actually load?" for the
 * headless front-end. Keeping it out of the REST controller matters because the
 * work is not transport-shaped:
 *
 *   - it reads the block registry and the enqueue queues;
 *   - it runs WordPress' own render pipeline (`do_blocks` / `render_block`);
 *   - it temporarily pretends to be a front-end request (`$_SERVER`), because
 *     plugins such as Kadence emit simplified markup inside a JSON request.
 *
 * Transports (REST now, GraphQL or `wp eval` later) only parse arguments and
 * adapt the payload; this class is the one place that touches WP internals.
 */

defined('ABSPATH') || exit;

class MaltoseBlockAssets {

    /** Response cache window; assets change on plugin/theme updates. */
    const CACHE_TTL = 5 * MINUTE_IN_SECONDS;

    /**
     * Every registered block type (core + theme + plugins).
     * `dynamic` mirrors WP_Block_Type::is_dynamic(): a render_callback exists,
     * so the front-end must not expect saved innerHTML for it.
     */
    public static function registeredBlockTypes(): array {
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
        return $out;
    }

    /**
     * Resolve the stylesheet/script URLs a set of blocks needs.
     *
     * This is the piece that makes unknown plugin blocks look right: the
     * plugin registers `style` in block.json, WP stores the handle, and we
     * resolve it to a real URL without the plugin knowing we exist.
     *
     * @param string[] $names Registered block names (`core/verse`, …).
     * @param bool     $includeGlobal Opt back in to `wp-block-library`.
     */
    public static function assetsForBlocks(array $names, bool $includeGlobal = false): array {
        $registry = WP_Block_Type_Registry::get_instance();

        // Core styles are already handled by the front-end theme; only the
        // per-block handles (usually plugin-provided) are resolved here.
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

        return [
            // Opaque cache token (ADR-0067); raw versions stay admin-only.
            'cacheVersion' => MaltoseVersionToken::cacheVersion(),
            'styles'  => self::resolveAssetHandles(array_keys($styleHandles), 'styles', $includeGlobal),
            'scripts' => self::resolveAssetHandles(array_keys($scriptHandles), 'scripts'),
        ];
    }

    /**
     * Assets WordPress would enqueue for one published post.
     *
     * Many plugins (Kadence, Stackable, …) do not declare `style`/`viewScript`
     * in block.json; they enqueue conditionally while rendering. The only way
     * to see those assets from a headless client is to run WordPress' own
     * pipeline for the post and read the queue afterwards:
     *   - `do_blocks()` triggers render-time `wp_enqueue_*` calls;
     *   - `wp_enqueue_scripts` covers plugins that use `has_block()` there.
     * Active-theme assets are filtered out — the classic theme bundle must not
     * leak into the headless front-end.
     *
     * @return array|null Null when the post does not exist or is not public.
     */
    public static function assetsForPost(int $postId): ?array {
        $post = $postId > 0 ? get_post($postId) : null;
        if (!$post || 'publish' !== $post->post_status) {
            return null;
        }

        $cacheKey = self::cacheKey($postId, (string) $post->post_modified_gmt);
        $cached = get_transient($cacheKey);
        if (is_array($cached)) {
            return $cached;
        }

        $payload = self::capturePostAssets($post);
        set_transient($cacheKey, $payload, self::CACHE_TTL);

        return $payload;
    }

    /**
     * The actual pipeline run. Callers must go through `assetsForPost()` so the
     * front-end context and the cache are applied exactly once.
     */
    private static function capturePostAssets(WP_Post $post): array {
        $previousPost = $GLOBALS['post'] ?? null;
        $previousQuery = $GLOBALS['wp_query'] ?? null;
        $previousTheQuery = $GLOBALS['wp_the_query'] ?? null;
        // Plugins such as NextGEN skip front-end enqueues inside a JSON REST
        // request (`wp_is_json_request()`). Simulate a normal HTML request for
        // the capture, then restore the server globals.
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
        $GLOBALS['post'] = $post;
        setup_postdata($post);

        try {
            // Discard the markup; only the enqueue side effects matter.
            do_blocks($post->post_content);
            // Blocks do not run shortcodes; the front end does. NextGEN and
            // similar plugins enqueue their assets from the shortcode.
            do_shortcode($post->post_content);
            do_action('wp_enqueue_scripts');
        } finally {
            // A plugin throwing mid-render must not leave postdata behind.
            wp_reset_postdata();
            if (null !== $previousPost) {
                $GLOBALS['post'] = $previousPost;
            }
            if (null !== $previousQuery) {
                $GLOBALS['wp_query'] = $previousQuery;
            }
            if (null !== $previousTheQuery) {
                $GLOBALS['wp_the_query'] = $previousTheQuery;
            }
            foreach ($serverBackup as $key => $value) {
                if (null === $value) {
                    unset($_SERVER[$key]);
                } else {
                    $_SERVER[$key] = $value;
                }
            }
        }

        $themePrefixes = array_values(array_filter([
            get_template_directory_uri(),
            get_stylesheet_directory_uri(),
        ]));

        $styles = array_values(array_filter(
            self::resolveQueuedAssets((array) wp_styles()->queue, 'styles', $themePrefixes),
            [self::class, 'isPluginAsset'],
        ));
        $scripts = array_values(array_filter(
            self::resolveQueuedAssets((array) wp_scripts()->queue, 'scripts', $themePrefixes),
            [self::class, 'isPluginAsset'],
        ));

        // Inline scripts (`wp_localize_script` data, `wp_add_inline_script`)
        // never become files. Kadence's video popup reads its `plyr` config
        // from a localized `kadence_pro_video_pop` variable printed before the
        // init script, so the URL list alone is not enough.
        $inlineScripts = self::resolveInlineScripts(array_column($scripts, 'handle'));

        // `wp_add_inline_style()` output (Kadence global variables, per-block
        // overrides) never becomes a file, so capture it separately.
        // Inline-only handles (no file, just `wp_add_inline_style`) never show
        // up in the resolved list, so read the raw queue.
        $inlineStyles = [];
        $styleRegistry = wp_styles();
        foreach ((array) $styleRegistry->queue as $handle) {
            $after = $styleRegistry->get_data((string) $handle, 'after');
            if (is_array($after) && $after) {
                $inlineStyles[] = [
                    'handle' => (string) $handle,
                    'css' => implode("\n", $after),
                ];
            }
        }

        return [
            'cacheVersion' => MaltoseVersionToken::cacheVersion(),
            'modified' => (string) $post->post_modified_gmt,
            'styles' => $styles,
            'scripts' => $scripts,
            'inlineStyles' => $inlineStyles,
            'inlineScripts' => $inlineScripts,
        ];
    }

    /**
     * Inline scripts attached to queued handles, in WordPress print order:
     * localized `data` first, then `before`, then the external tag, then
     * `after` (`WP_Scripts::do_item()`).
     *
     * @param string[] $handles Resolved plugin script handles (dependency order
     *                          already applied by resolveAssetHandles()).
     * @return array<int, array{handle: string, position: string, code: string}>
     */
    private static function resolveInlineScripts(array $handles): array {
        $registry = wp_scripts();
        $out = [];
        $seen = [];
        foreach ($handles as $handle) {
            $handle = (string) $handle;
            if ('' === $handle || !self::isPluginHandle($handle)) {
                continue;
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

    /**
     * Front-end asset capture for the Astro server.
     *
     * The REST endpoint cannot see plugins that bail out under
     * `REST_REQUEST` (NextGEN skips enqueues there). This endpoint runs from
     * `template_redirect`, i.e. a real front-end request, and uses a separate
     * cache key so a REST-shaped payload can never mask the front-end one.
     */
    public static function frontendAssetsForPost(int $postId): ?array {
        $post = $postId > 0 ? get_post($postId) : null;
        if (!$post || 'publish' !== $post->post_status) {
            return null;
        }
        $cacheKey = self::cacheKey($postId, (string) $post->post_modified_gmt) . '_fe';
        $cached = get_transient($cacheKey);
        if (is_array($cached)) {
            return $cached;
        }
        $payload = self::capturePostAssets($post);
        set_transient($cacheKey, $payload, self::CACHE_TTL);
        return $payload;
    }

    /** `template_redirect` handler for `?maltose_post_assets=<id>`. */
    public static function maybeServeFrontendAssets(): void {
        $postId = isset($_GET['maltose_post_assets'])
            ? (int) $_GET['maltose_post_assets']
            : 0;
        if ($postId <= 0) {
            return;
        }
        if (!class_exists('MaltoseDocumentSlots') || !MaltoseDocumentSlots::canRead()) {
            status_header(403);
            header('Content-Type: application/json; charset=utf-8');
            echo wp_json_encode(['error' => 'forbidden']);
            exit;
        }
        $payload = self::frontendAssetsForPost($postId);
        status_header(null === $payload ? 404 : 200);
        header('Content-Type: application/json; charset=utf-8');
        header('Cache-Control: private, no-store');
        header('X-Robots-Tag: noindex');
        echo wp_json_encode($payload);
        exit;
    }

    /**
     * Core block styles are already delivered per block (block-assets) and the
     * global core handles assume a block theme wrapper. Keep only the
     * plugin-provided assets this service exists to discover.
     */
    public static function isPluginAsset(array $asset): bool {
        return self::isPluginHandle((string) ($asset['handle'] ?? ''));
    }

    private static function isPluginHandle(string $handle): bool {
        if (0 === strpos($handle, 'wp-block-')) {
            return false;
        }
        return !in_array($handle, [
            'wp-block-library',
            'wp-block-library-theme',
            'classic-theme-styles',
            'global-styles',
            'wp-img-auto-sizes-contain',
        ], true);
    }

    /**
     * Resolve a queue of handles, dropping anything served by the active theme.
     */
    private static function resolveQueuedAssets(array $handles, string $kind, array $excludePrefixes): array {
        $resolved = self::resolveAssetHandles($handles, $kind, true);
        if (!$excludePrefixes) {
            return $resolved;
        }
        return array_values(array_filter($resolved, static function (array $asset) use ($excludePrefixes): bool {
            foreach ($excludePrefixes as $prefix) {
                if ('' !== $prefix && 0 === strpos($asset['src'], $prefix)) {
                    return false;
                }
            }
            return true;
        }));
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
        $out = [];

        // Depth-first, post-order: a dependency is emitted before the handle
        // that depends on it. BFS would invert that and break classic scripts
        // (styles are order-tolerant, scripts are not).
        $visit = function (string $handle) use (&$visit, &$seen, &$out, $registry, $ignored, $allowGlobal): void {
            if ('' === $handle || isset($seen[$handle])) {
                return;
            }
            // Mark before recursing so a dependency cycle cannot loop.
            $seen[$handle] = true;
            if (!$allowGlobal && in_array($handle, $ignored, true)) {
                return;
            }
            $item = $registry->query($handle, 'registered');
            if (!$item) {
                return;
            }
            foreach ((array) ($item->deps ?? []) as $dep) {
                $visit((string) $dep);
            }
            $src = (string) ($item->src ?? '');
            if ('' === $src) {
                return;
            }
            if (0 !== strpos($src, 'http://') && 0 !== strpos($src, 'https://')) {
                $src = home_url('/' . ltrim($src, '/'));
            }
            $type = isset($item->extra['type']) ? (string) $item->extra['type'] : '';
            $out[] = [
                'handle'  => $handle,
                'src'     => $src,
                'version' => (string) ($item->ver ?? ''),
                'type'    => $type,
            ];
        };

        foreach ($handles as $handle) {
            $visit((string) $handle);
        }
        return $out;
    }

    private static function cacheKey(int $postId, string $modified): string {
        // A content edit changes the per-instance CSS and inline config, so the
        // modified timestamp is part of the key (no stale 5-minute window).
        // The opaque version token also invalidates on WP/theme/plugin updates.
        return 'maltose_post_assets_' . $postId . '_'
            . MaltoseVersionToken::cacheVersion() . '_' . md5($modified);
    }
}

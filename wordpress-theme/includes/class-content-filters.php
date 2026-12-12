<?php
/**
 * Content-filter inventory for the document-slots compatibility policy
 * (ADR-0067).
 *
 * There is no reliable way to infer "per-block safe" from a callback name, so
 * the list is a policy table: known safe callbacks, known ignored core
 * callbacks, and everything else defaults to document-level/unsupported.
 */

defined('ABSPATH') || exit;

class MaltoseContentFilters {

    /** Filters that only transform the fragment passed to them. */
    const PER_BLOCK_SAFE = [
        'do_shortcode',
        'wp_filter_content_tags',
        'wp_replace_insecure_home_url',
    ];

    /** Core filters already owned by the Astro renderer. */
    const IGNORED = [
        'do_blocks',
        'wptexturize',
        'convert_smilies',
        'convert_chars',
        'wpautop',
        'shortcode_unautop',
    ];

    /**
     * @return array<int, array{
     *   id: string, callback: string, source: array, priority: int,
     *   acceptedArgs: int, classification: string, status: string,
     *   component: ?string, issue: ?string
     * }>
     */
    public static function manifest(): array {
        $hook = $GLOBALS['wp_filter']['the_content'] ?? null;
        if (!$hook instanceof WP_Hook) {
            return [];
        }
        $policy = MaltoseDocumentPolicy::get();
        $override = (array) ($policy['contentFilters']['documentLevel'] ?? []);
        $plugins = MaltoseVersionToken::plugins();

        $out = [];
        foreach ($hook->callbacks as $priority => $callbacks) {
            foreach ((array) $callbacks as $entry) {
                $meta = self::describe($entry['function'] ?? null);
                if (null === $meta) {
                    continue;
                }
                $name = $meta['function'];
                $classification = 'document_level';
                $status = 'unsupported';
                if (in_array($name, self::PER_BLOCK_SAFE, true)) {
                    $classification = 'per_block';
                    $status = 'supported';
                } elseif (in_array($name, self::IGNORED, true)) {
                    $classification = 'ignored';
                    $status = 'ignored';
                }

                $policyEntry = (array) ($override[$meta['id']] ?? []);
                if (isset($policyEntry['status'])) {
                    $status = (string) $policyEntry['status'];
                }
                if ($classification === 'document_level'
                    && in_array($status, ['supported'], true)
                    && empty($policyEntry['component'])) {
                    // A document-level filter cannot be "supported" without an
                    // explicit component; keep the admin honest.
                    $status = 'unsupported';
                }

                $out[] = [
                    'id' => $meta['id'],
                    'callback' => $meta['display'],
                    'source' => self::source($meta['file'], $plugins),
                    'priority' => (int) $priority,
                    'acceptedArgs' => (int) ($entry['accepted_args'] ?? 1),
                    'classification' => $classification,
                    'status' => $status,
                    'component' => isset($policyEntry['component']) ? (string) $policyEntry['component'] : null,
                    'issue' => isset($policyEntry['issue']) ? (string) $policyEntry['issue'] : null,
                ];
            }
        }
        usort($out, static function (array $a, array $b): int {
            return [$a['priority'], $a['id']] <=> [$b['priority'], $b['id']];
        });
        return $out;
    }

    /**
     * @return array{id:string, function:string, display:string, file:string}|null
     */
    private static function describe($cb): ?array {
        if (is_string($cb) && str_contains($cb, '::')) {
            [$class, $method] = explode('::', $cb, 2);
            $ref = new ReflectionMethod($class, $method);
            $display = $class . '::' . $method;
            $id = 'class:' . $display;
        } elseif (is_string($cb)) {
            $ref = new ReflectionFunction($cb);
            $display = $cb;
            $id = 'function:' . $cb;
        } elseif (is_array($cb)) {
            $ref = new ReflectionMethod($cb[0], $cb[1]);
            $class = is_object($cb[0]) ? get_class($cb[0]) : (string) $cb[0];
            $display = $class . '::' . $cb[1];
            $id = 'class:' . $display;
        } elseif ($cb instanceof Closure) {
            $ref = new ReflectionFunction($cb);
            $file = wp_normalize_path((string) $ref->getFileName());
            $display = 'Closure@' . basename($file) . ':' . $ref->getStartLine();
            $id = 'closure:' . sha1($file . ':' . $ref->getStartLine() . ':' . $ref->getEndLine());
        } elseif (is_object($cb) && is_callable($cb)) {
            $ref = new ReflectionMethod($cb, '__invoke');
            $display = get_class($cb) . '::__invoke';
            $id = 'class:' . $display;
        } else {
            return null;
        }

        return [
            'id' => $id,
            'function' => $ref->getName(),
            'display' => $display,
            'file' => wp_normalize_path((string) $ref->getFileName()),
        ];
    }

    private static function source(string $file, array $plugins): array {
        $pluginDir = wp_normalize_path(WP_PLUGIN_DIR) . '/';
        $muDir = wp_normalize_path(WPMU_PLUGIN_DIR) . '/';
        $themeDir = wp_normalize_path(get_stylesheet_directory()) . '/';
        $templateDir = wp_normalize_path(get_template_directory()) . '/';
        $coreDir = wp_normalize_path(ABSPATH . WPINC) . '/';

        if (str_starts_with($file, $coreDir)) {
            return ['type' => 'core'];
        }
        if (str_starts_with($file, $themeDir) || str_starts_with($file, $templateDir)) {
            return ['type' => 'theme'];
        }
        if (str_starts_with($file, $pluginDir) || str_starts_with($file, $muDir)) {
            $base = str_starts_with($file, $muDir) ? $muDir : $pluginDir;
            $relative = substr($file, strlen($base));
            $slug = explode('/', $relative)[0] ?? '';
            $version = '';
            $name = $slug;
            foreach ($plugins as $plugin) {
                if (str_starts_with((string) $plugin['file'], $slug . '/')) {
                    $version = (string) $plugin['version'];
                    $name = (string) $plugin['name'];
                    break;
                }
            }
            return [
                'type' => 'plugin',
                'slug' => $slug,
                'name' => $name,
                'version' => $version,
            ];
        }
        return ['type' => 'unknown'];
    }
}

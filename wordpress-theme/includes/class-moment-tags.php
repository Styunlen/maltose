<?php
/**
 * Maltose — Moment tags: bottom hashtag parser, editor-panel sync + migration.
 *
 * `moment_tag` is a dedicated taxonomy for `moment` (never `post_tag`). The
 * editor taxonomy panel and trailing `#tags` in the post body are kept in sync
 * without rewriting the body: snapshots saved in post meta let us detect which
 * side changed since the last save.
 */

defined('ABSPATH') || exit;

class MaltoseMomentTags {

    const TAXONOMY = 'moment_tag';
    const META_CONTENT_SNAPSHOT = '_maltose_moment_tag_content_snapshot';
    const META_TERMS_SNAPSHOT = '_maltose_moment_tag_terms_snapshot';

    /** Re-entrancy guard for wp_set_object_terms inside the sync handler. */
    private static $syncing = false;

    public static function init(): void {
        add_action('wp_after_insert_post', [self::class, 'onAfterInsertPost'], 20, 4);
    }

    /**
     * @param int          $postId
     * @param WP_Post      $post
     * @param bool         $update
     * @param WP_Post|null $postBefore
     */
    public static function onAfterInsertPost($postId, $post = null, $update = false, $postBefore = null): void {
        unset($update, $postBefore);
        if (self::$syncing) {
            return;
        }
        if (defined('DOING_AUTOSAVE') && DOING_AUTOSAVE) {
            return;
        }
        $post = $post instanceof WP_Post ? $post : get_post((int) $postId);
        if (!$post instanceof WP_Post || $post->post_type !== MaltoseMoments::POST_TYPE) {
            return;
        }
        if (wp_is_post_revision($post->ID) || wp_is_post_autosave($post->ID)) {
            return;
        }
        if (in_array((string) $post->post_status, ['auto-draft', 'inherit', 'trash'], true)) {
            return;
        }
        self::syncPost($post);
    }

    /**
     * Extract the trailing consecutive `#tag` segment from rendered/raw content.
     * Returns unique display names in appearance order (case-insensitive dedupe).
     * Never mutates the content.
     *
     * @return string[]
     */
    public static function parseTrailingTags(string $content): array {
        $text = self::visibleText($content);
        if ($text === '') {
            return [];
        }
        // `\s` includes newlines; tags must be preceded by start/whitespace.
        // Allowed token characters: Unicode letters/numbers, underscore, hyphen.
        if (!preg_match('/(?:^|\s)((?:#[\p{L}\p{N}_-]+(?:\s+|$))+)\s*$/u', $text, $match)) {
            return [];
        }
        if (!preg_match_all('/#([\p{L}\p{N}_-]+)/u', $match[1], $tokenMatches)) {
            return [];
        }
        $out = [];
        $seen = [];
        foreach ($tokenMatches[1] as $raw) {
            $name = trim((string) $raw);
            if ($name === '') {
                continue;
            }
            $key = self::tagKey($name);
            if (isset($seen[$key])) {
                continue;
            }
            $seen[$key] = true;
            $out[] = $name;
        }
        return $out;
    }

    /**
     * Flatten visible text for suffix parsing, skipping code/link/script/style
     * content and keeping a barrier where excluded content or block structure
     * breaks the trailing hashtag segment.
     */
    private static function visibleText(string $html): string {
        $excluded = ['pre', 'code', 'a', 'script', 'style'];
        $blockTags = [
            'address', 'article', 'aside', 'blockquote', 'div', 'dl', 'dt', 'dd',
            'fieldset', 'figcaption', 'figure', 'footer', 'form', 'h1', 'h2', 'h3',
            'h4', 'h5', 'h6', 'header', 'hr', 'li', 'main', 'nav', 'ol', 'p', 'pre',
            'section', 'table', 'tbody', 'td', 'tfoot', 'th', 'thead', 'tr', 'ul', 'br',
        ];
        $text = '';
        $depth = 0;
        if (!preg_match_all('/<!--.*?-->|<\/?[a-zA-Z][^>]*>|[^<]+/s', $html, $matches)) {
            return '';
        }
        foreach ($matches[0] as $token) {
            if (str_starts_with($token, '<!--')) {
                continue;
            }
            if (str_starts_with($token, '<')) {
                if (!preg_match('/^<\s*(\/?)\s*([a-zA-Z0-9-]+)/', $token, $tagMatch)) {
                    continue;
                }
                $closing = $tagMatch[1] === '/';
                $name = strtolower($tagMatch[2]);
                if (in_array($name, $excluded, true)) {
                    if ($closing) {
                        $depth = max(0, $depth - 1);
                    } else {
                        $depth++;
                    }
                    $text .= "\x1F";
                    continue;
                }
                if ($depth === 0 && in_array($name, $blockTags, true)) {
                    $text .= "\n";
                }
                continue;
            }
            if ($depth > 0) {
                continue;
            }
            $decoded = html_entity_decode($token, ENT_QUOTES | ENT_HTML5, 'UTF-8');
            $decoded = str_replace("\xC2\xA0", ' ', $decoded);
            $text .= $decoded;
        }
        $text = preg_replace('/[\x{00A0}\x{200B}]+/u', ' ', $text) ?? $text;
        $text = preg_replace('/\s+/u', ' ', $text) ?? $text;
        return preg_replace('/^[ \t\r\n]+|[ \t\r\n]+$/u', '', $text) ?? $text;
    }

    private static function tagKey(string $name): string {
        $name = trim($name);
        return function_exists('mb_strtolower') ? mb_strtolower($name, 'UTF-8') : strtolower($name);
    }

    /** @param string[] $tags */
    private static function keySet(array $tags): array {
        $keys = [];
        foreach ($tags as $tag) {
            if (is_scalar($tag)) {
                $key = self::tagKey((string) $tag);
                if ($key !== '') {
                    $keys[$key] = true;
                }
            }
        }
        $keys = array_keys($keys);
        sort($keys, SORT_STRING);
        return $keys;
    }

    /** @param string[] $a @param string[] $b */
    private static function sameTagSet(array $a, array $b): bool {
        return self::keySet($a) === self::keySet($b);
    }

    /** @return string[] */
    private static function readSnapshot(string $metaKey, int $postId): array {
        $raw = get_post_meta($postId, $metaKey, true);
        if (is_array($raw)) {
            return array_values(array_filter(array_map('strval', $raw), static fn($v) => $v !== ''));
        }
        if (is_string($raw) && $raw !== '') {
            $decoded = json_decode($raw, true);
            if (is_array($decoded)) {
                return array_values(array_filter(array_map('strval', $decoded), static fn($v) => $v !== ''));
            }
        }
        return [];
    }

    /** @param string[] $tags */
    private static function writeSnapshot(string $metaKey, int $postId, array $tags): void {
        $value = array_values(array_unique(array_map('strval', $tags)));
        update_post_meta($postId, $metaKey, wp_json_encode($value, JSON_UNESCAPED_UNICODE));
    }

    /** @return string[] */
    private static function termNames(int $postId): array {
        $terms = wp_get_object_terms($postId, self::TAXONOMY, ['fields' => 'names']);
        if (is_wp_error($terms) || !is_array($terms)) {
            return [];
        }
        return array_values(array_filter(array_map(static fn($term) => is_scalar($term) ? (string) $term : '', $terms), static fn($v) => $v !== ''));
    }

    public static function syncPost(WP_Post $post): void {
        $postId = (int) $post->ID;
        $contentTags = self::parseTrailingTags((string) $post->post_content);
        $currentTerms = self::termNames($postId);
        $hasContentSnapshot = metadata_exists('post', $postId, self::META_CONTENT_SNAPSHOT);
        $hasTermsSnapshot = metadata_exists('post', $postId, self::META_TERMS_SNAPSHOT);
        $oldContent = self::readSnapshot(self::META_CONTENT_SNAPSHOT, $postId);
        $oldTerms = self::readSnapshot(self::META_TERMS_SNAPSHOT, $postId);

        $contentChanged = $hasContentSnapshot
            ? !self::sameTagSet($oldContent, $contentTags)
            : ($contentTags !== []);
        $termsChanged = $hasTermsSnapshot
            ? !self::sameTagSet($oldTerms, $currentTerms)
            : ($currentTerms !== []);

        // Content is authoritative when both changed; a panel-only edit keeps
        // the explicit taxonomy selection. The post body is never rewritten.
        if ($contentChanged) {
            self::$syncing = true;
            try {
                $result = wp_set_object_terms($postId, $contentTags, self::TAXONOMY, false);
                if (is_wp_error($result)) {
                    return;
                }
            } finally {
                self::$syncing = false;
            }
            $currentTerms = self::termNames($postId);
        } elseif (!$termsChanged && !$hasContentSnapshot && !$hasTermsSnapshot) {
            // First save without tags: still initialize snapshots.
            $currentTerms = self::termNames($postId);
        }

        self::writeSnapshot(self::META_CONTENT_SNAPSHOT, $postId, $contentTags);
        self::writeSnapshot(self::META_TERMS_SNAPSHOT, $postId, $currentTerms);
    }

    /**
     * Idempotent migration `moment-tags@1`: scan existing moments, parse the
     * trailing hashtag segment, create/assign `moment_tag` terms and store
     * snapshots. Does not rewrite post content and does not flush caches.
     *
     * @return array{moments:int,with_tags:int,updated:int,terms:int}
     */
    public static function migrateExisting(): array {
        $result = ['moments' => 0, 'with_tags' => 0, 'updated' => 0, 'terms' => 0];
        $postIds = get_posts([
            'post_type'      => MaltoseMoments::POST_TYPE,
            'post_status'    => 'any',
            'numberposts'    => -1,
            'fields'         => 'ids',
            'no_found_rows'  => true,
        ]);
        $knownTerms = [];
        foreach (is_array($postIds) ? $postIds : [] as $rawId) {
            $postId = (int) $rawId;
            $post = get_post($postId);
            if (!$post instanceof WP_Post || $post->post_type !== MaltoseMoments::POST_TYPE) {
                continue;
            }
            $result['moments']++;
            $contentTags = self::parseTrailingTags((string) $post->post_content);
            if ($contentTags === []) {
                self::writeSnapshot(self::META_CONTENT_SNAPSHOT, $postId, []);
                self::writeSnapshot(self::META_TERMS_SNAPSHOT, $postId, self::termNames($postId));
                continue;
            }
            $result['with_tags']++;
            $oldContent = self::readSnapshot(self::META_CONTENT_SNAPSHOT, $postId);
            $oldTerms = self::readSnapshot(self::META_TERMS_SNAPSHOT, $postId);
            $currentTerms = self::termNames($postId);
            if (metadata_exists('post', $postId, self::META_CONTENT_SNAPSHOT)
                && metadata_exists('post', $postId, self::META_TERMS_SNAPSHOT)
                && self::sameTagSet($oldContent, $contentTags)
                && self::sameTagSet($oldTerms, $currentTerms)
            ) {
                continue;
            }
            self::$syncing = true;
            try {
                $assigned = wp_set_object_terms($postId, $contentTags, self::TAXONOMY, false);
                if (is_wp_error($assigned)) {
                    continue;
                }
            } finally {
                self::$syncing = false;
            }
            $terms = self::termNames($postId);
            self::writeSnapshot(self::META_CONTENT_SNAPSHOT, $postId, $contentTags);
            self::writeSnapshot(self::META_TERMS_SNAPSHOT, $postId, $terms);
            $result['updated']++;
            foreach ($terms as $termName) {
                $knownTerms[self::tagKey($termName)] = true;
            }
            clean_post_cache($postId);
        }
        $result['terms'] = count($knownTerms);
        return $result;
    }
}

<?php
/**
 * Maltose — 自定义表情包（Reaction Packs）与收藏。
 *
 * Tables:
 *   - wp_maltose_reaction_packs  (id, name, enabled, sort_order)
 *   - wp_maltose_reaction_emojis (id, pack_id, emoji_key unique immutable,
 *     name, keywords, attachment_id, enabled, sort_order)
 *
 * A custom reaction key is always `custom:<emoji_key>`. `emoji_key` is
 * assigned once at creation (user-defined ID normalized lowercase, otherwise
 * the media attachment ID as a string) and never changes, so metadata edits
 * never require migrating reaction/favorite records.
 */

defined('ABSPATH') || exit;

class MaltoseReactionPacks {

    const PACKS_TABLE = 'maltose_reaction_packs';
    const EMOJIS_TABLE = 'maltose_reaction_emojis';
    const SCHEMA_VERSION = '3';
    const SCHEMA_OPTION = 'maltose_reaction_packs_schema';
    const FAVORITES_META = 'maltose_reaction_favorites';
    const MAX_FAVORITES = 100;
    const CUSTOM_PREFIX = 'custom:';
    const LEGACY_PACK_NAME = '自定义';
    const PICKER_SCALE_MIN = 80;
    const PICKER_SCALE_MAX = 400;
    const PICKER_SCALE_DEFAULT = 100;
    const PICKER_SIZE_PX_MIN = 16;
    const PICKER_SIZE_PX_MAX = 200;

    public static function init(): void {
        add_action('graphql_register_types', [self::class, 'registerGraphQL']);
    }

    public static function packsTable(): string {
        global $wpdb;
        return $wpdb->prefix . self::PACKS_TABLE;
    }

    public static function emojisTable(): string {
        global $wpdb;
        return $wpdb->prefix . self::EMOJIS_TABLE;
    }

    public static function now(): string {
        return gmdate('Y-m-d H:i:s');
    }

    public static function tablesExist(): bool {
        static $exists = null;
        if ($exists !== null) {
            return $exists;
        }
        global $wpdb;
        $packs = self::packsTable();
        $emojis = self::emojisTable();
        $exists = $wpdb->get_var($wpdb->prepare('SHOW TABLES LIKE %s', $wpdb->esc_like($packs))) === $packs
            && $wpdb->get_var($wpdb->prepare('SHOW TABLES LIKE %s', $wpdb->esc_like($emojis))) === $emojis;
        return $exists;
    }

    /** Create/upgrade tables + migrate any legacy custom keys (idempotent). */
    public static function install(): array {
        global $wpdb;
        require_once ABSPATH . 'wp-admin/includes/upgrade.php';

        $charset = $wpdb->get_charset_collate();
        $packs = self::packsTable();
        $emojis = self::emojisTable();

        $sqlPacks = "CREATE TABLE {$packs} (
            id bigint(20) unsigned NOT NULL AUTO_INCREMENT,
            name varchar(80) NOT NULL DEFAULT '',
            enabled tinyint(1) NOT NULL DEFAULT 1,
            sort_order int(11) NOT NULL DEFAULT 0,
            picker_scale smallint(5) NOT NULL DEFAULT 100,
            picker_size_px smallint(5) NULL DEFAULT NULL,
            created_at datetime NOT NULL,
            updated_at datetime NOT NULL,
            PRIMARY KEY  (id),
            KEY enabled_sort (enabled, sort_order, id)
        ) {$charset};";

        $sqlEmojis = "CREATE TABLE {$emojis} (
            id bigint(20) unsigned NOT NULL AUTO_INCREMENT,
            pack_id bigint(20) unsigned NOT NULL,
            emoji_key varchar(64) NOT NULL,
            name varchar(80) NOT NULL DEFAULT '',
            keywords varchar(160) NOT NULL DEFAULT '',
            attachment_id bigint(20) unsigned NOT NULL DEFAULT 0,
            enabled tinyint(1) NOT NULL DEFAULT 1,
            sort_order int(11) NOT NULL DEFAULT 0,
            created_at datetime NOT NULL,
            updated_at datetime NOT NULL,
            PRIMARY KEY  (id),
            UNIQUE KEY emoji_key (emoji_key),
            KEY pack_id (pack_id)
        ) {$charset};";

        dbDelta($sqlPacks);
        dbDelta($sqlEmojis);
        update_option(self::SCHEMA_OPTION, self::SCHEMA_VERSION, false);

        $legacy = self::migrateLegacyCustomKeys();

        return [
            'packs' => $packs,
            'emojis' => $emojis,
            'schema' => self::SCHEMA_VERSION,
            'legacy' => $legacy,
        ];
    }

    // ── Read helpers ───────────────────────────────────────────────────────

    public static function urlForAttachment(int $attachmentId): string {
        if ($attachmentId <= 0) {
            return '';
        }
        $url = wp_get_attachment_image_url($attachmentId, 'thumbnail');
        if (!$url) {
            $url = wp_get_attachment_url($attachmentId);
        }
        return $url ? (string) $url : '';
    }

    public static function originalUrlForAttachment(int $attachmentId): string {
        if ($attachmentId <= 0) {
            return '';
        }
        $url = wp_get_attachment_url($attachmentId);
        if (!$url) {
            $url = self::urlForAttachment($attachmentId);
        }
        return $url ? (string) $url : '';
    }

    /** @param array<string,mixed> $row */
    private static function formatEmojiRow(array $row, string $packName = ''): array {
        $key = (string) $row['emoji_key'];
        $attachmentId = (int) ($row['attachment_id'] ?? 0);
        return [
            'id' => (int) $row['id'],
            'packId' => (int) $row['pack_id'],
            'packName' => $packName,
            'key' => self::CUSTOM_PREFIX . $key,
            'emojiKey' => $key,
            'name' => (string) $row['name'],
            'keywords' => (string) $row['keywords'],
            'attachmentId' => $attachmentId,
            'url' => self::urlForAttachment($attachmentId),
            'originalUrl' => self::originalUrlForAttachment($attachmentId),
            'enabled' => (int) $row['enabled'] === 1,
            'sortOrder' => (int) $row['sort_order'],
        ];
    }

    /** @param array<string,mixed> $row */
    private static function formatPackRow(array $row): array {
        return [
            'id' => (int) $row['id'],
            'name' => (string) $row['name'],
            'enabled' => (int) $row['enabled'] === 1,
            'sortOrder' => (int) $row['sort_order'],
            'pickerScale' => self::normalizeStoredPickerScale($row['picker_scale'] ?? self::PICKER_SCALE_DEFAULT),
            'pickerSizePx' => self::normalizeStoredPickerSizePx($row['picker_size_px'] ?? null),
        ];
    }

    /** @param mixed $value */
    private static function normalizeStoredPickerScale($value): int {
        if (!is_numeric($value)) {
            return self::PICKER_SCALE_DEFAULT;
        }
        $scale = (int) round((float) $value);
        return max(self::PICKER_SCALE_MIN, min(self::PICKER_SCALE_MAX, $scale));
    }

    /** @param mixed $value */
    private static function normalizeStoredPickerSizePx($value): ?int {
        if ($value === null || $value === '' || !is_numeric($value)) {
            return null;
        }
        $size = (int) round((float) $value);
        if ($size < self::PICKER_SIZE_PX_MIN || $size > self::PICKER_SIZE_PX_MAX) {
            return null;
        }
        return $size;
    }

    /** @param mixed $value */
    private static function parsePickerScaleInput($value): int|WP_Error {
        if (!is_numeric($value) || (float) $value !== (float) (int) $value) {
            return new WP_Error(
                'invalid_picker_scale',
                '网格缩放需为 80–400 的整数（百分比）',
                ['status' => 400]
            );
        }
        $scale = (int) $value;
        if ($scale < self::PICKER_SCALE_MIN || $scale > self::PICKER_SCALE_MAX) {
            return new WP_Error(
                'invalid_picker_scale',
                '网格缩放需为 80–400 的整数（百分比）',
                ['status' => 400]
            );
        }
        return $scale;
    }

    /**
     * Parse optional fixed pixel size input. `null`/empty clears the override.
     *
     * @param mixed $value
     */
    private static function parsePickerSizePxInput($value): int|null|WP_Error {
        if ($value === null || $value === '') {
            return null;
        }
        if (!is_numeric($value) || (float) $value !== (float) (int) $value) {
            return new WP_Error(
                'invalid_picker_size',
                '表情像素大小需为 16–200 的整数（px），或留空跟随缩放',
                ['status' => 400]
            );
        }
        $size = (int) $value;
        if ($size < self::PICKER_SIZE_PX_MIN || $size > self::PICKER_SIZE_PX_MAX) {
            return new WP_Error(
                'invalid_picker_size',
                '表情像素大小需为 16–200 的整数（px），或留空跟随缩放',
                ['status' => 400]
            );
        }
        return $size;
    }

    public static function getPack(int $id): ?array {
        global $wpdb;
        if ($id <= 0 || !self::tablesExist()) {
            return null;
        }
        $row = $wpdb->get_row(
            $wpdb->prepare('SELECT * FROM ' . self::packsTable() . ' WHERE id = %d LIMIT 1', $id),
            ARRAY_A
        );
        return $row ? self::formatPackRow($row) : null;
    }

    public static function getEmoji(int $id): ?array {
        global $wpdb;
        if ($id <= 0 || !self::tablesExist()) {
            return null;
        }
        $row = $wpdb->get_row(
            $wpdb->prepare('SELECT * FROM ' . self::emojisTable() . ' WHERE id = %d LIMIT 1', $id),
            ARRAY_A
        );
        if (!$row) {
            return null;
        }
        $pack = self::getPack((int) $row['pack_id']);
        return self::formatEmojiRow($row, $pack ? $pack['name'] : '');
    }

    /** @return array<int,array<string,mixed>> */
    public static function listPacks(bool $includeDisabled = false): array {
        global $wpdb;
        if (!self::tablesExist()) {
            return [];
        }
        $packsTable = self::packsTable();
        $emojisTable = self::emojisTable();
        $where = $includeDisabled ? '' : 'WHERE enabled = 1';
        $packRows = $wpdb->get_results(
            "SELECT * FROM {$packsTable} {$where} ORDER BY sort_order ASC, id ASC",
            ARRAY_A
        );
        $packs = [];
        $packNames = [];
        foreach (is_array($packRows) ? $packRows : [] as $row) {
            $pack = self::formatPackRow($row);
            $pack['emojis'] = [];
            $packs[$pack['id']] = $pack;
            $packNames[$pack['id']] = $pack['name'];
        }
        if (!$packs) {
            return [];
        }
        $emojiWhere = $includeDisabled ? '' : 'WHERE enabled = 1';
        $emojiRows = $wpdb->get_results(
            "SELECT * FROM {$emojisTable} {$emojiWhere} ORDER BY pack_id ASC, sort_order ASC, id ASC",
            ARRAY_A
        );
        foreach (is_array($emojiRows) ? $emojiRows : [] as $row) {
            $packId = (int) $row['pack_id'];
            if (!isset($packs[$packId])) {
                continue;
            }
            $packs[$packId]['emojis'][] = self::formatEmojiRow($row, $packNames[$packId] ?? '');
        }
        return array_values($packs);
    }

    public static function findEmojiByKey(string $emojiKey): ?array {
        global $wpdb;
        if ($emojiKey === '' || !self::tablesExist()) {
            return null;
        }
        $row = $wpdb->get_row(
            $wpdb->prepare(
                'SELECT * FROM ' . self::emojisTable() . ' WHERE emoji_key = %s LIMIT 1',
                $emojiKey
            ),
            ARRAY_A
        );
        if (!$row) {
            return null;
        }
        $pack = self::getPack((int) $row['pack_id']);
        return self::formatEmojiRow($row, $pack ? $pack['name'] : '');
    }

    /**
     * @param string[] $emojiKeys
     * @return array<string,array<string,mixed>> emoji_key => meta
     */
    public static function emojiMetaByKeys(array $emojiKeys): array {
        global $wpdb;
        $keys = array_values(array_unique(array_filter(array_map(
            static fn($key) => is_string($key) ? $key : '',
            $emojiKeys
        ))));
        if (!$keys || !self::tablesExist()) {
            return [];
        }
        $placeholders = implode(',', array_fill(0, count($keys), '%s'));
        $rows = $wpdb->get_results(
            $wpdb->prepare(
                'SELECT * FROM ' . self::emojisTable() . " WHERE emoji_key IN ({$placeholders})",
                $keys
            ),
            ARRAY_A
        );
        $out = [];
        foreach (is_array($rows) ? $rows : [] as $row) {
            $key = (string) $row['emoji_key'];
            $attachmentId = (int) $row['attachment_id'];
            $out[$key] = [
                'id' => (int) $row['id'],
                'key' => self::CUSTOM_PREFIX . $key,
                'name' => (string) $row['name'],
                'url' => self::urlForAttachment($attachmentId),
                'originalUrl' => self::originalUrlForAttachment($attachmentId),
                'enabled' => (int) $row['enabled'] === 1,
            ];
        }
        return $out;
    }

    /**
     * Metadata for full reaction keys (`custom:<emoji_key>`) in a batch.
     *
     * @param string[] $reactionKeys
     * @return array<string,array<string,mixed>|null>
     */
    public static function metadataForReactionKeys(array $reactionKeys): array {
        $out = [];
        $suffixes = [];
        foreach ($reactionKeys as $reactionKey) {
            if (!is_string($reactionKey) || !str_starts_with($reactionKey, self::CUSTOM_PREFIX)) {
                continue;
            }
            $suffix = substr($reactionKey, strlen(self::CUSTOM_PREFIX));
            if ($suffix !== '') {
                $suffixes[] = $suffix;
            }
        }
        $meta = self::emojiMetaByKeys($suffixes);
        foreach ($reactionKeys as $reactionKey) {
            if (!is_string($reactionKey) || !str_starts_with($reactionKey, self::CUSTOM_PREFIX)) {
                continue;
            }
            $suffix = substr($reactionKey, strlen(self::CUSTOM_PREFIX));
            $out[$reactionKey] = $meta[$suffix] ?? null;
        }
        return $out;
    }

    public static function isUsableForNewReaction(string $reactionKey): bool {
        global $wpdb;
        if (!str_starts_with($reactionKey, self::CUSTOM_PREFIX) || !self::tablesExist()) {
            return false;
        }
        $emojiKey = substr($reactionKey, strlen(self::CUSTOM_PREFIX));
        if (!preg_match('/^[a-z0-9_-]{1,64}\z/', $emojiKey)) {
            return false;
        }
        $packsTable = self::packsTable();
        $emojisTable = self::emojisTable();
        $row = $wpdb->get_row(
            $wpdb->prepare(
                "SELECT e.enabled AS emoji_enabled, p.enabled AS pack_enabled
                 FROM {$emojisTable} e
                 INNER JOIN {$packsTable} p ON p.id = e.pack_id
                 WHERE e.emoji_key = %s LIMIT 1",
                $emojiKey
            ),
            ARRAY_A
        );
        return (bool) ($row && (int) $row['emoji_enabled'] === 1 && (int) $row['pack_enabled'] === 1);
    }

    /** Human label for reaction notification excerpts. */
    public static function notificationLabel(string $reactionKey): string {
        if (!str_starts_with($reactionKey, self::CUSTOM_PREFIX)) {
            return '';
        }
        $emojiKey = substr($reactionKey, strlen(self::CUSTOM_PREFIX));
        $row = null;
        if (self::tablesExist()) {
            global $wpdb;
            $row = $wpdb->get_row(
                $wpdb->prepare(
                    'SELECT name FROM ' . self::emojisTable() . ' WHERE emoji_key = %s LIMIT 1',
                    $emojiKey
                ),
                ARRAY_A
            );
        }
        $name = $row ? trim((string) $row['name']) : '';
        return $name !== '' ? '[' . $name . ']' : '';
    }

    // ── Admin CRUD ─────────────────────────────────────────────────────────

    public static function createPack(array $data): array|WP_Error {
        global $wpdb;
        if (!self::tablesExist()) {
            return new WP_Error('tables_missing', '反应表情表尚未创建', ['status' => 500]);
        }
        $name = self::sanitizeName((string) ($data['name'] ?? ''));
        if ($name === '') {
            return new WP_Error('invalid_pack_name', '表情包名称不能为空', ['status' => 400]);
        }
        $pickerScale = self::PICKER_SCALE_DEFAULT;
        if (array_key_exists('pickerScale', $data)) {
            $parsedScale = self::parsePickerScaleInput($data['pickerScale']);
            if (is_wp_error($parsedScale)) {
                return $parsedScale;
            }
            $pickerScale = $parsedScale;
        }
        $pickerSizePx = null;
        if (array_key_exists('pickerSizePx', $data)) {
            $parsedSize = self::parsePickerSizePxInput($data['pickerSizePx']);
            if (is_wp_error($parsedSize)) {
                return $parsedSize;
            }
            $pickerSizePx = $parsedSize;
        }
        $now = self::now();
        $row = [
            'name' => $name,
            'enabled' => !array_key_exists('enabled', $data) || !empty($data['enabled']) ? 1 : 0,
            'sort_order' => isset($data['sortOrder']) ? (int) $data['sortOrder'] : 0,
            'picker_scale' => $pickerScale,
            'created_at' => $now,
            'updated_at' => $now,
        ];
        $formats = ['%s', '%d', '%d', '%d', '%s', '%s'];
        if ($pickerSizePx !== null) {
            $row['picker_size_px'] = $pickerSizePx;
            $formats[] = '%d';
        }
        $ok = $wpdb->insert(self::packsTable(), $row, $formats);
        if ($ok === false) {
            return new WP_Error('pack_write_failed', '表情包保存失败', ['status' => 500]);
        }
        $pack = self::getPack((int) $wpdb->insert_id);
        if (!$pack) {
            return new WP_Error('pack_write_failed', '表情包保存失败', ['status' => 500]);
        }
        $pack['emojis'] = [];
        return $pack;
    }

    public static function updatePack(int $id, array $data): array|WP_Error {
        global $wpdb;
        $pack = self::getPack($id);
        if (!$pack) {
            return new WP_Error('pack_not_found', '表情包不存在', ['status' => 404]);
        }
        $fields = [];
        $formats = [];
        if (array_key_exists('name', $data)) {
            $name = self::sanitizeName((string) $data['name']);
            if ($name === '') {
                return new WP_Error('invalid_pack_name', '表情包名称不能为空', ['status' => 400]);
            }
            $fields['name'] = $name;
            $formats[] = '%s';
        }
        if (array_key_exists('enabled', $data)) {
            $fields['enabled'] = !empty($data['enabled']) ? 1 : 0;
            $formats[] = '%d';
        }
        if (array_key_exists('sortOrder', $data)) {
            $fields['sort_order'] = (int) $data['sortOrder'];
            $formats[] = '%d';
        }
        if (array_key_exists('pickerScale', $data)) {
            $parsedScale = self::parsePickerScaleInput($data['pickerScale']);
            if (is_wp_error($parsedScale)) {
                return $parsedScale;
            }
            $fields['picker_scale'] = $parsedScale;
            $formats[] = '%d';
        }
        $clearPickerSizePx = false;
        if (array_key_exists('pickerSizePx', $data)) {
            $parsedSize = self::parsePickerSizePxInput($data['pickerSizePx']);
            if (is_wp_error($parsedSize)) {
                return $parsedSize;
            }
            if ($parsedSize === null) {
                $clearPickerSizePx = true;
            } else {
                $fields['picker_size_px'] = $parsedSize;
                $formats[] = '%d';
            }
        }
        if ($fields) {
            $fields['updated_at'] = self::now();
            $formats[] = '%s';
            $wpdb->update(self::packsTable(), $fields, ['id' => $id], $formats, ['%d']);
        }
        if ($clearPickerSizePx) {
            $wpdb->query(
                $wpdb->prepare(
                    'UPDATE ' . self::packsTable() . ' SET picker_size_px = NULL, updated_at = %s WHERE id = %d',
                    self::now(),
                    $id
                )
            );
        }
        return self::getPackWithEmojis($id);
    }

    public static function deletePack(int $id): bool|WP_Error {
        global $wpdb;
        $pack = self::getPack($id);
        if (!$pack) {
            return new WP_Error('pack_not_found', '表情包不存在', ['status' => 404]);
        }
        $emojiRows = $wpdb->get_results(
            $wpdb->prepare(
                'SELECT id, emoji_key FROM ' . self::emojisTable() . ' WHERE pack_id = %d',
                $id
            ),
            ARRAY_A
        );
        $keys = array_map(
            static fn(array $row): string => self::CUSTOM_PREFIX . (string) $row['emoji_key'],
            is_array($emojiRows) ? $emojiRows : []
        );
        $refs = self::countReactionReferences($keys);
        if ($refs > 0) {
            return new WP_Error(
                'pack_in_use',
                "仍有 {$refs} 条互动使用该表情包中的表情，请先停用表情包而不是删除。",
                ['status' => 409, 'references' => $refs]
            );
        }
        $wpdb->delete(self::emojisTable(), ['pack_id' => $id], ['%d']);
        $wpdb->delete(self::packsTable(), ['id' => $id], ['%d']);
        return true;
    }

    public static function createEmoji(int $packId, array $data): array|WP_Error {
        global $wpdb;
        if (!self::tablesExist()) {
            return new WP_Error('tables_missing', '反应表情表尚未创建', ['status' => 500]);
        }
        $pack = self::getPack($packId);
        if (!$pack) {
            return new WP_Error('pack_not_found', '表情包不存在', ['status' => 404]);
        }
        $name = self::sanitizeName((string) ($data['name'] ?? ''));
        if ($name === '') {
            return new WP_Error('invalid_emoji_name', '表情名称不能为空', ['status' => 400]);
        }
        $attachmentId = (int) ($data['attachmentId'] ?? 0);
        if ($attachmentId <= 0 || !wp_attachment_is_image($attachmentId)) {
            return new WP_Error('invalid_attachment', '请选择有效的图片附件', ['status' => 400]);
        }
        $customId = trim((string) ($data['customId'] ?? ''));
        if ($customId !== '') {
            $customId = strtolower($customId);
            if (!preg_match('/^[a-z][a-z0-9_-]{0,63}\z/', $customId)) {
                return new WP_Error(
                    'invalid_custom_id',
                    '自定义 ID 需以小写字母开头，仅包含小写字母、数字、_ 或 -（最长 64 字符）',
                    ['status' => 400]
                );
            }
            $emojiKey = $customId;
        } else {
            $emojiKey = (string) $attachmentId;
        }
        if (self::findEmojiByKey($emojiKey)) {
            return new WP_Error('emoji_key_exists', '该表情 ID 已存在，请更换自定义 ID', ['status' => 409]);
        }
        $keywords = self::sanitizeKeywords((string) ($data['keywords'] ?? ''));
        $now = self::now();
        $row = [
            'pack_id' => $packId,
            'emoji_key' => $emojiKey,
            'name' => $name,
            'keywords' => $keywords,
            'attachment_id' => $attachmentId,
            'enabled' => !array_key_exists('enabled', $data) || !empty($data['enabled']) ? 1 : 0,
            'sort_order' => isset($data['sortOrder']) ? (int) $data['sortOrder'] : 0,
            'created_at' => $now,
            'updated_at' => $now,
        ];
        $ok = $wpdb->insert(self::emojisTable(), $row, ['%d', '%s', '%s', '%s', '%d', '%d', '%d', '%s', '%s']);
        if ($ok === false) {
            return new WP_Error('emoji_write_failed', '表情保存失败', ['status' => 500]);
        }
        return self::getEmoji((int) $wpdb->insert_id) ?? new WP_Error('emoji_write_failed', '表情保存失败', ['status' => 500]);
    }

    public static function updateEmoji(int $id, array $data): array|WP_Error {
        global $wpdb;
        $existing = self::getEmoji($id);
        if (!$existing) {
            return new WP_Error('emoji_not_found', '表情不存在', ['status' => 404]);
        }
        $fields = [];
        $formats = [];
        if (array_key_exists('customId', $data) && $data['customId'] !== null && $data['customId'] !== '') {
            $customId = strtolower(trim((string) $data['customId']));
            if ($customId !== $existing['emojiKey']) {
                return new WP_Error('emoji_key_immutable', '表情 ID 创建后不可修改', ['status' => 400]);
            }
        }
        if (array_key_exists('packId', $data)) {
            $packId = (int) $data['packId'];
            if (!self::getPack($packId)) {
                return new WP_Error('pack_not_found', '表情包不存在', ['status' => 404]);
            }
            $fields['pack_id'] = $packId;
            $formats[] = '%d';
        }
        if (array_key_exists('name', $data)) {
            $name = self::sanitizeName((string) $data['name']);
            if ($name === '') {
                return new WP_Error('invalid_emoji_name', '表情名称不能为空', ['status' => 400]);
            }
            $fields['name'] = $name;
            $formats[] = '%s';
        }
        if (array_key_exists('keywords', $data)) {
            $fields['keywords'] = self::sanitizeKeywords((string) $data['keywords']);
            $formats[] = '%s';
        }
        if (array_key_exists('attachmentId', $data)) {
            $attachmentId = (int) $data['attachmentId'];
            if ($attachmentId <= 0 || !wp_attachment_is_image($attachmentId)) {
                return new WP_Error('invalid_attachment', '请选择有效的图片附件', ['status' => 400]);
            }
            $fields['attachment_id'] = $attachmentId;
            $formats[] = '%d';
        }
        if (array_key_exists('enabled', $data)) {
            $fields['enabled'] = !empty($data['enabled']) ? 1 : 0;
            $formats[] = '%d';
        }
        if (array_key_exists('sortOrder', $data)) {
            $fields['sort_order'] = (int) $data['sortOrder'];
            $formats[] = '%d';
        }
        if ($fields) {
            $fields['updated_at'] = self::now();
            $formats[] = '%s';
            $wpdb->update(self::emojisTable(), $fields, ['id' => $id], $formats, ['%d']);
        }
        return self::getEmoji($id) ?? new WP_Error('emoji_not_found', '表情不存在', ['status' => 404]);
    }

    public static function deleteEmoji(int $id): bool|WP_Error {
        global $wpdb;
        $existing = self::getEmoji($id);
        if (!$existing) {
            return new WP_Error('emoji_not_found', '表情不存在', ['status' => 404]);
        }
        $refs = self::countReactionReferences([(string) $existing['key']]);
        if ($refs > 0) {
            return new WP_Error(
                'emoji_in_use',
                "仍有 {$refs} 条互动使用该表情，请停用而不是删除。",
                ['status' => 409, 'references' => $refs]
            );
        }
        $wpdb->delete(self::emojisTable(), ['id' => $id], ['%d']);
        return true;
    }

    private static function getPackWithEmojis(int $id): array|WP_Error {
        foreach (self::listPacks(true) as $pack) {
            if ((int) $pack['id'] === $id) {
                return $pack;
            }
        }
        return new WP_Error('pack_not_found', '表情包不存在', ['status' => 404]);
    }

    /** @param string[] $reactionKeys */
    private static function countReactionReferences(array $reactionKeys): int {
        if (!$reactionKeys) {
            return 0;
        }
        global $wpdb;
        $table = MaltoseReactionStore::table();
        $exists = $wpdb->get_var($wpdb->prepare('SHOW TABLES LIKE %s', $wpdb->esc_like($table))) === $table;
        if (!$exists) {
            return 0;
        }
        $placeholders = implode(',', array_fill(0, count($reactionKeys), '%s'));
        return (int) $wpdb->get_var(
            $wpdb->prepare(
                "SELECT COUNT(*) FROM {$table} WHERE reaction_key IN ({$placeholders})",
                $reactionKeys
            )
        );
    }

    private static function sanitizeName(string $name): string {
        $name = sanitize_text_field($name);
        if (function_exists('mb_substr')) {
            return trim(mb_substr($name, 0, 80));
        }
        return trim(substr($name, 0, 80));
    }

    private static function sanitizeKeywords(string $keywords): string {
        $keywords = sanitize_text_field($keywords);
        if (function_exists('mb_substr')) {
            return trim(mb_substr($keywords, 0, 160));
        }
        return trim(substr($keywords, 0, 160));
    }

    // ── Favorites (user meta) ──────────────────────────────────────────────

    public static function isValidFavoriteKey(string $key): bool {
        if ($key === '' || strlen($key) > 120) {
            return false;
        }
        if (preg_match('/[\x00-\x1F\x7F<>]/', $key)) {
            return false;
        }
        if (str_starts_with($key, 'unicode:')) {
            return trim(substr($key, strlen('unicode:'))) !== '';
        }
        if (str_starts_with($key, self::CUSTOM_PREFIX)) {
            $suffix = substr($key, strlen(self::CUSTOM_PREFIX));
            return (bool) preg_match('/^[a-z0-9_-]{1,64}\z/', $suffix);
        }
        return false;
    }

    /** @return string[] */
    public static function favoritesForUser(int $userId): array {
        if ($userId <= 0) {
            return [];
        }
        $raw = get_user_meta($userId, self::FAVORITES_META, true);
        $decoded = is_string($raw) && $raw !== '' ? json_decode($raw, true) : [];
        if (!is_array($decoded)) {
            return [];
        }
        $out = [];
        foreach ($decoded as $key) {
            if (!is_string($key) || !self::isValidFavoriteKey($key)) {
                continue;
            }
            if (!in_array($key, $out, true)) {
                $out[] = $key;
            }
            if (count($out) >= self::MAX_FAVORITES) {
                break;
            }
        }
        return $out;
    }

    /** @return string[]|WP_Error */
    public static function toggleFavorite(int $userId, string $key, bool $favorite): array|WP_Error {
        if ($userId <= 0) {
            return new WP_Error('not_logged_in', '请先登录', ['status' => 401]);
        }
        if (!self::isValidFavoriteKey($key)) {
            return new WP_Error('invalid_favorite', '无效的表情', ['status' => 400]);
        }
        if (str_starts_with($key, self::CUSTOM_PREFIX)) {
            $emojiKey = substr($key, strlen(self::CUSTOM_PREFIX));
            $row = self::findEmojiByKey($emojiKey);
            if (!$row) {
                return new WP_Error('invalid_favorite', '表情不存在', ['status' => 400]);
            }
        }
        $current = self::favoritesForUser($userId);
        if ($favorite) {
            if (!in_array($key, $current, true)) {
                if (count($current) >= self::MAX_FAVORITES) {
                    return new WP_Error('favorites_limit', '收藏已达上限（' . self::MAX_FAVORITES . '）', ['status' => 400]);
                }
                $current[] = $key;
            }
        } else {
            $current = array_values(array_filter(
                $current,
                static fn(string $item): bool => $item !== $key
            ));
        }
        update_user_meta($userId, self::FAVORITES_META, wp_json_encode(array_values($current)));
        return array_values($current);
    }

    // ── Legacy custom-key migration (idempotent) ───────────────────────────

    /**
     * Normalize any pre-existing `custom:<raw>` reaction/favorite rows to the
     * new emoji_key rules. Expected to be a no-op on production (custom keys
     * were rejected before this feature).
     *
     * @return array{keys:int,reactions:int,favorites:int}
     */
    public static function migrateLegacyCustomKeys(): array {
        global $wpdb;
        if (!self::tablesExist()) {
            return ['keys' => 0, 'reactions' => 0, 'favorites' => 0];
        }
        $reactionsTable = MaltoseReactionStore::table();
        $hasReactions = $wpdb->get_var(
            $wpdb->prepare('SHOW TABLES LIKE %s', $wpdb->esc_like($reactionsTable))
        ) === $reactionsTable;
        $legacyKeys = [];
        if ($hasReactions) {
            $rows = $wpdb->get_col(
                "SELECT DISTINCT reaction_key FROM {$reactionsTable} WHERE reaction_key LIKE 'custom:%'"
            );
            foreach (is_array($rows) ? $rows : [] as $reactionKey) {
                $raw = substr((string) $reactionKey, strlen(self::CUSTOM_PREFIX));
                if ($raw !== '') {
                    $legacyKeys[$raw] = true;
                }
            }
        }
        $metaRows = $wpdb->get_results(
            $wpdb->prepare('SELECT user_id, meta_value FROM ' . $wpdb->usermeta . ' WHERE meta_key = %s', self::FAVORITES_META),
            ARRAY_A
        );
        $favoriteUsers = [];
        foreach (is_array($metaRows) ? $metaRows : [] as $metaRow) {
            $decoded = json_decode((string) $metaRow['meta_value'], true);
            if (!is_array($decoded)) {
                continue;
            }
            $hasCustom = false;
            foreach ($decoded as $key) {
                if (is_string($key) && str_starts_with($key, self::CUSTOM_PREFIX)) {
                    $raw = substr($key, strlen(self::CUSTOM_PREFIX));
                    if ($raw !== '') {
                        $legacyKeys[$raw] = true;
                        $hasCustom = true;
                    }
                }
            }
            if ($hasCustom) {
                $favoriteUsers[(int) $metaRow['user_id']] = true;
            }
        }
        if (!$legacyKeys) {
            return ['keys' => 0, 'reactions' => 0, 'favorites' => 0];
        }

        $convertedKeys = 0;
        $movedReactions = 0;
        $movedFavorites = 0;
        foreach (array_keys($legacyKeys) as $raw) {
            $raw = (string) $raw;
            $newKey = self::normalizeLegacyEmojiKey($raw);
            $existing = self::findEmojiByKey($raw);
            if ($existing) {
                $finalKey = (string) $existing['emojiKey'];
            } else {
                $existingNew = self::findEmojiByKey($newKey);
                if ($existingNew) {
                    $finalKey = (string) $existingNew['emojiKey'];
                } else {
                    $attachmentId = 0;
                    if (preg_match('/^[0-9]+\z/', $raw) && wp_attachment_is_image((int) $raw)) {
                        $attachmentId = (int) $raw;
                    }
                    $packId = self::legacyPackId();
                    $name = $attachmentId > 0
                        ? self::sanitizeName((string) get_the_title($attachmentId))
                        : '';
                    if ($name === '') {
                        $name = $attachmentId > 0
                            ? self::sanitizeName((string) get_post_meta($attachmentId, '_wp_attachment_image_alt', true))
                            : '';
                    }
                    if ($name === '') {
                        $name = '自定义表情';
                    }
                    $now = self::now();
                    $wpdb->insert(
                        self::emojisTable(),
                        [
                            'pack_id' => $packId,
                            'emoji_key' => $newKey,
                            'name' => $name,
                            'keywords' => '',
                            'attachment_id' => $attachmentId,
                            'enabled' => 1,
                            'sort_order' => 0,
                            'created_at' => $now,
                            'updated_at' => $now,
                        ],
                        ['%d', '%s', '%s', '%s', '%d', '%d', '%d', '%s', '%s']
                    );
                    $finalKey = $newKey;
                }
            }
            if ($finalKey === $raw) {
                continue;
            }
            $oldFull = self::CUSTOM_PREFIX . $raw;
            $newFull = self::CUSTOM_PREFIX . $finalKey;
            $convertedKeys++;
            if ($hasReactions) {
                $rows = $wpdb->get_results(
                    $wpdb->prepare(
                        "SELECT id, object_type, object_id, actor_key, weight, source
                         FROM {$reactionsTable} WHERE reaction_key = %s",
                        $oldFull
                    ),
                    ARRAY_A
                );
                foreach (is_array($rows) ? $rows : [] as $row) {
                    $existingId = $wpdb->get_var(
                        $wpdb->prepare(
                            "SELECT id FROM {$reactionsTable}
                             WHERE object_type = %s AND object_id = %d AND actor_key = %s AND reaction_key = %s
                             LIMIT 1",
                            (string) $row['object_type'],
                            (int) $row['object_id'],
                            (string) $row['actor_key'],
                            $newFull
                        )
                    );
                    if ($existingId !== null) {
                        $wpdb->query(
                            $wpdb->prepare(
                                "UPDATE {$reactionsTable}
                                 SET weight = weight + %d, updated_at = %s
                                 WHERE id = %d",
                                (int) $row['weight'],
                                self::now(),
                                (int) $existingId
                            )
                        );
                        $wpdb->delete($reactionsTable, ['id' => (int) $row['id']], ['%d']);
                    } else {
                        $wpdb->update(
                            $reactionsTable,
                            ['reaction_key' => $newFull, 'updated_at' => self::now()],
                            ['id' => (int) $row['id']],
                            ['%s', '%s'],
                            ['%d']
                        );
                    }
                    $movedReactions++;
                }
            }
            foreach (array_keys($favoriteUsers) as $userId) {
                $userId = (int) $userId;
                $favorites = self::favoritesForUser($userId);
                $changed = false;
                foreach ($favorites as $index => $favKey) {
                    if ($favKey === $oldFull) {
                        $favorites[$index] = $newFull;
                        $changed = true;
                    }
                }
                if ($changed) {
                    $favorites = array_values(array_unique($favorites));
                    update_user_meta($userId, self::FAVORITES_META, wp_json_encode($favorites));
                    $movedFavorites++;
                }
            }
        }
        return [
            'keys' => $convertedKeys,
            'reactions' => $movedReactions,
            'favorites' => $movedFavorites,
        ];
    }

    private static function normalizeLegacyEmojiKey(string $raw): string {
        if (preg_match('/^[0-9]+\z/', $raw) && wp_attachment_is_image((int) $raw)) {
            return (string) ((int) $raw);
        }
        $key = strtolower($raw);
        $key = preg_replace('/[^a-z0-9_-]+/', '-', $key) ?? '';
        $key = trim($key, '-');
        $key = substr($key, 0, 64);
        if ($key === '' || !preg_match('/^[a-z]/', $key)) {
            $key = substr('e-' . $key, 0, 64);
        }
        if (!preg_match('/^[a-z][a-z0-9_-]{0,63}\z/', $key)) {
            $key = 'legacy-' . substr(md5($raw), 0, 8);
        }
        return $key;
    }

    private static function legacyPackId(): int {
        global $wpdb;
        $table = self::packsTable();
        $id = $wpdb->get_var(
            $wpdb->prepare("SELECT id FROM {$table} WHERE name = %s ORDER BY id ASC LIMIT 1", self::LEGACY_PACK_NAME)
        );
        if ($id !== null) {
            return (int) $id;
        }
        $now = self::now();
        $wpdb->insert(
            $table,
            [
                'name' => self::LEGACY_PACK_NAME,
                'enabled' => 1,
                'sort_order' => 0,
                'created_at' => $now,
                'updated_at' => $now,
            ],
            ['%s', '%d', '%d', '%s', '%s']
        );
        return (int) $wpdb->insert_id;
    }

    // ── GraphQL ────────────────────────────────────────────────────────────

    public static function registerGraphQL(): void {
        if (!function_exists('register_graphql_object_type')) {
            return;
        }

        register_graphql_object_type('MaltoseReactionCustomEmoji', [
            'description' => __('自定义表情的最小渲染元数据。', 'maltose'),
            'fields'      => [
                'id'          => ['type' => 'Int'],
                'key'         => ['type' => 'String'],
                'name'        => ['type' => 'String'],
                'url'         => ['type' => 'String'],
                'originalUrl' => ['type' => 'String'],
                'enabled'     => ['type' => 'Boolean'],
            ],
        ]);

        register_graphql_object_type('MaltoseReactionEmoji', [
            'description' => __('自定义反应表情。', 'maltose'),
            'fields'      => [
                'id'         => ['type' => 'Int'],
                'packId'     => ['type' => 'Int'],
                'packName'   => ['type' => 'String'],
                'key'        => ['type' => 'String'],
                'emojiKey'   => ['type' => 'String'],
                'name'       => ['type' => 'String'],
                'keywords'    => ['type' => 'String'],
                'url'         => ['type' => 'String'],
                'originalUrl' => ['type' => 'String'],
                'enabled'     => ['type' => 'Boolean'],
                'sortOrder'  => ['type' => 'Int'],
            ],
        ]);

        register_graphql_object_type('MaltoseReactionPack', [
            'description' => __('自定义反应表情包。', 'maltose'),
            'fields'      => [
                'id'          => ['type' => 'Int'],
                'name'        => ['type' => 'String'],
                'enabled'     => ['type' => 'Boolean'],
                'sortOrder'   => ['type' => 'Int'],
                'pickerScale'  => ['type' => 'Int'],
                'pickerSizePx' => ['type' => 'Int'],
                'emojis'       => ['type' => ['list_of' => 'MaltoseReactionEmoji']],
            ],
        ]);

        register_graphql_field('RootQuery', 'reactionEmojiPacks', [
            'type'        => ['list_of' => 'MaltoseReactionPack'],
            'description' => __('启用的自定义反应表情包与表情（仅启用项）。', 'maltose'),
            'resolve'     => static function (): array {
                return self::listPacks(false);
            },
        ]);

        register_graphql_field('User', 'maltoseReactionFavorites', [
            'type'        => ['list_of' => 'String'],
            'description' => __('当前用户收藏的反应 key 列表（仅 viewer 本人）。', 'maltose'),
            'resolve'     => static function ($user): array {
                $current = get_current_user_id();
                $databaseId = is_object($user) && isset($user->databaseId) ? (int) $user->databaseId : 0;
                if ($current <= 0 || $databaseId !== $current) {
                    return [];
                }
                return self::favoritesForUser($current);
            },
        ]);

        register_graphql_mutation('toggleMaltoseReactionFavorite', [
            'inputFields' => [
                'key'      => ['type' => ['non_null' => 'String']],
                'favorite' => ['type' => ['non_null' => 'Boolean']],
            ],
            'outputFields' => [
                'favorites' => ['type' => ['list_of' => 'String']],
                'error'     => ['type' => 'String'],
            ],
            'mutateAndGetPayload' => static function (array $input): array {
                $userId = get_current_user_id();
                if ($userId <= 0) {
                    return ['favorites' => null, 'error' => '请先登录'];
                }
                $result = self::toggleFavorite(
                    $userId,
                    (string) ($input['key'] ?? ''),
                    (bool) ($input['favorite'] ?? false)
                );
                if (is_wp_error($result)) {
                    return ['favorites' => null, 'error' => $result->get_error_message()];
                }
                return ['favorites' => $result, 'error' => null];
            },
        ]);
    }
}

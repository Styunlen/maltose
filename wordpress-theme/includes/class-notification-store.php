<?php
/**
 * Maltose — comment notification storage.
 *
 * Two tables:
 *   - `maltose_comment_subscriptions` — one row per subscriber (registered user
 *     or email-only guest) × post, with two email toggles. In-site delivery is
 *     not stored here; it is always on for registered users.
 *   - `maltose_notifications` — in-site messages and the email queue source.
 *
 * All timestamps are UTC (`gmdate`). The store never returns emails through a
 * public API; callers decide what is safe to expose.
 */

defined('ABSPATH') || exit;

class MaltoseNotificationStore {

    const SUBSCRIPTIONS_TABLE = 'maltose_comment_subscriptions';
    const NOTIFICATIONS_TABLE = 'maltose_notifications';
    const SCHEMA_VERSION = '3';
    const EMAIL_COOLDOWN = 300;

    public static function subscriptionsTable(): string {
        global $wpdb;
        return $wpdb->prefix . self::SUBSCRIPTIONS_TABLE;
    }

    public static function notificationsTable(): string {
        global $wpdb;
        return $wpdb->prefix . self::NOTIFICATIONS_TABLE;
    }

    /** Create/upgrade both tables (idempotent, registered as a migration). */
    public static function install(): array {
        global $wpdb;
        require_once ABSPATH . 'wp-admin/includes/upgrade.php';

        $charset = $wpdb->get_charset_collate();
        $subs = self::subscriptionsTable();
        $notifications = self::notificationsTable();
        $hadNotifications = $wpdb->get_var(
            $wpdb->prepare('SHOW TABLES LIKE %s', $wpdb->esc_like($notifications))
        ) === $notifications;

        $sqlSubs = "CREATE TABLE {$subs} (
            id bigint(20) unsigned NOT NULL AUTO_INCREMENT,
            subscriber_key varchar(80) NOT NULL,
            user_id bigint(20) unsigned NOT NULL DEFAULT 0,
            email varchar(190) NOT NULL DEFAULT '',
            email_hash char(64) NOT NULL DEFAULT '',
            post_id bigint(20) unsigned NOT NULL,
            email_reply tinyint(1) NOT NULL DEFAULT 1,
            email_post tinyint(1) NOT NULL DEFAULT 1,
            created_at datetime NOT NULL,
            updated_at datetime NOT NULL,
            PRIMARY KEY  (id),
            UNIQUE KEY subscriber_post (subscriber_key, post_id),
            KEY post_id (post_id),
            KEY user_id (user_id),
            KEY email_hash (email_hash)
        ) {$charset};";

        $sqlNotifications = "CREATE TABLE {$notifications} (
            id bigint(20) unsigned NOT NULL AUTO_INCREMENT,
            user_id bigint(20) unsigned NOT NULL DEFAULT 0,
            subscriber_key varchar(80) NOT NULL,
            dedup_key varchar(100) NOT NULL DEFAULT '',
            type varchar(20) NOT NULL,
            post_id bigint(20) unsigned NOT NULL,
            comment_id bigint(20) unsigned NOT NULL,
            parent_comment_id bigint(20) unsigned NOT NULL DEFAULT 0,
            actor_user_id bigint(20) unsigned NOT NULL DEFAULT 0,
            actor_name varchar(190) NOT NULL DEFAULT '',
            title varchar(255) NOT NULL DEFAULT '',
            excerpt text NULL,
            url varchar(500) NOT NULL DEFAULT '',
            read_at datetime NULL DEFAULT NULL,
            deleted_at datetime NULL DEFAULT NULL,
            email_sent_at datetime NULL DEFAULT NULL,
            email_attempts tinyint(3) unsigned NOT NULL DEFAULT 0,
            email_eligible tinyint(1) NOT NULL DEFAULT 1,
            in_site tinyint(1) NOT NULL DEFAULT 1,
            created_at datetime NOT NULL,
            PRIMARY KEY  (id),
            UNIQUE KEY recipient_dedup (subscriber_key, dedup_key),
            KEY user_status (user_id, deleted_at, read_at, id),
            KEY email_pending (email_sent_at, created_at),
            KEY post_id (post_id),
            KEY subscriber_key (subscriber_key)
        ) {$charset};";

        dbDelta($sqlSubs);
        if ($hadNotifications) {
            // Existing table: backfill dedup_key before dbDelta can try to add
            // the unique key (all legacy rows share dedup_key = '' otherwise).
            self::upgradeNotificationDedup($notifications);
        }
        dbDelta($sqlNotifications);
        update_option('maltose_notification_schema', self::SCHEMA_VERSION, false);

        return [
            'subscriptions' => $subs,
            'notifications' => $notifications,
            'schema' => self::SCHEMA_VERSION,
        ];
    }

    /**
     * Upgrade an existing notifications table to schema v2/v3: add dedup_key,
     * backfill legacy rows, swap the (subscriber_key, comment_id) unique key
     * for (subscriber_key, dedup_key), and add the in_site column. Idempotent.
     */
    public static function upgradeNotificationDedup(string $table): void {
        global $wpdb;

        $hasColumn = $wpdb->get_var(
            $wpdb->prepare("SHOW COLUMNS FROM {$table} LIKE %s", 'dedup_key')
        ) === 'dedup_key';
        if (!$hasColumn) {
            $wpdb->query(
                "ALTER TABLE {$table} ADD COLUMN dedup_key varchar(100) NOT NULL DEFAULT '' AFTER subscriber_key"
            );
        }

        // Legacy comment notifications were unique per (subscriber, comment).
        $wpdb->query(
            "UPDATE {$table}
             SET dedup_key = CONCAT('comment:', comment_id)
             WHERE dedup_key = '' AND comment_id > 0"
        );
        $wpdb->query(
            "UPDATE {$table}
             SET dedup_key = CONCAT('legacy:', id)
             WHERE dedup_key = ''"
        );

        $hasLegacyKey = $wpdb->get_var(
            $wpdb->prepare("SHOW INDEX FROM {$table} WHERE Key_name = %s", 'recipient_comment')
        ) !== null;
        if ($hasLegacyKey) {
            $wpdb->query("ALTER TABLE {$table} DROP INDEX recipient_comment");
        }

        $hasDedupKey = $wpdb->get_var(
            $wpdb->prepare("SHOW INDEX FROM {$table} WHERE Key_name = %s", 'recipient_dedup')
        ) !== null;
        if (!$hasDedupKey) {
            $wpdb->query(
                "ALTER TABLE {$table} ADD UNIQUE KEY recipient_dedup (subscriber_key, dedup_key)"
            );
        }

        $hasInSite = $wpdb->get_var(
            $wpdb->prepare("SHOW COLUMNS FROM {$table} LIKE %s", 'in_site')
        ) === 'in_site';
        if (!$hasInSite) {
            $wpdb->query(
                "ALTER TABLE {$table} ADD COLUMN in_site tinyint(1) NOT NULL DEFAULT 1 AFTER email_eligible"
            );
        }
    }

    public static function now(): string {
        return gmdate('Y-m-d H:i:s');
    }

    public static function normalizeEmail(string $email): string {
        return strtolower(trim($email));
    }

    public static function emailHash(string $email): string {
        return hash('sha256', self::normalizeEmail($email));
    }

    public static function subscriberKeyForUser(int $userId): string {
        return 'u:' . $userId;
    }

    public static function subscriberKeyForEmail(string $email): string {
        return 'e:' . self::emailHash($email);
    }

    public static function userEmail(int $userId): string {
        $user = $userId > 0 ? get_userdata($userId) : null;
        return $user ? self::normalizeEmail((string) $user->user_email) : '';
    }

    /**
     * Create the subscription if missing; never resets an existing toggle.
     *
     * @return array<string,mixed>|null
     */
    public static function upsertSubscription(int $userId, string $email, int $postId): ?array {
        global $wpdb;

        $postId = absint($postId);
        if ($postId <= 0) {
            return null;
        }
        $email = self::normalizeEmail($email);
        if ($userId > 0) {
            $email = self::userEmail($userId) ?: $email;
            if ($email === '') {
                return null;
            }
            $key = self::subscriberKeyForUser($userId);
            $hash = self::emailHash($email);
        } else {
            if ($email === '' || !is_email($email)) {
                return null;
            }
            $key = self::subscriberKeyForEmail($email);
            $hash = self::emailHash($email);
        }

        $table = self::subscriptionsTable();
        $now = self::now();
        $wpdb->query(
            $wpdb->prepare(
                "INSERT IGNORE INTO {$table}
                    (subscriber_key, user_id, email, email_hash, post_id, email_reply, email_post, created_at, updated_at)
                 VALUES (%s, %d, %s, %s, %d, 1, 1, %s, %s)",
                $key,
                $userId,
                $email,
                $hash,
                $postId,
                $now,
                $now
            )
        );

        $row = $wpdb->get_row(
            $wpdb->prepare(
                "SELECT * FROM {$table} WHERE subscriber_key = %s AND post_id = %d LIMIT 1",
                $key,
                $postId
            ),
            ARRAY_A
        );
        return $row ?: null;
    }

    /** @return array<string,mixed>|null */
    public static function getSubscription(string $subscriberKey, int $postId): ?array {
        global $wpdb;
        $table = self::subscriptionsTable();
        $row = $wpdb->get_row(
            $wpdb->prepare(
                "SELECT * FROM {$table} WHERE subscriber_key = %s AND post_id = %d LIMIT 1",
                $subscriberKey,
                $postId
            ),
            ARRAY_A
        );
        return $row ?: null;
    }

    /** @return array<int,array<string,mixed>> */
    public static function subscriptionsForPost(int $postId): array {
        global $wpdb;
        $table = self::subscriptionsTable();
        $rows = $wpdb->get_results(
            $wpdb->prepare("SELECT * FROM {$table} WHERE post_id = %d", $postId),
            ARRAY_A
        );
        return is_array($rows) ? $rows : [];
    }

    /** @param array<string,mixed> $fields */
    public static function updateSubscription(string $subscriberKey, int $postId, array $fields): bool {
        global $wpdb;
        $table = self::subscriptionsTable();
        $allowed = ['email_reply', 'email_post'];
        $set = [];
        $values = [];
        foreach ($allowed as $field) {
            if (!array_key_exists($field, $fields)) {
                continue;
            }
            $set[] = "{$field} = %d";
            $values[] = !empty($fields[$field]) ? 1 : 0;
        }
        if (!$set) {
            return false;
        }
        $set[] = 'updated_at = %s';
        $values[] = self::now();
        $values[] = $subscriberKey;
        $values[] = $postId;
        $sql = "UPDATE {$table} SET " . implode(', ', $set) . ' WHERE subscriber_key = %s AND post_id = %d';
        return false !== $wpdb->query($wpdb->prepare($sql, $values));
    }

    public static function unsubscribe(string $subscriberKey, int $postId, string $type): bool {
        $field = $type === 'reply' ? 'email_reply' : ($type === 'post' ? 'email_post' : '');
        if ($field === '') {
            return false;
        }
        return self::updateSubscription($subscriberKey, $postId, [$field => false]);
    }

    /**
     * Link email-only guest subscriptions to a WP account after login.
     * Existing user rows win; the guest row is merged away.
     */
    public static function linkGuestSubscriptions(int $userId, string $email): int {
        global $wpdb;
        $userId = absint($userId);
        $email = self::normalizeEmail($email);
        if ($userId <= 0 || $email === '') {
            return 0;
        }
        $guestKey = self::subscriberKeyForEmail($email);
        $userKey = self::subscriberKeyForUser($userId);
        $subs = self::subscriptionsTable();
        $notifications = self::notificationsTable();

        $rows = $wpdb->get_results(
            $wpdb->prepare("SELECT * FROM {$subs} WHERE subscriber_key = %s", $guestKey),
            ARRAY_A
        );
        if (!is_array($rows) || !$rows) {
            return 0;
        }

        $linked = 0;
        foreach ($rows as $row) {
            $postId = (int) $row['post_id'];
            $existing = self::getSubscription($userKey, $postId);
            if ($existing) {
                $wpdb->delete($subs, ['id' => (int) $row['id']], ['%d']);
            } else {
                $wpdb->update(
                    $subs,
                    [
                        'subscriber_key' => $userKey,
                        'user_id' => $userId,
                        'email' => $email,
                        'email_hash' => self::emailHash($email),
                        'updated_at' => self::now(),
                    ],
                    ['id' => (int) $row['id']],
                    ['%s', '%d', '%s', '%s', '%s'],
                    ['%d']
                );
            }
            $wpdb->query(
                $wpdb->prepare(
                    "UPDATE IGNORE {$notifications} SET user_id = %d, subscriber_key = %s WHERE subscriber_key = %s AND post_id = %d",
                    $userId,
                    $userKey,
                    $guestKey,
                    $postId
                )
            );
            $linked++;
        }
        return $linked;
    }

    /** @param array<string,mixed> $data */
    public static function createNotification(array $data): int {
        global $wpdb;
        $table = self::notificationsTable();
        $defaults = [
            'user_id' => 0,
            'subscriber_key' => '',
            'dedup_key' => '',
            'type' => 'post',
            'post_id' => 0,
            'comment_id' => 0,
            'parent_comment_id' => 0,
            'actor_user_id' => 0,
            'actor_name' => '',
            'title' => '',
            'excerpt' => '',
            'url' => '',
            'created_at' => self::now(),
            'email_eligible' => 1,
            'in_site' => 1,
        ];
        $row = array_merge($defaults, $data);
        $dedupKey = (string) $row['dedup_key'];
        if ($dedupKey === '') {
            $dedupKey = 'comment:' . absint($row['comment_id']);
        }
        // The unique key (subscriber_key, dedup_key) makes repeated approval
        // hooks idempotent: one recipient gets at most one row per comment.
        $wpdb->query(
            $wpdb->prepare(
                "INSERT IGNORE INTO {$table}
                    (user_id, subscriber_key, dedup_key, type, post_id, comment_id, parent_comment_id,
                     actor_user_id, actor_name, title, excerpt, url, created_at, email_eligible, in_site)
                 VALUES (%d, %s, %s, %s, %d, %d, %d, %d, %s, %s, %s, %s, %s, %d, %d)",
                absint($row['user_id']),
                (string) $row['subscriber_key'],
                $dedupKey,
                (string) $row['type'],
                absint($row['post_id']),
                absint($row['comment_id']),
                absint($row['parent_comment_id']),
                absint($row['actor_user_id']),
                (string) $row['actor_name'],
                (string) $row['title'],
                (string) $row['excerpt'],
                (string) $row['url'],
                (string) $row['created_at'],
                !empty($row['email_eligible']) ? 1 : 0,
                !empty($row['in_site']) ? 1 : 0
            )
        );
        return (int) $wpdb->insert_id;
    }

    /**
     * Create or refresh a reaction notification keyed by (subscriber_key,
     * dedup_key). Re-adding a reaction from the same actor replaces the row so
     * it surfaces as a new unread item at the top of the list. Returns 0 when
     * the required keys are missing.
     *
     * @param array<string,mixed> $data
     */
    public static function upsertReactionNotification(array $data): int {
        global $wpdb;
        $table = self::notificationsTable();
        $defaults = [
            'user_id' => 0,
            'subscriber_key' => '',
            'dedup_key' => '',
            'type' => 'reaction',
            'post_id' => 0,
            'comment_id' => 0,
            'parent_comment_id' => 0,
            'actor_user_id' => 0,
            'actor_name' => '',
            'title' => '',
            'excerpt' => '',
            'url' => '',
            'created_at' => self::now(),
            'email_eligible' => 0,
            'in_site' => 1,
        ];
        $row = array_merge($defaults, $data);
        $subscriberKey = (string) $row['subscriber_key'];
        $dedupKey = (string) $row['dedup_key'];
        if ($subscriberKey === '' || $dedupKey === '') {
            return 0;
        }
        // REPLACE INTO lets the (subscriber_key, dedup_key) unique key refresh
        // the row in place (old read/trash state cleared, new id on top).
        $wpdb->query(
            $wpdb->prepare(
                "REPLACE INTO {$table}
                    (user_id, subscriber_key, dedup_key, type, post_id, comment_id, parent_comment_id,
                     actor_user_id, actor_name, title, excerpt, url, read_at, deleted_at,
                     email_sent_at, email_attempts, email_eligible, in_site, created_at)
                 VALUES (%d, %s, %s, %s, %d, %d, %d, %d, %s, %s, %s, %s, NULL, NULL, NULL, 0, %d, %d, %s)",
                absint($row['user_id']),
                $subscriberKey,
                $dedupKey,
                (string) $row['type'],
                absint($row['post_id']),
                absint($row['comment_id']),
                absint($row['parent_comment_id']),
                absint($row['actor_user_id']),
                (string) $row['actor_name'],
                (string) $row['title'],
                (string) $row['excerpt'],
                (string) $row['url'],
                !empty($row['email_eligible']) ? 1 : 0,
                !empty($row['in_site']) ? 1 : 0,
                (string) $row['created_at']
            )
        );
        return (int) $wpdb->insert_id;
    }

    /** @return array<string,mixed>|null */
    public static function notificationForUser(int $id, int $userId): ?array {
        global $wpdb;
        $table = self::notificationsTable();
        $row = $wpdb->get_row(
            $wpdb->prepare(
                "SELECT * FROM {$table} WHERE id = %d AND user_id = %d AND in_site = 1 LIMIT 1",
                $id,
                $userId
            ),
            ARRAY_A
        );
        return $row ?: null;
    }

    /**
     * @return array{nodes:array<int,array<string,mixed>>,has_more:bool}
     */
    public static function listNotifications(int $userId, string $status = 'all', int $after = 0, int $limit = 20): array {
        global $wpdb;
        $table = self::notificationsTable();
        $where = 'user_id = %d AND in_site = 1';
        $params = [$userId];
        if ($status === 'unread') {
            $where .= ' AND deleted_at IS NULL AND read_at IS NULL';
        } elseif ($status === 'trash') {
            $where .= ' AND deleted_at IS NOT NULL';
        } else {
            $where .= ' AND deleted_at IS NULL';
        }
        if ($after > 0) {
            $where .= ' AND id < %d';
            $params[] = $after;
        }
        $limit = max(1, min(100, $limit));
        $params[] = $limit + 1;
        $rows = $wpdb->get_results(
            $wpdb->prepare("SELECT * FROM {$table} WHERE {$where} ORDER BY id DESC LIMIT %d", $params),
            ARRAY_A
        );
        $rows = is_array($rows) ? $rows : [];
        $hasMore = count($rows) > $limit;
        if ($hasMore) {
            array_pop($rows);
        }
        return ['nodes' => $rows, 'has_more' => $hasMore];
    }

    /** @return array{unread:int,trash:int} */
    public static function counts(int $userId): array {
        global $wpdb;
        $table = self::notificationsTable();
        $row = $wpdb->get_row(
            $wpdb->prepare(
                "SELECT
                    SUM(CASE WHEN deleted_at IS NULL AND read_at IS NULL THEN 1 ELSE 0 END) AS unread,
                    SUM(CASE WHEN deleted_at IS NOT NULL THEN 1 ELSE 0 END) AS trash
                 FROM {$table} WHERE user_id = %d AND in_site = 1",
                $userId
            ),
            ARRAY_A
        );
        return [
            'unread' => (int) ($row['unread'] ?? 0),
            'trash' => (int) ($row['trash'] ?? 0),
        ];
    }

    /** @param int[] $ids */
    public static function markRead(int $userId, array $ids, bool $read): int {
        global $wpdb;
        $ids = array_values(array_filter(array_map('absint', $ids)));
        if (!$ids) {
            return 0;
        }
        $table = self::notificationsTable();
        $placeholders = implode(',', array_fill(0, count($ids), '%d'));
        $value = $read ? self::now() : null;
        $params = array_merge([$value], $ids, [$userId]);
        $sql = "UPDATE {$table} SET read_at = " . ($read ? '%s' : 'NULL') . " WHERE id IN ({$placeholders}) AND user_id = %d";
        if (!$read) {
            $params = array_merge($ids, [$userId]);
        }
        return (int) $wpdb->query($wpdb->prepare($sql, $params));
    }

    public static function markAllRead(int $userId, bool $read = true): int {
        global $wpdb;
        $table = self::notificationsTable();
        $value = $read ? self::now() : null;
        $sql = "UPDATE {$table} SET read_at = " . ($read ? '%s' : 'NULL') . ' WHERE user_id = %d AND deleted_at IS NULL';
        $params = $read ? [$value, $userId] : [$userId];
        return (int) $wpdb->query($wpdb->prepare($sql, $params));
    }

    public static function trashAll(int $userId): int {
        global $wpdb;
        $table = self::notificationsTable();
        return (int) $wpdb->query(
            $wpdb->prepare(
                "UPDATE {$table} SET deleted_at = %s WHERE user_id = %d AND deleted_at IS NULL",
                self::now(),
                $userId
            )
        );
    }

    /** @param int[] $ids */
    public static function trash(int $userId, array $ids): int {
        global $wpdb;
        $ids = array_values(array_filter(array_map('absint', $ids)));
        if (!$ids) {
            return 0;
        }
        $table = self::notificationsTable();
        $placeholders = implode(',', array_fill(0, count($ids), '%d'));
        $params = array_merge([self::now()], $ids, [$userId]);
        return (int) $wpdb->query(
            $wpdb->prepare(
                "UPDATE {$table} SET deleted_at = %s WHERE id IN ({$placeholders}) AND user_id = %d",
                $params
            )
        );
    }

    /** @param int[] $ids */
    public static function restore(int $userId, array $ids): int {
        global $wpdb;
        $ids = array_values(array_filter(array_map('absint', $ids)));
        if (!$ids) {
            return 0;
        }
        $table = self::notificationsTable();
        $placeholders = implode(',', array_fill(0, count($ids), '%d'));
        $params = array_merge($ids, [$userId]);
        return (int) $wpdb->query(
            $wpdb->prepare(
                "UPDATE {$table} SET deleted_at = NULL WHERE id IN ({$placeholders}) AND user_id = %d",
                $params
            )
        );
    }

    public static function emptyTrash(int $userId): int {
        global $wpdb;
        $table = self::notificationsTable();
        return (int) $wpdb->query(
            $wpdb->prepare("DELETE FROM {$table} WHERE user_id = %d AND deleted_at IS NOT NULL", $userId)
        );
    }

    /** Delete trashed rows older than N days. */
    public static function cleanupTrash(int $days = 7): int {
        global $wpdb;
        $table = self::notificationsTable();
        $cutoff = gmdate('Y-m-d H:i:s', time() - max(1, $days) * DAY_IN_SECONDS);
        return (int) $wpdb->query(
            $wpdb->prepare("DELETE FROM {$table} WHERE deleted_at IS NOT NULL AND deleted_at < %s", $cutoff)
        );
    }

    /**
     * Drop already-sent email-only rows (user_id = 0). They exist only as the
     * email queue/log for guests and have no in-site surface, so they do not
     * need to live forever.
     */
    public static function cleanupAnonymousEmails(int $days = 30): int {
        global $wpdb;
        $table = self::notificationsTable();
        $cutoff = gmdate('Y-m-d H:i:s', time() - max(1, $days) * DAY_IN_SECONDS);
        return (int) $wpdb->query(
            $wpdb->prepare(
                "DELETE FROM {$table} WHERE user_id = 0 AND email_sent_at IS NOT NULL AND created_at < %s",
                $cutoff
            )
        );
    }

    /**
     * Groups whose oldest unsent notification is older than the cooldown.
     *
     * @return array<int,array{subscriber_key:string,post_id:int,type:string,oldest:string,count:int}>
     */
    public static function emailGroups(int $limit = 20): array {
        global $wpdb;
        $table = self::notificationsTable();
        $cutoff = gmdate('Y-m-d H:i:s', time() - self::EMAIL_COOLDOWN);
        $limit = max(1, min(100, $limit));
        $rows = $wpdb->get_results(
            $wpdb->prepare(
                "SELECT subscriber_key, post_id, type,
                        MIN(created_at) AS oldest,
                        COUNT(*) AS count
                 FROM {$table}
                 WHERE email_sent_at IS NULL AND deleted_at IS NULL AND email_eligible = 1
                 GROUP BY subscriber_key, post_id, type
                 HAVING oldest <= %s
                 ORDER BY oldest ASC
                 LIMIT %d",
                $cutoff,
                $limit
            ),
            ARRAY_A
        );
        return is_array($rows) ? $rows : [];
    }

    /** @return array<int,array<string,mixed>> */
    public static function pendingEmailRows(string $subscriberKey, int $postId, string $type): array {
        global $wpdb;
        $table = self::notificationsTable();
        $rows = $wpdb->get_results(
            $wpdb->prepare(
                "SELECT * FROM {$table}
                 WHERE subscriber_key = %s AND post_id = %d AND type = %s
                   AND email_sent_at IS NULL AND deleted_at IS NULL AND email_eligible = 1
                 ORDER BY id ASC",
                $subscriberKey,
                $postId,
                $type
            ),
            ARRAY_A
        );
        return is_array($rows) ? $rows : [];
    }

    /** @param int[] $ids */
    public static function markEmailSent(array $ids): int {
        global $wpdb;
        $ids = array_values(array_filter(array_map('absint', $ids)));
        if (!$ids) {
            return 0;
        }
        $table = self::notificationsTable();
        $placeholders = implode(',', array_fill(0, count($ids), '%d'));
        $params = array_merge([self::now()], $ids);
        return (int) $wpdb->query(
            $wpdb->prepare(
                "UPDATE {$table} SET email_sent_at = %s WHERE id IN ({$placeholders})",
                $params
            )
        );
    }

    /** @param int[] $ids */
    public static function incrementEmailAttempts(array $ids): int {
        global $wpdb;
        $ids = array_values(array_filter(array_map('absint', $ids)));
        if (!$ids) {
            return 0;
        }
        $table = self::notificationsTable();
        $placeholders = implode(',', array_fill(0, count($ids), '%d'));
        return (int) $wpdb->query(
            $wpdb->prepare(
                "UPDATE {$table} SET email_attempts = email_attempts + 1 WHERE id IN ({$placeholders})",
                $ids
            )
        );
    }

    public static function emailForSubscription(array $subscription): string {
        $userId = (int) ($subscription['user_id'] ?? 0);
        if ($userId > 0) {
            return self::userEmail($userId);
        }
        return self::normalizeEmail((string) ($subscription['email'] ?? ''));
    }

    /** Delete queued/in-site rows for one comment (spam/trash/unapprove). */
    public static function deleteForComment(int $commentId): void {
        global $wpdb;
        if ($commentId <= 0) {
            return;
        }
        $wpdb->delete(self::notificationsTable(), ['comment_id' => $commentId], ['%d']);
    }

    /** Remove all theme data for one post (subscriptions + notifications). */
    public static function deleteForPost(int $postId): void {
        global $wpdb;
        if ($postId <= 0) {
            return;
        }
        $wpdb->delete(self::subscriptionsTable(), ['post_id' => $postId], ['%d']);
        $wpdb->delete(self::notificationsTable(), ['post_id' => $postId], ['%d']);
    }

    /** Remove all theme data for one user (used by the uninstall wizard). */
    public static function deleteForUser(int $userId): void {
        global $wpdb;
        if ($userId <= 0) {
            return;
        }
        $subs = self::subscriptionsTable();
        $notifications = self::notificationsTable();
        $wpdb->delete($subs, ['user_id' => $userId], ['%d']);
        $wpdb->delete($notifications, ['user_id' => $userId], ['%d']);
    }

    public static function dropTables(): void {
        global $wpdb;
        wp_clear_scheduled_hook('maltose_notification_email_cron');
        wp_clear_scheduled_hook('maltose_notification_cleanup_cron');
        delete_option('maltose_notification_schema');
        $wpdb->query('DROP TABLE IF EXISTS ' . self::subscriptionsTable());
        $wpdb->query('DROP TABLE IF EXISTS ' . self::notificationsTable());
    }

    /** Cheap guard for cron callbacks after a partial/uninstall cleanup. */
    public static function tablesExist(): bool {
        static $exists = null;
        if ($exists !== null) {
            return $exists;
        }
        global $wpdb;
        $subs = self::subscriptionsTable();
        $notifications = self::notificationsTable();
        $exists = $wpdb->get_var($wpdb->prepare('SHOW TABLES LIKE %s', $wpdb->esc_like($subs))) === $subs
            && $wpdb->get_var($wpdb->prepare('SHOW TABLES LIKE %s', $wpdb->esc_like($notifications))) === $notifications;
        return $exists;
    }
}

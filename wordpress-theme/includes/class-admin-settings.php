<?php
/**
 * Maltose — settings sanitizers and the switch-theme notice.
 *
 * The legacy Settings-API pages and their admin_post handlers were removed
 * when the React admin app became the only admin channel (ADR-0044); the
 * sanitizers remain because maltose/v1 REST uses them for writes.
 */

class MaltoseAdminSettings {

    /** Option keys owned by the theme; MaltoseDataRegistry uses this list. */
    const OPTIONS = [
        'maltose_secret_key'  => '',
        'maltose_sign_expire' => 60,
        'maltose_debug_mode'  => 0,
        'maltose_preview_enabled'   => 1,
        'maltose_preview_delay'     => 300,
        'maltose_preview_excerpt_len' => 120,
        'maltose_preview_wpm'       => 400,
        'maltose_preview_cache_ttl' => 300,
        'maltose_preview_recent'    => 3,
        'maltose_site_birthday' => '',
        'maltose_nav_menu'      => 'primary',
        'maltose_html_cache_mode' => 'swr',
        'maltose_html_cache_max_age' => 30,
        'maltose_html_cache_swr' => 120,
        'maltose_comment_group_title'     => MaltoseSiteConfig::DEFAULT_COMMENT_GROUP_TITLE,
        'maltose_comment_group_join_copy' => MaltoseSiteConfig::DEFAULT_COMMENT_GROUP_JOIN_COPY,
        'maltose_comment_group_join_label' => MaltoseSiteConfig::DEFAULT_COMMENT_GROUP_JOIN_LABEL,
    ];

    /** 校验建站日期格式（YYYY-MM-DD），非法值置空（ADR-0026 决策 4）。 */
    public static function sanitizeDate($value): string {
        $value = trim((string) $value);
        if ($value !== '' && preg_match('/^\d{4}-\d{2}-\d{2}$/', $value) && strtotime($value) !== false) {
            return $value;
        }
        return '';
    }

    /** 群聊标题：trim + sanitize，空值回退默认，长标题截断到 32 字。 */
    public static function sanitizeCommentGroupTitle($value): string {
        $value = sanitize_text_field(trim((string) $value));
        $value = mb_substr($value, 0, 32);
        return $value !== '' ? $value : MaltoseSiteConfig::DEFAULT_COMMENT_GROUP_TITLE;
    }

    /** OTP 副句：textarea 语义（保留换行），空值回退默认，截断到 120 字。 */
    public static function sanitizeCommentGroupJoinCopy($value): string {
        $value = sanitize_textarea_field((string) $value);
        $value = trim($value);
        $value = mb_substr($value, 0, 120);
        return $value !== '' ? $value : MaltoseSiteConfig::DEFAULT_COMMENT_GROUP_JOIN_COPY;
    }

    /** 加入按钮文案：trim + sanitize，空值回退默认，截断到 16 字。 */
    public static function sanitizeCommentGroupJoinLabel($value): string {
        $value = sanitize_text_field(trim((string) $value));
        $value = mb_substr($value, 0, 16);
        return $value !== '' ? $value : MaltoseSiteConfig::DEFAULT_COMMENT_GROUP_JOIN_LABEL;
    }

    /** 切换主题时向管理员提示未导出的数据（ADR-0036 P2）。 */
    public static function onSwitchTheme(): void {
        if (!current_user_can('manage_options')) {
            return;
        }
        $preview = MaltoseDataRegistry::previewClean();
        if (empty($preview)) {
            return;
        }
        add_action('admin_notices', static function () {
            // ADR-0044: the uninstall wizard now lives in the top-level admin app.
            $url = admin_url('admin.php?page=maltose');
            echo '<div class="notice notice-warning"><p>'
                . esc_html__('你已离开 Maltose 主题，但仍有主题数据留在数据库中。', 'maltose')
                . ' ' . sprintf(
                    wp_kses(
                        __('请在 <a href="%s">Maltose 后台 → 卸载向导</a> 页面导出或清理。', 'maltose'),
                        ['a' => ['href' => []]]
                    ),
                    esc_url($url)
                )
                . '</p></div>';
        });
    }
}

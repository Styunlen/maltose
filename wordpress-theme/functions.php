<?php
/**
 * Maltose — Theme Functions
 *
 * 提供 GraphQL 安全签名校验、agentPublic 字段注册、后台设置页面。
 * 此为「纯功能主题」，不包含前端样式。
 */

defined('ABSPATH') || exit;

/**
 * Load the Maltose admin dictionary only for an explicit English admin request.
 * This does not modify the WordPress locale or affect other text domains.
 */
if (is_admin() && isset($_COOKIE['maltose_lang']) && $_COOKIE['maltose_lang'] === 'en') {
    $maltose_en_translations = require __DIR__ . '/includes/i18n/en.php';
    add_filter('gettext_maltose', static function (string $translation, string $text, string $domain) use ($maltose_en_translations): string {
        return $domain === 'maltose' ? ($maltose_en_translations[$text] ?? $translation) : $translation;
    }, 10, 3);
}

/**
 * Theme setup. The public front end is rendered by Astro; this theme only
 * needs the standard WordPress features used by the headless backend.
 */
add_action('after_setup_theme', static function (): void {
    load_theme_textdomain('maltose', get_template_directory() . '/languages');

    add_theme_support('title-tag');
    add_theme_support('post-thumbnails');
    add_theme_support('automatic-feed-links');
    add_theme_support('html5', [
        'search-form',
        'comment-form',
        'comment-list',
        'gallery',
        'caption',
        'style',
        'script',
    ]);
    add_theme_support('responsive-embeds');
    add_theme_support('align-wide');
    add_theme_support('wp-block-styles');

    register_nav_menus([
        'primary' => __('主菜单', 'maltose'),
    ]);
});

$theme_dir = __DIR__;

require_once $theme_dir . '/includes/class-signature-verifier.php';
require_once $theme_dir . '/includes/class-agent-public.php';
require_once $theme_dir . '/includes/class-admin-settings.php';
require_once $theme_dir . '/includes/class-sticky-posts.php';
require_once $theme_dir . '/includes/class-post-views.php';
require_once $theme_dir . '/includes/class-maltose-settings.php';
require_once $theme_dir . '/includes/class-comment-geo.php';
require_once $theme_dir . '/includes/class-comment-geo-field.php';
require_once $theme_dir . '/includes/class-email-otp.php';
require_once $theme_dir . '/includes/class-change-username.php';
require_once $theme_dir . '/includes/class-data-registry.php';
require_once $theme_dir . '/includes/class-block-reference.php';
require_once $theme_dir . '/includes/class-version-token.php';
require_once $theme_dir . '/includes/class-content-filters.php';
require_once $theme_dir . '/includes/class-document-policy.php';
require_once $theme_dir . '/includes/class-document-slots.php';
require_once $theme_dir . '/includes/class-notification-store.php';
require_once $theme_dir . '/includes/class-notification-preferences.php';
require_once $theme_dir . '/includes/class-notification-token.php';
require_once $theme_dir . '/includes/class-mail-template.php';
require_once $theme_dir . '/includes/class-comment-notifications.php';
require_once $theme_dir . '/includes/class-notification-rest.php';
require_once $theme_dir . '/includes/class-internal-events.php';
require_once $theme_dir . '/includes/class-comment-events.php';
require_once $theme_dir . '/includes/class-reaction-store.php';
require_once $theme_dir . '/includes/class-reaction-packs.php';
require_once $theme_dir . '/includes/class-reactions.php';
require_once $theme_dir . '/includes/class-reaction-notifications.php';
require_once $theme_dir . '/includes/class-moments.php';
require_once $theme_dir . '/includes/class-moment-tags.php';
require_once $theme_dir . '/includes/class-announcements.php';
require_once $theme_dir . '/includes/class-site-config.php';
require_once $theme_dir . '/includes/class-customization.php';
require_once $theme_dir . '/includes/class-decorations.php';
require_once $theme_dir . '/includes/class-comment-history.php';
require_once $theme_dir . '/includes/class-rest-controller.php';
require_once $theme_dir . '/includes/class-admin-app.php';
require_once $theme_dir . '/includes/class-comment-group.php';
require_once $theme_dir . '/includes/class-post-links.php';
require_once $theme_dir . '/includes/class-migrations.php';
require_once $theme_dir . '/includes/class-test-data.php';

add_action('init', [AstroPressSignatureVerifier::class, 'init']);
add_action('graphql_register_types', [AstroPressAgentPublic::class, 'register']);

// 缩短 refreshToken 有效期：插件默认 1 年，泄露窗口过大（方案 A，见 OTP ADR）。
// 30 天 = 每次登录最迟一个月需重新验证邮箱。
add_filter('graphql_login_refresh_token_validity', static fn() => DAY_IN_SECONDS * 30);

add_action('graphql_register_types', [MaltoseStickyPosts::class, 'register']);
add_action('graphql_register_types', [MaltosePostViews::class, 'register']);
add_action('graphql_register_types', [MaltoseSettings::class, 'register']);
add_action('graphql_register_types', [MaltoseCommentGeo::class, 'register']);
add_action('graphql_register_types', [MaltoseCommentGeoField::class, 'register']);
add_action('graphql_register_types', [MaltoseEmailOtp::class, 'register']);
add_action('graphql_register_types', [MaltoseChangeUsername::class, 'register']);
add_action('graphql_register_types', [MaltoseBlockReference::class, 'register']);
add_action('graphql_register_types', [MaltoseBlockReference::class, 'registerRebind']);
add_action('graphql_register_types', [MaltoseAnnouncements::class, 'register']);
add_action('graphql_register_types', [MaltoseSiteConfig::class, 'register']);
MaltoseCustomization::init();
MaltoseDecorations::init();
add_action('graphql_register_types', [MaltoseCommentHistory::class, 'register']);
add_action('init', [MaltoseCommentHistory::class, 'init']);
add_action('graphql_register_types', [MaltoseCommentGroup::class, 'register']);
add_action('graphql_register_types', [MaltosePostLinks::class, 'register']);
add_action('init', [MaltoseMigrations::class, 'init']);
add_action('init', [MaltoseTestData::class, 'init']);
MaltoseCommentNotifications::init();
MaltoseNotificationRest::init();
MaltoseReactionPacks::init();
MaltoseReactions::init();
MaltoseCommentEvents::init();

// 记录最近登录时间（password / Authentik / OTP 统一走 wp_login hook；
// OTP 路径在 verifyEmailOtp 内已单独记录，此处覆盖其余登录方式）。
add_action('wp_login', static function ($user_login, $user) {
    if ($user instanceof WP_User) {
        update_user_meta($user->ID, 'maltose_last_login', time());
    }
}, 10, 2);
add_action('save_post', [MaltosePostViews::class, 'onSavePost']);
// React admin app (ADR-0044): top-level menu + REST controller are the only
// admin channel. Legacy PHP settings pages and their admin_post handlers have
// been removed; only the REST sanitizers and the switch-theme notice remain.
add_action('switch_theme', [MaltoseAdminSettings::class, 'onSwitchTheme']);
add_action('init', [MaltoseAdminApp::class, 'init']);
add_action('rest_api_init', [MaltoseRestController::class, 'registerRoutes']);
// Single document-slot capture (ADR-0067): head + body_open + footer, including
// block CSS WordPress hoists into the head at the end of a front-end request.
// Priority 0 runs before redirect_canonical (priority 10): internal loopback
// requests use Host 127.0.0.1:8082, which would otherwise trigger a canonical
// 301 to the public domain and re-enter Astro SSR.
add_action('template_redirect', [MaltoseDocumentSlots::class, 'maybeServeDocument'], 0);
add_action('init', [MaltoseDataRegistry::class, 'init']);
add_action('init', [MaltoseMoments::class, 'init']);
add_action('init', [MaltoseMomentTags::class, 'init']);
add_action('init', [MaltoseAnnouncements::class, 'init']);
add_action('admin_init', [MaltoseSiteConfig::class, 'init']);
// OTP 账号改密后重分类为正常用户（ADR-0036 P2）：移除标记，卸载时不再列为候选删除。
add_action('after_password_reset', [MaltoseEmailOtp::class, 'onPasswordChanged']);
add_action('profile_update', [MaltoseEmailOtp::class, 'onPasswordChanged']);
// 评论地域统计缓存失效（ADR-0026 决策 2）：增删改 + 审核状态变化。
add_action('comment_post', [MaltoseCommentGeo::class, 'invalidate']);
add_action('comment_post', [MaltoseBlockReference::class, 'onCommentInserted'], 10, 3);
add_action('wp_set_comment_status', [MaltoseCommentGeo::class, 'invalidate']);
add_action('deleted_comment', [MaltoseCommentGeo::class, 'invalidate']);

// 信任反向代理设置的 X-Forwarded-For，使 comment_author_IP 记录真实访客 IP
// （nginx 已设该头；proxy 转发时透传）。仅当值是合法 IP 时采用，防止伪造。
add_filter('pre_comment_user_ip', static function ($ip) {
    $forwarded = isset($_SERVER['HTTP_X_FORWARDED_FOR'])
        ? trim(explode(',', $_SERVER['HTTP_X_FORWARDED_FOR'])[0])
        : '';
    if ($forwarded && filter_var($forwarded, FILTER_VALIDATE_IP)) {
        return $forwarded;
    }
    return $ip;
});

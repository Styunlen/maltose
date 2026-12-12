<?php
/**
 * Maltose — Site Config (社交链接 + 博主账号 + 页面入口)
 *
 * 通过 RootQuery.siteConfig 暴露给 Astro 前端：社交链接列表 + 站点博主信息 +
 * 「我的」页可配置入口（友链页 / 关于页）。社交链接存为 JSON
 * （maltose_social_links），博主账号为 int 用户 ID 数组
 * （maltose_owner_user_ids），页面入口为路径或完整 URL
 * （maltose_friends_page_url / maltose_about_page_url）。设置项随数据注册表
 * （DataRegistry）清理。
 */

defined('ABSPATH') || exit;

class MaltoseSiteConfig {

    const OPTION_SOCIAL_LINKS      = 'maltose_social_links';
    const OPTION_OWNER_USER_IDS    = 'maltose_owner_user_ids';
    const OPTION_FRIENDS_PAGE_URL  = 'maltose_friends_page_url';
    const OPTION_ABOUT_PAGE_URL    = 'maltose_about_page_url';
    const OPTION_COMMENT_HISTORY_PUBLIC = 'maltose_comment_history_public';
    const OPTION_COMMENT_GROUP_TITLE     = 'maltose_comment_group_title';
    const OPTION_COMMENT_GROUP_JOIN_COPY = 'maltose_comment_group_join_copy';
    const OPTION_COMMENT_GROUP_JOIN_LABEL = 'maltose_comment_group_join_label';
    const DEFAULT_FRIENDS_PAGE_URL = '/warp-gate';
    const DEFAULT_ABOUT_PAGE_URL   = '/me-comments';

    /** 群聊头部 / OTP 副句 / 加入按钮默认文案（站长可配置，空值回退默认）。 */
    const DEFAULT_COMMENT_GROUP_TITLE     = '群聊';
    const DEFAULT_COMMENT_GROUP_JOIN_COPY = '用邮箱验证码加入，和大家一起吐槽这篇';
    const DEFAULT_COMMENT_GROUP_JOIN_LABEL = '加入群聊';
    /** 标题预设（后台 select），另可自定义。 */
    const COMMENT_GROUP_TITLE_PRESETS = ['评论', '群聊', '吐槽大会', '来唠会儿', '聊聊这篇文章'];

    const SETTINGS_GROUP           = 'maltose_site_config_group';

    public static function init(): void {
        self::registerSettings();
    }

    private static function registerSettings(): void {
        register_setting(self::SETTINGS_GROUP, self::OPTION_SOCIAL_LINKS, [
            'type'              => 'string',
            'sanitize_callback' => [self::class, 'sanitizeSocialLinks'],
            'default'           => '[]',
        ]);
        register_setting(self::SETTINGS_GROUP, self::OPTION_OWNER_USER_IDS, [
            'type'              => 'array',
            'sanitize_callback' => [self::class, 'sanitizeOwnerUserIds'],
            'default'           => [],
        ]);
        foreach ([self::OPTION_FRIENDS_PAGE_URL, self::OPTION_ABOUT_PAGE_URL] as $option) {
            register_setting(self::SETTINGS_GROUP, $option, [
                'type'              => 'string',
                'sanitize_callback' => [self::class, 'sanitizePageUrl'],
                'default'           => '',
            ]);
        }
        register_setting(self::SETTINGS_GROUP, self::OPTION_COMMENT_HISTORY_PUBLIC, [
            'type'              => 'integer',
            'sanitize_callback' => 'absint',
            'default'           => 0,
        ]);
    }

    /** 校验并序列化社交链接：label/url/icon 非空、url 须 http(s)、iconType 合法。 */
    public static function sanitizeSocialLinks($value): string {
        $links = json_decode((string) $value, true);
        if (!is_array($links)) {
            $links = [];
        }
        $out = [];
        $i = 0;
        foreach ($links as $link) {
            if (!is_array($link)) {
                continue;
            }
            $label    = trim((string) ($link['label'] ?? ''));
            $url      = trim((string) ($link['url'] ?? ''));
            $icon     = trim((string) ($link['icon'] ?? ''));
            $iconType = ($link['iconType'] ?? '') === 'iconify' ? 'iconify' : 'url';
            if ($label === '' || $url === '' || $icon === '') {
                continue;
            }
            if (!preg_match('#^https?://#i', $url)) {
                continue;
            }
            $i++;
            $out[] = [
                'key'      => (is_string($link['key'] ?? null) && $link['key'] !== '') ? $link['key'] : 'social-' . $i,
                'label'    => $label,
                'url'      => $url,
                'iconType' => $iconType,
                'icon'     => $icon,
            ];
        }
        return wp_json_encode(array_values($out), JSON_UNESCAPED_UNICODE);
    }

    /** 校验博主账号 ID 数组：intval + 去重 + 过滤 0。 */
    public static function sanitizeOwnerUserIds($value): array {
        $ids = [];
        foreach ((array) $value as $id) {
            $id = (int) $id;
            if ($id > 0) {
                $ids[] = $id;
            }
        }
        return array_values(array_unique($ids));
    }

    /**
     * 页面入口地址：允许站内路径（以单个 / 开头）或 http(s) 完整 URL。
     * 非法值返回空串（REST 层会在保存前直接拒绝），空值由前台回退默认。
     */
    public static function sanitizePageUrl($value): string {
        $value = trim((string) $value);
        if ($value === '') {
            return '';
        }
        if (preg_match('#^https?://#i', $value)) {
            return esc_url_raw($value);
        }
        // Reject protocol-relative (//host) and any scheme-like input.
        if ($value[0] === '/' && ($value[1] ?? '') !== '/') {
            $path = preg_replace('#\s+#', '', $value);
            return '/' . ltrim((string) $path, '/');
        }
        return '';
    }

    public static function friendsPageUrl(): string {
        $value = (string) get_option(self::OPTION_FRIENDS_PAGE_URL, '');
        return $value !== '' ? $value : self::DEFAULT_FRIENDS_PAGE_URL;
    }

    public static function aboutPageUrl(): string {
        $value = (string) get_option(self::OPTION_ABOUT_PAGE_URL, '');
        return $value !== '' ? $value : self::DEFAULT_ABOUT_PAGE_URL;
    }

    /** 编辑历史默认是否公开（false = 仅作者/博主，逐条可覆盖）。 */
    public static function commentHistoryPublicDefault(): bool {
        return (bool) absint(get_option(self::OPTION_COMMENT_HISTORY_PUBLIC, 0));
    }

    /** 群聊头部标题（空值回退默认「群聊」）。 */
    public static function commentGroupTitle(): string {
        $value = trim((string) get_option(self::OPTION_COMMENT_GROUP_TITLE, self::DEFAULT_COMMENT_GROUP_TITLE));
        return $value !== '' ? $value : self::DEFAULT_COMMENT_GROUP_TITLE;
    }

    /** 未登录 OTP 加入卡副句（空值回退默认）。 */
    public static function commentGroupJoinCopy(): string {
        $value = trim((string) get_option(self::OPTION_COMMENT_GROUP_JOIN_COPY, self::DEFAULT_COMMENT_GROUP_JOIN_COPY));
        return $value !== '' ? $value : self::DEFAULT_COMMENT_GROUP_JOIN_COPY;
    }

    /** 加入群聊按钮文案（空值回退默认「加入群聊」）。 */
    public static function commentGroupJoinLabel(): string {
        $value = trim((string) get_option(self::OPTION_COMMENT_GROUP_JOIN_LABEL, self::DEFAULT_COMMENT_GROUP_JOIN_LABEL));
        return $value !== '' ? $value : self::DEFAULT_COMMENT_GROUP_JOIN_LABEL;
    }

    /** 评论线程展示深度（WP 核心 option `thread_comments_depth`，默认 5）。 */
    public static function threadCommentsDepth(): int {
        return max(1, (int) get_option('thread_comments_depth', 5));
    }

    public static function socialLinks(): array {
        $raw = get_option(self::OPTION_SOCIAL_LINKS, '[]');
        $links = json_decode((string) $raw, true);
        return is_array($links) ? $links : [];
    }

    public static function ownerUserIds(): array {
        return array_values(array_filter(array_map('intval', (array) get_option(self::OPTION_OWNER_USER_IDS, []))));
    }

    // ── GraphQL ───────────────────────────────────────────────────────────

    public static function register(): void {
        register_graphql_object_type('MaltoseSocialLink', [
            'description' => __('站点社交链接。', 'maltose'),
            'fields'      => [
                'label'    => ['type' => 'String', 'description' => __('平台名。', 'maltose')],
                'url'      => ['type' => 'String', 'description' => __('链接地址。', 'maltose')],
                'iconType' => ['type' => 'String', 'description' => __('图标类型：url 或 iconify。', 'maltose')],
                'icon'     => ['type' => 'String', 'description' => __('图标值：图片 URL 或 iconify 图标名。', 'maltose')],
            ],
        ]);

        register_graphql_object_type('MaltoseOwnerAvatar', [
            'description' => __('博主头像。', 'maltose'),
            'fields'      => [
                'url' => ['type' => 'String', 'description' => __('头像 URL。', 'maltose')],
            ],
        ]);

        register_graphql_object_type('MaltoseOwner', [
            'description' => __('站点博主信息。', 'maltose'),
            'fields'      => [
                'name'        => ['type' => 'String', 'description' => __('昵称。', 'maltose')],
                'description' => ['type' => 'String', 'description' => __('简介。', 'maltose')],
                'avatar'      => ['type' => 'MaltoseOwnerAvatar', 'description' => __('头像。', 'maltose')],
                'url'         => ['type' => 'String', 'description' => __('个人主页 URL。', 'maltose')],
            ],
        ]);

        register_graphql_object_type('MaltoseSiteConfig', [
            'description' => __('站点级配置（社交链接 + 博主）。', 'maltose'),
            'fields'      => [
                'socialLinks' => [
                    'type'        => ['list_of' => 'MaltoseSocialLink'],
                    'description' => __('社交链接列表。', 'maltose'),
                ],
                'owner' => [
                    'type'        => 'MaltoseOwner',
                    'description' => __('站点博主（未配置/用户不存在时为 null）。', 'maltose'),
                ],
                'friendsPageUrl' => [
                    'type'        => 'String',
                    'description' => __('「我的」页友链入口地址（后台可配置，默认 /warp-gate）。', 'maltose'),
                ],
                'aboutPageUrl' => [
                    'type'        => 'String',
                    'description' => __('「我的」页关于入口地址（后台可配置，默认 /me-comments）。', 'maltose'),
                ],
                'commentHistoryPublic' => [
                    'type'        => 'Boolean',
                    'description' => __('评论编辑历史默认是否公开（逐条可由作者覆盖）。', 'maltose'),
                ],
                'commentGroupTitle' => [
                    'type'        => 'String',
                    'description' => __('文章群聊头部标题（站长可配置，默认「群聊」）。', 'maltose'),
                ],
                'commentGroupJoinCopy' => [
                    'type'        => 'String',
                    'description' => __('未登录 OTP 加入卡副句（站长可配置）。', 'maltose'),
                ],
                'commentGroupJoinLabel' => [
                    'type'        => 'String',
                    'description' => __('加入群聊按钮文案（站长可配置，默认「加入群聊」）。', 'maltose'),
                ],
                'threadCommentsDepth' => [
                    'type'        => 'Int',
                    'description' => __('评论线程展示深度（WP 核心 thread_comments_depth，默认 5）。', 'maltose'),
                ],
            ],
        ]);

        register_graphql_field('RootQuery', 'siteConfig', [
            'type'        => 'MaltoseSiteConfig',
            'description' => __('站点社交链接与博主配置。', 'maltose'),
            'resolve'     => static function () {
                return [
                    'socialLinks' => array_map(static fn($l) => [
                        'label'    => (string) ($l['label'] ?? ''),
                        'url'      => (string) ($l['url'] ?? ''),
                        'iconType' => (string) ($l['iconType'] ?? 'url'),
                        'icon'     => (string) ($l['icon'] ?? ''),
                    ], self::socialLinks()),
                    'owner'          => self::ownerPayload(),
                    'friendsPageUrl' => self::friendsPageUrl(),
                    'aboutPageUrl'   => self::aboutPageUrl(),
                    'commentHistoryPublic' => self::commentHistoryPublicDefault(),
                    'commentGroupTitle'    => self::commentGroupTitle(),
                    'commentGroupJoinCopy' => self::commentGroupJoinCopy(),
                    'commentGroupJoinLabel' => self::commentGroupJoinLabel(),
                    'threadCommentsDepth'  => self::threadCommentsDepth(),
                ];
            },
        ]);
    }

    private static function ownerPayload(): ?array {
        $ids = self::ownerUserIds();
        if (empty($ids)) {
            return null;
        }
        $user = get_user_by('ID', $ids[0]);
        if (!$user) {
            return null;
        }
        $avatar = get_avatar_url($user->ID, ['size' => 256]);
        return [
            'name'        => $user->display_name ?: $user->user_login,
            'description' => (string) ($user->description ?? ''),
            'avatar'      => ['url' => $avatar ?: null],
            'url'         => (string) ($user->user_url ?? ''),
        ];
    }
}

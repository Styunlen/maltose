<?php
/**
 * Maltose — Theme Customization (head code, footer, left sidebar modules).
 *
 * Shared option storage for the Maltose React admin app and WordPress
 * Customizer (Appearance → Customize). The Customizer controls edit these
 * options with a token-based draft preview so unsaved changes can be rendered
 * by the headless Astro front end without touching published options.
 */

defined('ABSPATH') || exit;

class MaltoseCustomization {

    const OPTION_HEAD_HTML          = 'maltose_head_html';
    const OPTION_FOOTER_COPYRIGHT   = 'maltose_footer_copyright';
    const OPTION_FOOTER_START_YEAR  = 'maltose_footer_start_year';
    const OPTION_FOOTER_HTML        = 'maltose_footer_html';
    const OPTION_LEFT_SIDEBAR       = 'maltose_left_sidebar';

    const SETTINGS_GROUP            = 'maltose_customization';
    const PREVIEW_TRANSIENT_PREFIX  = 'maltose_customize_preview_';
    const PREVIEW_TTL                = 3600;
    const MAX_CUSTOM_SIDEBAR_MODULES = 20;

    const DEFAULT_HEAD_HTML = '';
    const DEFAULT_FOOTER_COPYRIGHT = '© {year} 九仞 版权所有';
    const DEFAULT_FOOTER_START_YEAR = '2016';

    const DEFAULT_FOOTER_HTML = <<<'HTML'
<div class="maltose-footer-row">
  <a title="无聊湾 🥱 The Boring Bay" href="https://boringbay.com" target="_blank"><img height="30" src="https://boringbay.com/api/badge/styunlen.cn" alt="The Boring Bay" /></a>
  <a href="https://www.blogsclub.org/rank.html" target="_blank"><img src="https://www.blogsclub.org/badge/styunlen.cn" style="height:30px!important" alt="BlogsClub" /></a>
  <a href="https://www.travellings.cn/go.html" target="_blank" rel="noopener" title="开往-友链接力"><img height="30" src="https://www.travellings.cn/assets/logo.gif" alt="开往-友链接力" width="120" /></a>
</div>
<div class="maltose-footer-row">
  <a href="https://www.foreverblog.cn/" target="_blank"><img src="https://foreverblog.cn/assets/logo/logo_en_default.png" alt="ForeverBlog" style="width:auto;height:16px;" /></a>
  <a href="https://bokehub.com/planet-shuttle" target="_blank"><img src="https://bokehub.com/assets/images/sites/logo/planet-shuttle.svg" alt="Planet Shuttle" style="height:30px!important" /></a>
  <a href="https://blogscn.fun/" title="BLOGS·CN" target="_blank"><img src="https://photo.xiangming.site/img/blogscn.png" alt="本站已加入BLOGS·CN" style="width:auto;height:15px;" /></a>
  <a href="https://www.blogplanet.cn/" target="_blank"><img src="https://www.blogplanet.cn/img/bkxq.png" alt="BlogPlanet" style="height:30px!important" /></a>
</div>
<div class="maltose-footer-row">
  <a href="https://webteleporter.top" target="_blank">WebTeleporter | 独立博客传送门</a>
</div>
<a href="http://beian.miit.gov.cn">浙ICP备20004752号-1</a>
<a href="https://icp.gov.moe/20265281.html" target="_blank">萌ICP备20265281号</a>
HTML;

    /** Built-in left sidebar modules. Titles are only used by customizer UI. */
    const BUILTIN_LEFT_SIDEBAR_MODULES = [
        'author'       => '作者卡',
        'announcement' => '公告',
        'tools'        => '工具（Tools）',
        'copyright'    => '版权',
    ];

    public static function init(): void {
        add_action('init', [self::class, 'registerSettings']);
        add_action('graphql_register_types', [self::class, 'registerGraphQL']);
        add_action('customize_register', [self::class, 'registerCustomizer']);
        add_action('customize_controls_enqueue_scripts', [self::class, 'enqueueCustomizerControls']);
    }

    public static function registerSettings(): void {
        register_setting(self::SETTINGS_GROUP, self::OPTION_HEAD_HTML, [
            'type'              => 'string',
            'sanitize_callback' => [self::class, 'sanitizeHeadHtml'],
            'default'           => self::DEFAULT_HEAD_HTML,
        ]);
        register_setting(self::SETTINGS_GROUP, self::OPTION_FOOTER_COPYRIGHT, [
            'type'              => 'string',
            'sanitize_callback' => [self::class, 'sanitizeFooterCopyright'],
            'default'           => self::DEFAULT_FOOTER_COPYRIGHT,
        ]);
        register_setting(self::SETTINGS_GROUP, self::OPTION_FOOTER_START_YEAR, [
            'type'              => 'string',
            'sanitize_callback' => [self::class, 'sanitizeFooterStartYear'],
            'default'           => self::DEFAULT_FOOTER_START_YEAR,
        ]);
        register_setting(self::SETTINGS_GROUP, self::OPTION_FOOTER_HTML, [
            'type'              => 'string',
            'sanitize_callback' => [self::class, 'sanitizeFooterHtml'],
            'default'           => self::DEFAULT_FOOTER_HTML,
        ]);
        register_setting(self::SETTINGS_GROUP, self::OPTION_LEFT_SIDEBAR, [
            'type'              => 'string',
            'sanitize_callback' => [self::class, 'sanitizeLeftSidebar'],
            'default'           => wp_json_encode(self::defaultLeftSidebar(), JSON_UNESCAPED_UNICODE),
        ]);
    }

    // ── Sanitizers ─────────────────────────────────────────────────────────

    public static function rawHtmlAllowed(): bool {
        return current_user_can('manage_options') && current_user_can('unfiltered_html');
    }

    private static function scalarString($value): string {
        return is_scalar($value) ? (string) $value : '';
    }

    /** @param mixed $value */
    public static function sanitizeRawHtml($value): string {
        if (!is_scalar($value)) {
            return '';
        }
        $raw = (string) $value;
        if (self::rawHtmlAllowed()) {
            return $raw;
        }
        return wp_kses_post($raw);
    }

    /** @param mixed $value */
    public static function sanitizeHeadHtml($value): string {
        return self::sanitizeRawHtml($value);
    }

    /** @param mixed $value */
    public static function sanitizeFooterHtml($value): string {
        return self::sanitizeRawHtml($value);
    }

    /** @param mixed $value */
    public static function sanitizeFooterCopyright($value): string {
        if (!is_scalar($value)) {
            return '';
        }
        $text = sanitize_text_field((string) $value);
        return mb_substr($text, 0, 200);
    }

    /** @param mixed $value */
    public static function sanitizeFooterStartYear($value): string {
        if (!is_scalar($value)) {
            return '';
        }
        $raw = trim((string) $value);
        if ($raw === '') {
            return '';
        }
        if (!preg_match('/^\d{4}$/', $raw)) {
            return '';
        }
        $year = (int) $raw;
        if ($year < 1970 || $year > 2100) {
            return '';
        }
        return (string) $year;
    }

    /** @param mixed $value */
    public static function sanitizeLeftSidebar($value): string {
        $config = self::normalizeLeftSidebar($value, true);
        return wp_json_encode($config, JSON_UNESCAPED_UNICODE);
    }

    public static function defaultLeftSidebar(): array {
        $modules = [];
        foreach (array_keys(self::BUILTIN_LEFT_SIDEBAR_MODULES) as $type) {
            $modules[] = [
                'id'      => $type,
                'type'    => $type,
                'enabled' => true,
                'title'   => '',
                'html'    => '',
            ];
        }
        return ['modules' => $modules];
    }

    /**
     * Normalize left sidebar config. On save ($sanitizeHtml = true) raw HTML
     * is filtered by capability; on read stored HTML is preserved verbatim.
     *
     * @param mixed $value
     */
    public static function normalizeLeftSidebar($value, bool $sanitizeHtml = false): array {
        $decoded = $value;
        if (is_string($decoded)) {
            $decoded = json_decode($decoded, true);
        }
        if (!is_array($decoded)) {
            return self::defaultLeftSidebar();
        }
        $modulesInput = isset($decoded['modules']) && is_array($decoded['modules'])
            ? $decoded['modules']
            : (self::isListArray($decoded) ? $decoded : []);
        if (!$modulesInput) {
            return self::defaultLeftSidebar();
        }

        $out = [];
        $seenIds = [];
        $seenBuiltins = [];
        $customCount = 0;
        foreach ($modulesInput as $entry) {
            if (!is_array($entry)) {
                continue;
            }
            $type = sanitize_key(self::scalarString($entry['type'] ?? ''));
            if (!isset(self::BUILTIN_LEFT_SIDEBAR_MODULES[$type]) && $type !== 'custom') {
                continue;
            }
            if ($type !== 'custom') {
                if (isset($seenBuiltins[$type])) {
                    continue;
                }
                $seenBuiltins[$type] = true;
                $out[] = [
                    'id'      => $type,
                    'type'    => $type,
                    'enabled' => array_key_exists('enabled', $entry) ? !empty($entry['enabled']) : true,
                    'title'   => '',
                    'html'    => '',
                ];
                continue;
            }
            if ($customCount >= self::MAX_CUSTOM_SIDEBAR_MODULES) {
                continue;
            }
            $id = self::sanitizeModuleId(self::scalarString($entry['id'] ?? ''));
            if ($id === '' || isset($seenIds[$id]) || isset(self::BUILTIN_LEFT_SIDEBAR_MODULES[$id])) {
                do {
                    $id = 'custom-' . substr(md5(uniqid('', true)), 0, 8);
                } while (isset($seenIds[$id]));
            }
            $seenIds[$id] = true;
            $title = mb_substr(sanitize_text_field(self::scalarString($entry['title'] ?? '')), 0, 80);
            $html = self::scalarString($entry['html'] ?? '');
            if ($sanitizeHtml) {
                $html = self::sanitizeRawHtml($html);
            }
            $out[] = [
                'id'      => $id,
                'type'    => 'custom',
                'enabled' => array_key_exists('enabled', $entry) ? !empty($entry['enabled']) : true,
                'title'   => $title,
                'html'    => $html,
            ];
            $customCount++;
        }

        // Keep built-in modules available even if an old saved list omitted one.
        foreach (array_keys(self::BUILTIN_LEFT_SIDEBAR_MODULES) as $type) {
            if (isset($seenBuiltins[$type])) {
                continue;
            }
            $out[] = [
                'id'      => $type,
                'type'    => $type,
                'enabled' => true,
                'title'   => '',
                'html'    => '',
            ];
        }
        return ['modules' => $out];
    }

    private static function isListArray(array $value): bool {
        if (function_exists('array_is_list')) {
            return array_is_list($value);
        }
        return array_keys($value) === range(0, count($value) - 1);
    }

    private static function sanitizeModuleId(string $id): string {
        $id = strtolower(trim($id));
        return preg_match('/^[a-z0-9][a-z0-9_-]{0,63}$/', $id) ? $id : '';
    }

    // ── Read helpers ───────────────────────────────────────────────────────

    public static function headHtml(): string {
        $value = get_option(self::OPTION_HEAD_HTML, self::DEFAULT_HEAD_HTML);
        return is_string($value) ? $value : self::DEFAULT_HEAD_HTML;
    }

    public static function footerCopyrightTemplate(): string {
        $value = get_option(self::OPTION_FOOTER_COPYRIGHT, self::DEFAULT_FOOTER_COPYRIGHT);
        return is_string($value) ? $value : self::DEFAULT_FOOTER_COPYRIGHT;
    }

    public static function footerStartYear(): string {
        $value = get_option(self::OPTION_FOOTER_START_YEAR, self::DEFAULT_FOOTER_START_YEAR);
        if (!is_scalar($value)) {
            return self::DEFAULT_FOOTER_START_YEAR;
        }
        return self::sanitizeFooterStartYear($value);
    }

    public static function footerHtml(): string {
        $value = get_option(self::OPTION_FOOTER_HTML, null);
        if ($value === null || $value === false) {
            return self::DEFAULT_FOOTER_HTML;
        }
        return is_string($value) ? $value : self::DEFAULT_FOOTER_HTML;
    }

    public static function renderFooterCopyright(): string {
        return self::renderCopyrightTemplate(self::footerCopyrightTemplate(), self::footerStartYear());
    }

    public static function renderCopyrightTemplate(string $template, string $startYear): string {
        $currentYear = wp_date('Y') ?: gmdate('Y');
        $startYear = self::sanitizeFooterStartYear($startYear);
        $yearDisplay = $currentYear;
        if ($startYear !== '' && (int) $startYear < (int) $currentYear) {
            $yearDisplay = $startYear . '–' . $currentYear;
        } elseif ($startYear !== '') {
            $yearDisplay = $startYear;
        }
        return strtr($template, [
            '{year}'         => $yearDisplay,
            '{startYear}'    => $startYear !== '' ? $startYear : (string) $currentYear,
            '{currentYear}'  => (string) $currentYear,
            '{siteName}'     => (string) get_bloginfo('name'),
        ]);
    }

    public static function leftSidebarConfig(): array {
        $raw = get_option(self::OPTION_LEFT_SIDEBAR, null);
        if ($raw === null || $raw === false || $raw === '') {
            return self::defaultLeftSidebar();
        }
        return self::normalizeLeftSidebar($raw, false);
    }

    /** @return array<int,array{id:string,type:string,enabled:bool,title:string,html:string}> */
    public static function leftSidebarModules(): array {
        $config = self::leftSidebarConfig();
        return isset($config['modules']) && is_array($config['modules'])
            ? array_values($config['modules'])
            : [];
    }

    /** Admin REST payload for the Maltose React "外观自定义" screen. */
    public static function adminPayload(): array {
        return [
            'head_html'           => self::headHtml(),
            'footer_copyright'    => self::footerCopyrightTemplate(),
            'footer_start_year'   => self::footerStartYear(),
            'footer_html'         => self::footerHtml(),
            'can_unfiltered_html' => self::rawHtmlAllowed(),
            'customize_url'       => admin_url('customize.php?autofocus[section]=' . self::OPTION_LEFT_SIDEBAR),
        ];
    }

    /** @param array<string,mixed> $body */
    public static function updateAdminOptions(array $body): array|WP_Error {
        // Validate everything first so a rejected field never leaves a partial save.
        $startYear = null;
        if (array_key_exists('footer_start_year', $body)) {
            $raw = trim(self::scalarString($body['footer_start_year']));
            $clean = self::sanitizeFooterStartYear($raw);
            if ($raw !== '' && $clean === '') {
                return new WP_Error(
                    'invalid_footer_start_year',
                    '页脚起始年份必须是 1970–2100 的四位年份，或留空。',
                    ['status' => 400]
                );
            }
            $startYear = $clean;
        }
        if (array_key_exists('head_html', $body)) {
            update_option(self::OPTION_HEAD_HTML, self::sanitizeHeadHtml($body['head_html']));
        }
        if (array_key_exists('footer_copyright', $body)) {
            update_option(self::OPTION_FOOTER_COPYRIGHT, self::sanitizeFooterCopyright($body['footer_copyright']));
        }
        if ($startYear !== null) {
            update_option(self::OPTION_FOOTER_START_YEAR, $startYear);
        }
        if (array_key_exists('footer_html', $body)) {
            update_option(self::OPTION_FOOTER_HTML, self::sanitizeFooterHtml($body['footer_html']));
        }
        return self::adminPayload();
    }

    private static function frontendPayloadFromValues(array $values): array {
        $copyright = self::renderCopyrightTemplate(
            (string) ($values['footer_copyright'] ?? self::DEFAULT_FOOTER_COPYRIGHT),
            (string) ($values['footer_start_year'] ?? self::DEFAULT_FOOTER_START_YEAR)
        );
        $sidebar = self::normalizeLeftSidebar($values['left_sidebar'] ?? self::defaultLeftSidebar(), false);
        $payload = [
            'customHeadHtml'     => (string) ($values['head_html'] ?? ''),
            'footerCopyright'    => $copyright,
            'footerHtml'         => (string) ($values['footer_html'] ?? self::DEFAULT_FOOTER_HTML),
            'leftSidebarModules' => $sidebar['modules'] ?? [],
        ];
        // Only include navMenu when the request actually carried nav fields,
        // so a stale Customizer client that posts the old five fields cannot
        // accidentally hide the published navigation in preview.
        if (array_key_exists('nav_menu', $values) || array_key_exists('nav_menu_snapshot', $values)) {
            $rawChoice = $values['nav_menu'] ?? MaltoseSiteConfig::DEFAULT_NAV_MENU;
            $choice = MaltoseSiteConfig::sanitizeNavMenu(is_scalar($rawChoice) ? (string) $rawChoice : '');
            $payload['navMenu'] = $choice === '0'
                ? null
                : MaltoseSiteConfig::sanitizeNavMenuSnapshot($values['nav_menu_snapshot'] ?? null);
        }
        return $payload;
    }

    // ── Customizer preview drafts ──────────────────────────────────────────

    public static function previewTransientKey(string $token): string {
        return self::PREVIEW_TRANSIENT_PREFIX . $token;
    }

    public static function isValidPreviewToken(string $token): bool {
        return (bool) preg_match('/^[A-Za-z0-9_-]{16,96}$/', $token);
    }

    /** @param array<string,mixed> $values raw control values */
    public static function savePreviewDraft(string $token, array $values): ?array {
        if (!self::isValidPreviewToken($token)) {
            return null;
        }
        $sanitized = [
            'head_html'         => self::sanitizeHeadHtml($values['head_html'] ?? ''),
            'footer_copyright'  => self::sanitizeFooterCopyright($values['footer_copyright'] ?? ''),
            'footer_start_year' => self::sanitizeFooterStartYear($values['footer_start_year'] ?? ''),
            'footer_html'       => self::sanitizeFooterHtml($values['footer_html'] ?? ''),
            'left_sidebar'      => self::sanitizeLeftSidebar($values['left_sidebar'] ?? self::defaultLeftSidebar()),
        ];
        if (array_key_exists('nav_menu', $values)) {
            $sanitized['nav_menu'] = is_scalar($values['nav_menu']) ? (string) $values['nav_menu'] : '';
        }
        if (array_key_exists('nav_menu_snapshot', $values)) {
            $sanitized['nav_menu_snapshot'] = $values['nav_menu_snapshot'];
        }
        $payload = self::frontendPayloadFromValues($sanitized);
        set_transient(self::previewTransientKey($token), [
            'userId'  => get_current_user_id(),
            'payload' => $payload,
        ], self::PREVIEW_TTL);
        return $payload;
    }

    public static function getPreviewDraft(string $token): ?array {
        if (!self::isValidPreviewToken($token)) {
            return null;
        }
        $draft = get_transient(self::previewTransientKey($token));
        if (!is_array($draft) || !isset($draft['payload']) || !is_array($draft['payload'])) {
            return null;
        }
        return $draft['payload'];
    }

    public static function deletePreviewDraft(string $token): void {
        if (self::isValidPreviewToken($token)) {
            delete_transient(self::previewTransientKey($token));
        }
    }

    public static function verifySignedRequest(): bool {
        // Same shared-secret header scheme used by document slots / notifications.
        return class_exists('MaltoseDocumentSlots') && MaltoseDocumentSlots::canRead();
    }

    // ── GraphQL ────────────────────────────────────────────────────────────

    public static function registerGraphQL(): void {
        if (!function_exists('register_graphql_object_type')) {
            return;
        }
        register_graphql_object_type('MaltoseLeftSidebarModule', [
            'description' => __('左侧栏模块配置。', 'maltose'),
            'fields'      => [
                'id'      => ['type' => 'String'],
                'type'    => ['type' => 'String'],
                'enabled' => ['type' => 'Boolean'],
                'title'   => ['type' => 'String'],
                'html'    => ['type' => 'String'],
            ],
        ]);
        register_graphql_field('MaltoseSiteConfig', 'customHeadHtml', [
            'type'        => 'String',
            'description' => __('页首 <head> 自定义代码。', 'maltose'),
            'resolve'     => static fn() => self::headHtml(),
        ]);
        register_graphql_field('MaltoseSiteConfig', 'footerCopyright', [
            'type'        => 'String',
            'description' => __('已解析年份占位符的页脚版权文案。', 'maltose'),
            'resolve'     => static fn() => self::renderFooterCopyright(),
        ]);
        register_graphql_field('MaltoseSiteConfig', 'footerHtml', [
            'type'        => 'String',
            'description' => __('页脚自定义 HTML。', 'maltose'),
            'resolve'     => static fn() => self::footerHtml(),
        ]);
        register_graphql_field('MaltoseSiteConfig', 'leftSidebarModules', [
            'type'        => ['list_of' => 'MaltoseLeftSidebarModule'],
            'description' => __('左侧栏模块列表（有序）。', 'maltose'),
            'resolve'     => static fn() => self::leftSidebarModules(),
        ]);
    }

    // ── WordPress Customizer ───────────────────────────────────────────────

    public static function registerCustomizer($wp_customize): void {
        if (!($wp_customize instanceof WP_Customize_Manager)) {
            return;
        }
        $wp_customize->add_panel('maltose_customization', [
            'title'    => __('Maltose 主题自定义', 'maltose'),
            'priority' => 20,
        ]);

        $filterNotice = self::rawHtmlAllowed()
            ? ''
            : ' ' . esc_html__('当前账号没有 unfiltered_html 权限，保存时脚本/样式等标签会被过滤。', 'maltose');
        $wp_customize->add_section('maltose_head', [
            'title'       => __('页首 Head 代码', 'maltose'),
            'panel'       => 'maltose_customization',
            'priority'    => 10,
            'description' => esc_html__('代码会原样输出到所有页面的 </head> 前，请仅使用管理员信任的脚本和样式。', 'maltose') . $filterNotice,
        ]);
        $wp_customize->add_section('maltose_footer', [
            'title'       => __('页脚', 'maltose'),
            'panel'       => 'maltose_customization',
            'priority'    => 20,
            'description' => esc_html__('版权文案支持 {year} / {startYear} / {currentYear} / {siteName} 占位符；自定义 HTML 区块会在版权行下方渲染。', 'maltose') . $filterNotice,
        ]);
        $wp_customize->add_section(self::OPTION_LEFT_SIDEBAR, [
            'title'       => __('左侧栏模块', 'maltose'),
            'panel'       => 'maltose_customization',
            'priority'    => 30,
            'description' => __('调整桌面端左侧栏模块的启用状态与顺序，可添加包含标题和 HTML 的自定义模块。移动端不显示左侧栏。', 'maltose'),
        ]);
        $wp_customize->add_section('maltose_nav', [
            'title'       => __('顶部导航', 'maltose'),
            'panel'       => 'maltose_customization',
            'priority'    => 40,
            'description' => __('选择前台顶栏使用的菜单，并在右侧实时预览。菜单项内容在「外观 → 菜单」中维护；默认跟随主题的主菜单位置，选择「不显示」会隐藏顶栏导航。', 'maltose'),
        ]);

        $settings = [
            self::OPTION_HEAD_HTML => [
                'default'           => self::DEFAULT_HEAD_HTML,
                'sanitize_callback' => [self::class, 'sanitizeHeadHtml'],
            ],
            self::OPTION_FOOTER_COPYRIGHT => [
                'default'           => self::DEFAULT_FOOTER_COPYRIGHT,
                'sanitize_callback' => [self::class, 'sanitizeFooterCopyright'],
            ],
            self::OPTION_FOOTER_START_YEAR => [
                'default'           => self::DEFAULT_FOOTER_START_YEAR,
                'sanitize_callback' => [self::class, 'sanitizeFooterStartYear'],
            ],
            self::OPTION_FOOTER_HTML => [
                'default'           => self::DEFAULT_FOOTER_HTML,
                'sanitize_callback' => [self::class, 'sanitizeFooterHtml'],
            ],
            self::OPTION_LEFT_SIDEBAR => [
                'default'           => wp_json_encode(self::defaultLeftSidebar(), JSON_UNESCAPED_UNICODE),
                'sanitize_callback' => [self::class, 'sanitizeLeftSidebar'],
            ],
            MaltoseSiteConfig::OPTION_NAV_MENU => [
                'default'           => MaltoseSiteConfig::DEFAULT_NAV_MENU,
                'sanitize_callback' => [MaltoseSiteConfig::class, 'sanitizeNavMenu'],
            ],
        ];
        foreach ($settings as $id => $config) {
            $wp_customize->add_setting($id, [
                'default'           => $config['default'],
                'type'              => 'option',
                'capability'        => 'manage_options',
                'sanitize_callback' => $config['sanitize_callback'],
                // Preview is driven by our draft-token bridge (auto refresh);
                // postMessage prevents core from refreshing before the draft POST lands.
                'transport'         => 'postMessage',
            ]);
        }

        $wp_customize->add_control(self::OPTION_HEAD_HTML, [
            'label'       => __('Head 自定义代码', 'maltose'),
            'description' => esc_html__('例如：<script src="https://example.com/lib.js"></script>、<link rel="stylesheet" href="...">、meta 验证标签。', 'maltose'),
            'section'     => 'maltose_head',
            'settings'    => self::OPTION_HEAD_HTML,
            'type'        => 'textarea',
            'input_attrs' => ['rows' => 8, 'class' => 'code'],
        ]);
        $wp_customize->add_control(self::OPTION_FOOTER_COPYRIGHT, [
            'label'       => __('版权文案', 'maltose'),
            'description' => __('支持 {year}（起始年–当前年）、{startYear}、{currentYear}、{siteName}。', 'maltose'),
            'section'     => 'maltose_footer',
            'settings'    => self::OPTION_FOOTER_COPYRIGHT,
            'type'        => 'text',
        ]);
        $wp_customize->add_control(self::OPTION_FOOTER_START_YEAR, [
            'label'       => __('起始年份', 'maltose'),
            'description' => __('例如 2016；留空时 {year} 只显示当前年份。', 'maltose'),
            'section'     => 'maltose_footer',
            'settings'    => self::OPTION_FOOTER_START_YEAR,
            'type'        => 'number',
            'input_attrs' => ['min' => 1970, 'max' => 2100, 'step' => 1],
        ]);
        $wp_customize->add_control(self::OPTION_FOOTER_HTML, [
            'label'       => __('页脚自定义 HTML', 'maltose'),
            'description' => __('支持原始 HTML（如友链徽章、备案号、脚本）；留空可隐藏默认徽章区块。', 'maltose'),
            'section'     => 'maltose_footer',
            'settings'    => self::OPTION_FOOTER_HTML,
            'type'        => 'textarea',
            'input_attrs' => ['rows' => 10, 'class' => 'code'],
        ]);

        if (class_exists('WP_Customize_Control')) {
            require_once __DIR__ . '/class-customization-control.php';
            $wp_customize->add_control(new MaltoseLeftSidebarControl($wp_customize, self::OPTION_LEFT_SIDEBAR, [
                'section'  => self::OPTION_LEFT_SIDEBAR,
                'settings' => self::OPTION_LEFT_SIDEBAR,
                'label'    => __('左侧栏模块', 'maltose'),
            ]));
        }

        $navChoices = [
            MaltoseSiteConfig::DEFAULT_NAV_MENU => __('跟随主菜单位置', 'maltose'),
            '0'                                 => __('不显示', 'maltose'),
        ];
        foreach (wp_get_nav_menus() as $menu) {
            if ($menu instanceof WP_Term) {
                $navChoices[(string) $menu->term_id] = (string) $menu->name;
            }
        }
        $wp_customize->add_control(MaltoseSiteConfig::OPTION_NAV_MENU, [
            'label'       => __('顶部导航菜单', 'maltose'),
            'description' => __('菜单内容在「外观 → 菜单」中维护；这里只决定使用哪一个。', 'maltose'),
            'section'     => 'maltose_nav',
            'settings'    => MaltoseSiteConfig::OPTION_NAV_MENU,
            'type'        => 'select',
            'choices'     => $navChoices,
        ]);
    }

    public static function enqueueCustomizerControls(): void {
        $base = get_template_directory_uri() . '/assets/customizer';
        $dir = __DIR__ . '/../assets/customizer';
        wp_enqueue_style(
            'maltose-customizer-controls',
            $base . '/customizer-controls.css',
            [],
            is_file($dir . '/customizer-controls.css') ? (string) filemtime($dir . '/customizer-controls.css') : '1'
        );
        wp_enqueue_script(
            'maltose-customizer-controls',
            $base . '/customizer-controls.js',
            ['jquery', 'customize-controls'],
            is_file($dir . '/customizer-controls.js') ? (string) filemtime($dir . '/customizer-controls.js') : '1',
            true
        );
        $token = wp_generate_password(32, false, false);
        wp_localize_script('maltose-customizer-controls', 'maltoseCustomizerConfig', [
            'restUrl'      => esc_url_raw(rest_url('maltose/v1')),
            'nonce'        => wp_create_nonce('wp_rest'),
            'previewToken' => $token,
            'modulesDefault' => self::defaultLeftSidebar(),
            'builtinLabels' => array_map(
                static fn(string $label): string => __($label, 'maltose'),
                self::BUILTIN_LEFT_SIDEBAR_MODULES
            ),
            'i18n' => [
                'customModule' => __('自定义模块', 'maltose'),
                'moveUp' => __('上移模块', 'maltose'),
                'moveDown' => __('下移模块', 'maltose'),
                'remove' => __('删除', 'maltose'),
                'title' => __('标题', 'maltose'),
                'titlePlaceholder' => __('可选，例如：友情链接', 'maltose'),
                'htmlPlaceholder' => __('<a href="...">链接</a>', 'maltose'),
                'copyrightHelp' => __('使用页脚设置中的版权文案与年份。', 'maltose'),
                'addModule' => __('+ 添加自定义模块', 'maltose'),
            ],
        ]);
    }
}

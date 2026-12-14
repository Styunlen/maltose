<?php
/**
 * Maltose — HTML email layout (Argon-inspired, Maltose mint accent).
 *
 * Inline CSS only; no external images or stylesheets. Used by comment
 * notifications and by the email OTP (code block variant).
 */

defined('ABSPATH') || exit;

class MaltoseMailTemplate {

    const ACCENT = '#00f0a0';
    const ACCENT_TEXT = '#0b1f17';
    const LINK = '#0a8f66';
    const FONT = "-apple-system,BlinkMacSystemFont,'Segoe UI','PingFang SC','Hiragino Sans GB','Microsoft YaHei',sans-serif";

    /**
     * @param array{
     *   title:string,
     *   intro?:string,
     *   items?:array<int,array{actor?:string,excerpt?:string,url?:string}>,
     *   code?:string,
     *   action?:array{label:string,url:string},
     *   footer?:string,
     *   unsubscribe?:string,
     *   settings?:string
     * } $args
     */
    public static function render(array $args): string {
        $site = wp_specialchars_decode(get_bloginfo('name'), ENT_QUOTES);
        $title = (string) ($args['title'] ?? $site);
        $intro = (string) ($args['intro'] ?? '');
        $items = is_array($args['items'] ?? null) ? $args['items'] : [];
        $code = (string) ($args['code'] ?? '');
        $action = is_array($args['action'] ?? null) ? $args['action'] : null;
        $footer = (string) ($args['footer'] ?? '');
        $unsubscribe = (string) ($args['unsubscribe'] ?? '');
        $settings = (string) ($args['settings'] ?? '');

        $itemHtml = '';
        foreach ($items as $item) {
            $actor = trim((string) ($item['actor'] ?? ''));
            $excerpt = trim((string) ($item['excerpt'] ?? ''));
            $url = (string) ($item['url'] ?? '');
            $actorHtml = $actor !== ''
                ? '<strong style="color:' . self::LINK . ';">@' . esc_html($actor) . '</strong> '
                : '';
            $excerptHtml = $excerpt !== ''
                ? nl2br(esc_html($excerpt))
                : '';
            $linkHtml = $url !== ''
                ? '<div style="margin-top:10px;"><a href="' . esc_url($url) . '" style="color:' . self::LINK . ';font-size:13px;text-decoration:none;">查看这条评论 →</a></div>'
                : '';
            $itemHtml .= '<div style="border-left:3px solid rgba(0,0,0,.12);background:rgba(0,0,0,.035);border-radius:8px;padding:14px 18px;margin:0 0 12px;">'
                . '<div style="font-size:15px;line-height:1.7;color:#27272a;">' . $actorHtml . $excerptHtml . '</div>'
                . $linkHtml
                . '</div>';
        }

        $codeHtml = $code !== ''
            ? '<div style="margin:22px 0;text-align:center;">'
                . '<div style="display:inline-block;background:#0b1f17;color:' . self::ACCENT . ';font:700 30px/1.2 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;letter-spacing:0.22em;padding:16px 26px;border-radius:12px;">' . esc_html($code) . '</div>'
                . '</div>'
            : '';

        $actionHtml = '';
        if ($action && !empty($action['url'])) {
            $actionHtml = '<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin:26px 0 18px;"><tr><td align="center">'
                . '<a href="' . esc_url((string) $action['url']) . '" style="display:inline-block;background:' . self::ACCENT . ';color:' . self::ACCENT_TEXT . ';font-size:15px;font-weight:700;text-decoration:none;padding:13px 26px;border-radius:10px;">'
                . esc_html((string) ($action['label'] ?? '查看')) . '</a>'
                . '</td></tr></table>';
        }

        $links = [];
        if ($unsubscribe !== '') {
            $links[] = '<a href="' . esc_url($unsubscribe) . '" style="color:#71717a;text-decoration:underline;">退订这类邮件</a>';
        }
        if ($settings !== '') {
            $links[] = '<a href="' . esc_url($settings) . '" style="color:#71717a;text-decoration:underline;">管理通知设置</a>';
        }
        $linksHtml = $links
            ? '<div style="margin-top:22px;font-size:12px;line-height:1.8;color:#71717a;text-align:center;">' . implode(' · ', $links) . '</div>'
            : '';

        $footerHtml = $footer !== ''
            ? '<div style="margin-top:14px;font-size:12px;line-height:1.7;color:#a1a1aa;text-align:center;">' . esc_html($footer) . '</div>'
            : '';

        return '<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>'
            . '<body style="margin:0;padding:0;background:#f4f4f5;font-family:' . self::FONT . ';">'
            . '<div style="background:#f4f4f5;padding:28px 14px 40px;">'
            . '<div style="max-width:620px;margin:0 auto;background:#ffffff;border:1px solid #e4e4e7;border-radius:14px;box-shadow:0 15px 35px rgba(50,50,93,.08),0 5px 15px rgba(0,0,0,.05);padding:36px 32px;">'
            . '<div style="font-size:13px;font-weight:700;letter-spacing:.14em;text-transform:uppercase;color:#a1a1aa;text-align:center;">' . esc_html($site) . '</div>'
            . '<h1 style="margin:12px 0 0;font-size:24px;line-height:1.35;color:#111111;text-align:center;font-weight:800;">' . esc_html($title) . '</h1>'
            . '<div style="width:120px;height:1px;background:#e4e4e7;margin:22px auto 24px;"></div>'
            . ($intro !== '' ? '<p style="margin:0 0 18px;font-size:15px;line-height:1.7;color:#3f3f46;">' . nl2br(esc_html($intro)) . '</p>' : '')
            . $codeHtml
            . $itemHtml
            . $actionHtml
            . ($linksHtml !== '' || $footerHtml !== ''
                ? '<div style="border-top:1px solid #f0f0f1;margin-top:26px;padding-top:16px;">' . $linksHtml . $footerHtml . '</div>'
                : '')
            . '</div>'
            . '</div>'
            . '</body></html>';
    }

    public static function send(string $to, string $subject, string $html): bool {
        $to = sanitize_email($to);
        if (!is_email($to)) {
            return false;
        }
        $subject = wp_strip_all_tags($subject);
        return (bool) wp_mail(
            $to,
            $subject,
            $html,
            ['Content-Type: text/html; charset=UTF-8']
        );
    }

    /** Login OTP email using the same card layout. */
    public static function otp(string $code, int $ttlMinutes): string {
        return self::render([
            'title' => '登录验证码',
            'intro' => '你正在登录' . wp_specialchars_decode(get_bloginfo('name'), ENT_QUOTES) . '，请在页面中输入下面的验证码。',
            'code' => $code,
            'footer' => '验证码 ' . max(1, $ttlMinutes) . ' 分钟内有效。如果不是你本人操作，请忽略此邮件。',
        ]);
    }
}

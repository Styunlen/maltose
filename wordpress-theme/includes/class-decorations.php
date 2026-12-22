<?php
/**
 * Maltose — Seasonal site decorations.
 *
 * Stores development and production configurations in separate versioned WP
 * options and exposes signed reads for the Astro front end plus admin-only
 * writes and short-lived preview drafts. Rules are computed entirely in the
 * shared TypeScript core; this class owns validation, persistence, preview
 * isolation and production change notifications.
 */

defined('ABSPATH') || exit;

class MaltoseDecorations {

    const OPTION_DEV        = 'maltose_decorations_dev';
    const OPTION_PRODUCTION = 'maltose_decorations_production';
    const PREVIEW_PREFIX    = 'maltose_decoration_preview_';
    const PREVIEW_TTL       = 3600;
    const MAX_RULES         = 40;

    /** @var array<string,mixed>|null */
    private static $manifest = null;

    public static function init(): void {
        add_action('update_option_timezone_string', [self::class, 'onTimezoneChanged'], 10, 2);
        add_action('update_option_gmt_offset', [self::class, 'onTimezoneChanged'], 10, 2);
    }

    /** @return array<string,mixed> */
    public static function manifest(): array {
        if (self::$manifest !== null) {
            return self::$manifest;
        }
        $path = __DIR__ . '/decorations-packs.json';
        $raw = is_readable($path) ? file_get_contents($path) : false;
        $decoded = is_string($raw) ? json_decode($raw, true) : null;
        if (!is_array($decoded) || !isset($decoded['packs']) || !is_array($decoded['packs'])) {
            self::$manifest = ['schemaVersion' => 1, 'packs' => []];
            return self::$manifest;
        }
        self::$manifest = $decoded;
        return self::$manifest;
    }

    /** @return array<string,mixed>|null */
    private static function manifestPack(string $id): ?array {
        foreach (self::manifest()['packs'] as $pack) {
            if (is_array($pack) && ($pack['id'] ?? '') === $id) {
                return $pack;
            }
        }
        return null;
    }

    private static function optionName(string $env): ?string {
        if ($env === 'dev') return self::OPTION_DEV;
        if ($env === 'production') return self::OPTION_PRODUCTION;
        return null;
    }

    /** @return array<string,mixed> */
    private static function defaultPackConfig(string $id): array {
        $pack = self::manifestPack($id);
        $settings = [];
        foreach ((array) ($pack['fields'] ?? []) as $field) {
            if (is_array($field) && isset($field['key'])) {
                $settings[(string) $field['key']] = $field['default'] ?? null;
            }
        }
        return [
            'id'          => $id,
            'autoEnabled' => false,
            'settings'    => $settings,
            'rules'       => [],
        ];
    }

    /** @return array<string,mixed> */
    public static function defaultConfig(): array {
        $packs = [];
        foreach (self::manifest()['packs'] as $pack) {
            if (is_array($pack) && isset($pack['id'])) {
                $packs[] = self::defaultPackConfig((string) $pack['id']);
            }
        }
        return [
            'schemaVersion' => 1,
            'mode'          => 'off',
            'manualPackId'  => null,
            'manualSince'   => null,
            'revision'      => 0,
            'updatedAt'     => 0,
            'packs'         => $packs,
        ];
    }

    /** @return array<string,mixed> */
    public static function timezonePayload(): array {
        $timezoneString = (string) get_option('timezone_string', '');
        if ($timezoneString !== '') {
            return ['kind' => 'iana', 'name' => $timezoneString];
        }
        $offset = (float) get_option('gmt_offset', 0);
        return ['kind' => 'fixed', 'offsetMinutes' => (int) round($offset * 60)];
    }

    private static function isValidLocalDate(mixed $value): bool {
        if (!is_array($value)) return false;
        $year = $value['year'] ?? null;
        $month = $value['month'] ?? null;
        $day = $value['day'] ?? null;
        if (!is_int($year) || !is_int($month) || !is_int($day)) return false;
        if ($year < 1900 || $year > 2200) return false;
        return checkdate($month, $day, $year);
    }

    private static function isValidMinute(mixed $value): bool {
        return is_int($value) && $value >= 0 && $value <= 1439;
    }

    private static function isValidLocalDateTime(mixed $value): bool {
        return is_array($value)
            && self::isValidLocalDate($value)
            && self::isValidMinute($value['minute'] ?? null);
    }

    private static function localDateTimeOrder(array $value): int {
        return ((int) $value['year'] * 100000000)
            + ((int) $value['month'] * 1000000)
            + ((int) $value['day'] * 10000)
            + ((int) $value['minute']);
    }

    private static function solarOrder(array $value): int {
        return (((int) $value['month'] * 32 + (int) $value['day']) * 1440)
            + (int) $value['minute'];
    }

    /** @param array<int,array{path:string,message:string}> $errors */
    private static function pushError(array &$errors, string $path, string $message): void {
        $errors[] = ['path' => $path, 'message' => $message];
    }

    /** @return array{0:?array<int,string>,1:array<int,string>} */
    private static function normalizeSettings(array $pack, mixed $raw, array &$errors, bool $strict, string $path): array|false {
        $before = count($errors);
        $source = is_array($raw) ? $raw : [];
        $settings = [];
        $allowedKeys = [];
        foreach ((array) ($pack['fields'] ?? []) as $field) {
            if (!is_array($field) || !isset($field['key'])) continue;
            $key = (string) $field['key'];
            $allowedKeys[] = $key;
            $value = $source[$key] ?? null;
            $type = $field['type'] ?? '';
            if ($type === 'toggle') {
                if (is_bool($value)) {
                    $settings[$key] = $value;
                } else {
                    if ($strict) self::pushError($errors, $path . '.' . $key, (string) ($field['label'] ?? $key) . '必须是开关值');
                    $settings[$key] = (bool) ($field['default'] ?? false);
                }
            } elseif ($type === 'select') {
                $allowed = [];
                foreach ((array) ($field['options'] ?? []) as $option) {
                    if (is_array($option) && isset($option['value'])) {
                        $allowed[] = (string) $option['value'];
                    }
                }
                if (is_string($value) && in_array($value, $allowed, true)) {
                    $settings[$key] = $value;
                } else {
                    if ($strict) self::pushError($errors, $path . '.' . $key, (string) ($field['label'] ?? $key) . '选项无效');
                    $settings[$key] = (string) ($field['default'] ?? '');
                }
            } elseif ($type === 'range') {
                if (!is_int($value) || $value < (int) ($field['min'] ?? 0) || $value > (int) ($field['max'] ?? 0)) {
                    if ($strict) self::pushError($errors, $path . '.' . $key, (string) ($field['label'] ?? $key) . '超出范围');
                    $settings[$key] = $field['default'] ?? 0;
                } else {
                    $settings[$key] = $value;
                }
            } else {
                if ($strict) self::pushError($errors, $path . '.' . $key, '未知参数类型');
                $settings[$key] = $field['default'] ?? null;
            }
        }
        if ($strict && is_array($raw)) {
            foreach (array_keys($raw) as $key) {
                if (!in_array((string) $key, $allowedKeys, true)) {
                    self::pushError($errors, $path . '.' . $key, '未知装饰参数');
                }
            }
        }
        return count($errors) === $before || !$strict ? $settings : false;
    }

    /** @return ?array<string,mixed> */
    private static function normalizeLunarEndpoint(mixed $raw, string $path, array &$errors, bool $strict): ?array {
        if (!is_array($raw)) {
            if ($strict) self::pushError($errors, $path, '农历日期必须是对象');
            return null;
        }
        $before = count($errors);
        $month = $raw['month'] ?? null;
        $day = $raw['day'] ?? null;
        $leap = $raw['leap'] ?? null;
        $minute = $raw['minute'] ?? null;
        if (!is_int($month) || $month < 1 || $month > 12) {
            if ($strict) self::pushError($errors, $path . '.month', '农历月份必须在 1–12 之间');
        }
        if ($day !== 'last' && (!is_int($day) || $day < 1 || $day > 30)) {
            if ($strict) self::pushError($errors, $path . '.day', '农历日必须是 1–30 或月末');
        }
        if (!in_array($leap, ['common', 'leap', 'both'], true)) {
            if ($strict) self::pushError($errors, $path . '.leap', '闰月选项无效');
        }
        if (!self::isValidMinute($minute)) {
            if ($strict) self::pushError($errors, $path . '.minute', '时间必须在 00:00–23:59 之间');
        }
        if (!$strict && (
            !is_int($month) || !is_int($minute) || !in_array($leap, ['common', 'leap', 'both'], true)
            || ($day !== 'last' && !is_int($day))
        )) {
            return null;
        }
        if (count($errors) > $before) return null;
        return ['month' => $month, 'day' => $day, 'leap' => $leap, 'minute' => $minute];
    }

    /** @return ?array<string,mixed> */
    private static function normalizeRule(mixed $raw, int $index, string $path, array &$errors, bool $strict, array &$seenIds): ?array {
        if (!is_array($raw)) {
            self::pushError($errors, $path, '日程规则必须是对象');
            return null;
        }
        $before = count($errors);
        $id = isset($raw['id']) && is_string($raw['id']) ? trim($raw['id']) : '';
        if (!preg_match('/^[A-Za-z0-9_-]{1,64}$/', $id)) {
            if ($strict) self::pushError($errors, $path . '.id', '规则 ID 格式无效');
            $candidate = 'rule-' . ($index + 1);
            $suffix = 1;
            while (isset($seenIds[$candidate])) {
                $candidate = 'rule-' . ($index + 1) . '-' . $suffix++;
            }
            $id = $candidate;
        }
        if (isset($seenIds[$id])) {
            self::pushError($errors, $path . '.id', '规则 ID 不能重复');
        }
        $seenIds[$id] = true;
        $label = null;
        if (isset($raw['label'])) {
            if (is_string($raw['label'])) {
                $trimmed = trim($raw['label']);
                $label = $trimmed === '' ? null : mb_substr($trimmed, 0, 80);
            } elseif ($strict) {
                self::pushError($errors, $path . '.label', '规则名称必须是文字');
            }
        }
        $enabled = true;
        if (isset($raw['enabled'])) {
            if (is_bool($raw['enabled'])) {
                $enabled = $raw['enabled'];
            } elseif ($strict) {
                self::pushError($errors, $path . '.enabled', '启用状态必须是布尔值');
            }
        }
        $type = $raw['type'] ?? null;
        $common = ['id' => $id, 'enabled' => $enabled];
        if ($label !== null) $common['label'] = $label;

        if ($type === 'once') {
            $start = $raw['start'] ?? null;
            $end = $raw['end'] ?? null;
            $startOk = self::isValidLocalDateTime($start);
            $endOk = self::isValidLocalDateTime($end);
            if (!$startOk && $strict) self::pushError($errors, $path . '.start', '开始时间无效');
            if (!$endOk && $strict) self::pushError($errors, $path . '.end', '结束时间无效');
            if ($startOk && $endOk && self::localDateTimeOrder($end) <= self::localDateTimeOrder($start)) {
                self::pushError($errors, $path . '.end', '结束时间必须晚于开始时间');
            }
            if (!$startOk || !$endOk || count($errors) > $before) return null;
            return $common + ['type' => 'once', 'start' => [
                'year' => (int) $start['year'], 'month' => (int) $start['month'], 'day' => (int) $start['day'], 'minute' => (int) $start['minute'],
            ], 'end' => [
                'year' => (int) $end['year'], 'month' => (int) $end['month'], 'day' => (int) $end['day'], 'minute' => (int) $end['minute'],
            ]];
        }
        if ($type === 'solar-annual') {
            $start = $raw['start'] ?? null;
            $end = $raw['end'] ?? null;
            $validPart = static function (mixed $part): bool {
                if (!is_array($part)) return false;
                $month = $part['month'] ?? null;
                $day = $part['day'] ?? null;
                $minute = $part['minute'] ?? null;
                if (!is_int($month) || $month < 1 || $month > 12) return false;
                if (!is_int($day) || $day < 1 || !checkdate($month, $day, 2024)) return false;
                return is_int($minute) && $minute >= 0 && $minute <= 1439;
            };
            $startOk = $validPart($start);
            $endOk = $validPart($end);
            if (!$startOk && $strict) self::pushError($errors, $path . '.start', '每年开始日期或时间无效');
            if (!$endOk && $strict) self::pushError($errors, $path . '.end', '每年结束日期或时间无效');
            if ($startOk && $endOk && self::solarOrder($start) === self::solarOrder($end)) {
                self::pushError($errors, $path . '.end', '结束时间不能与开始时间相同');
            }
            if (!$startOk || !$endOk || count($errors) > $before) return null;
            return $common + ['type' => 'solar-annual', 'start' => [
                'month' => (int) $start['month'], 'day' => (int) $start['day'], 'minute' => (int) $start['minute'],
            ], 'end' => [
                'month' => (int) $end['month'], 'day' => (int) $end['day'], 'minute' => (int) $end['minute'],
            ]];
        }
        if ($type === 'lunar-annual') {
            $start = self::normalizeLunarEndpoint($raw['start'] ?? null, $path . '.start', $errors, $strict);
            $end = self::normalizeLunarEndpoint($raw['end'] ?? null, $path . '.end', $errors, $strict);
            if ($start && $end && $start === $end) {
                self::pushError($errors, $path . '.end', '农历结束不能与开始完全相同');
            }
            if (!$start || !$end || count($errors) > $before) return null;
            return $common + ['type' => 'lunar-annual', 'start' => $start, 'end' => $end];
        }
        if ($type === 'every-days') {
            $start = $raw['start'] ?? null;
            $startOk = self::isValidLocalDateTime($start);
            if (!$startOk && $strict) self::pushError($errors, $path . '.start', '首次开始时间无效');
            $interval = $raw['intervalDays'] ?? null;
            $duration = $raw['durationMinutes'] ?? null;
            $intervalOk = is_int($interval) && $interval >= 1 && $interval <= 366;
            $durationOk = is_int($duration) && $duration >= 1 && $duration <= 30 * 1440;
            if (!$intervalOk && $strict) self::pushError($errors, $path . '.intervalDays', '重复间隔必须是 1–366 天');
            if (!$durationOk && $strict) self::pushError($errors, $path . '.durationMinutes', '每次持续时长必须在 1 分钟–30 天之间');
            if ($intervalOk && $durationOk && $duration >= $interval * 1440) {
                self::pushError($errors, $path . '.durationMinutes', '每次持续时长必须短于重复间隔，避免规则自身重叠');
            }
            $until = null;
            if (array_key_exists('until', $raw) && $raw['until'] !== null) {
                if (!self::isValidLocalDate($raw['until'])) {
                    if ($strict) self::pushError($errors, $path . '.until', '截止日期无效');
                } else {
                    $until = $raw['until'];
                    if ($startOk) {
                        $startDate = ['year' => $start['year'], 'month' => $start['month'], 'day' => $start['day']];
                        if (self::localDateTimeOrder($until + ['minute' => 0]) < self::localDateTimeOrder($startDate + ['minute' => 0])) {
                            self::pushError($errors, $path . '.until', '截止日期不能早于首次开始日期');
                        }
                    }
                }
            }
            if (!$startOk || !$intervalOk || !$durationOk || count($errors) > $before) return null;
            $result = $common + ['type' => 'every-days', 'start' => [
                'year' => (int) $start['year'], 'month' => (int) $start['month'], 'day' => (int) $start['day'], 'minute' => (int) $start['minute'],
            ], 'durationMinutes' => $duration, 'intervalDays' => $interval];
            $result['until'] = $until;
            return $result;
        }
        self::pushError($errors, $path . '.type', '未知的日程类型');
        return null;
    }

    /**
     * @return array{config:array<string,mixed>,errors:array<int,array{path:string,message:string}>}
     */
    public static function normalizeConfig(mixed $raw, bool $strict = false): array {
        $errors = [];
        $defaults = self::defaultConfig();
        if (!is_array($raw)) {
            if ($strict) self::pushError($errors, '', '配置必须是对象');
            return ['config' => $defaults, 'errors' => $errors];
        }
        $mode = $raw['mode'] ?? null;
        if (!in_array($mode, ['off', 'manual', 'schedule'], true)) {
            self::pushError($errors, 'mode', '全站模式无效');
            $mode = 'off';
        }
        $manualPackId = isset($raw['manualPackId']) && is_string($raw['manualPackId']) ? $raw['manualPackId'] : null;
        if ($manualPackId !== null && $manualPackId !== '' && self::manifestPack($manualPackId) === null) {
            self::pushError($errors, 'manualPackId', '手动指定的装饰包不存在');
            $manualPackId = null;
        }
        if ($manualPackId === '') $manualPackId = null;
        if ($mode === 'manual' && $manualPackId === null) {
            self::pushError($errors, 'manualPackId', '手动模式必须指定一个装饰包');
        }
        $manualSince = isset($raw['manualSince']) && is_int($raw['manualSince']) && $raw['manualSince'] >= 0
            ? $raw['manualSince'] : null;
        $rawPacks = $raw['packs'] ?? [];
        if (!is_array($rawPacks) || !array_is_list($rawPacks)) {
            self::pushError($errors, 'packs', '装饰包配置必须是数组');
            $rawPacks = [];
        }
        $byId = [];
        foreach ($rawPacks as $i => $item) {
            if (!is_array($item) || !isset($item['id']) || !is_string($item['id'])) {
                self::pushError($errors, 'packs[' . $i . ']', '装饰包配置缺少 ID');
                continue;
            }
            if (self::manifestPack($item['id']) === null) {
                self::pushError($errors, 'packs[' . $i . '].id', '未知装饰包：' . $item['id']);
                continue;
            }
            if (isset($byId[$item['id']])) {
                self::pushError($errors, 'packs[' . $i . '].id', '装饰包不能重复配置');
                continue;
            }
            $byId[$item['id']] = $item;
        }
        $packs = [];
        foreach (self::manifest()['packs'] as $pack) {
            if (!is_array($pack) || !isset($pack['id'])) continue;
            $id = (string) $pack['id'];
            if (!isset($byId[$id])) {
                $packs[] = self::defaultPackConfig($id);
                continue;
            }
            $input = $byId[$id];
            $autoEnabled = false;
            if (isset($input['autoEnabled'])) {
                if (is_bool($input['autoEnabled'])) {
                    $autoEnabled = $input['autoEnabled'];
                } elseif ($strict) {
                    self::pushError($errors, 'packs.' . $id . '.autoEnabled', '自动展示开关必须是布尔值');
                }
            }
            $settingsResult = self::normalizeSettings(
                $pack,
                $input['settings'] ?? [],
                $errors,
                $strict,
                'packs.' . $id . '.settings'
            );
            if ($settingsResult === false) {
                $settingsResult = [];
            }
            $rawRules = $input['rules'] ?? [];
            if (!is_array($rawRules) || !array_is_list($rawRules)) {
                self::pushError($errors, 'packs.' . $id . '.rules', '日程规则必须是数组');
                $rawRules = [];
            }
            if (count($rawRules) > self::MAX_RULES) {
                self::pushError($errors, 'packs.' . $id . '.rules', '每个装饰包最多 ' . self::MAX_RULES . ' 条日程规则');
                $rawRules = array_slice($rawRules, 0, self::MAX_RULES);
            }
            $rules = [];
            $seenIds = [];
            foreach ($rawRules as $i => $rawRule) {
                $rule = self::normalizeRule(
                    $rawRule,
                    $i,
                    'packs.' . $id . '.rules[' . $i . ']',
                    $errors,
                    $strict,
                    $seenIds
                );
                if ($rule !== null) $rules[] = $rule;
            }
            $packs[] = [
                'id'          => $id,
                'autoEnabled' => $autoEnabled,
                'settings'    => $settingsResult,
                'rules'       => $rules,
            ];
        }
        $config = [
            'schemaVersion' => 1,
            'mode'          => $mode,
            'manualPackId'  => $manualPackId,
            'manualSince'   => $mode === 'manual' && $manualPackId ? $manualSince : null,
            'packs'         => $packs,
        ];
        return ['config' => $config, 'errors' => $errors];
    }

    /** @return array<string,mixed> */
    public static function storedConfig(string $env): array {
        $option = self::optionName($env);
        if ($option === null) return self::defaultConfig();
        $raw = get_option($option, null);
        if (!is_array($raw)) return self::defaultConfig();
        $normalized = self::normalizeConfig($raw, false);
        $config = $normalized['config'];
        $config['revision'] = isset($raw['revision']) && is_int($raw['revision']) ? max(0, $raw['revision']) : 0;
        $config['updatedAt'] = isset($raw['updatedAt']) && is_int($raw['updatedAt']) ? max(0, $raw['updatedAt']) : 0;
        return $config;
    }

    public static function fingerprint(string $env, array $config): string {
        return substr(hash('sha256', wp_json_encode([
            $env,
            (int) ($config['revision'] ?? 0),
            (int) ($config['updatedAt'] ?? 0),
            self::timezonePayload(),
        ])), 0, 24);
    }

    /** @return array<string,string> */
    public static function previewUrls(): array {
        $devDefault = defined('MALTOSE_DECORATION_DEV_URL')
            ? (string) MALTOSE_DECORATION_DEV_URL
            : 'https://dev.styunlen.cn/';
        $prodDefault = home_url('/');
        $urls = apply_filters('maltose_decoration_preview_urls', [
            'dev'        => $devDefault,
            'production' => $prodDefault,
        ]);
        $result = [];
        foreach (['dev', 'production'] as $env) {
            $value = is_array($urls) && isset($urls[$env]) ? esc_url_raw((string) $urls[$env]) : '';
            $result[$env] = $value !== '' ? rtrim($value, '/') . '/' : '';
        }
        return $result;
    }

    /** @return array<string,mixed> */
    public static function adminPayload(string $env): array {
        $config = self::storedConfig($env);
        return [
            'environment' => $env,
            'config'      => $config,
            'revision'    => (int) $config['revision'],
            'updatedAt'   => (int) $config['updatedAt'],
            'timezone'    => self::timezonePayload(),
            'serverNow'   => (int) floor(microtime(true) * 1000),
            'fingerprint' => self::fingerprint($env, $config),
            'previewUrls' => self::previewUrls(),
            'manifest'    => self::manifest(),
        ];
    }

    /** @return array<string,mixed>|WP_Error */
    public static function saveAdminConfig(string $env, mixed $body): array|WP_Error {
        $option = self::optionName($env);
        if ($option === null) {
            return new WP_Error('invalid_env', '未知装饰环境。', ['status' => 400]);
        }
        if (!is_array($body) || !isset($body['config']) || !is_array($body['config'])) {
            return new WP_Error('invalid_body', '请求体必须包含 config 对象。', ['status' => 400]);
        }
        $existing = self::storedConfig($env);
        $normalized = self::normalizeConfig($body['config'], true);
        if (!empty($normalized['errors'])) {
            return new WP_Error('invalid_config', '装饰配置校验失败。', [
                'status' => 400,
                'errors' => $normalized['errors'],
            ]);
        }
        $config = $normalized['config'];
        $nowMs = (int) floor(microtime(true) * 1000);
        if ($config['mode'] === 'manual' && $config['manualPackId']) {
            $sameManual = ($existing['mode'] ?? '') === 'manual'
                && ($existing['manualPackId'] ?? null) === $config['manualPackId']
                && is_int($existing['manualSince'] ?? null)
                && (int) $existing['manualSince'] > 0;
            $config['manualSince'] = $sameManual ? (int) $existing['manualSince'] : $nowMs;
        } else {
            $config['manualSince'] = null;
        }
        $comparableExisting = $existing;
        unset($comparableExisting['revision'], $comparableExisting['updatedAt']);
        if (wp_json_encode($comparableExisting) === wp_json_encode($config)) {
            return [
                'ok'        => true,
                'unchanged' => true,
                'payload'   => self::adminPayload($env),
            ];
        }
        $config['revision'] = ((int) ($existing['revision'] ?? 0)) + 1;
        $config['updatedAt'] = $nowMs;
        update_option($option, $config, false);
        if ($env === 'production') {
            $fp = self::fingerprint($env, $config);
            MaltoseInternalEvents::post([
                'type'        => 'decoration',
                'env'         => 'production',
                'revision'    => (int) $config['revision'],
                'fingerprint' => $fp,
                'at'          => $nowMs,
            ]);
        }
        return [
            'ok'        => true,
            'unchanged' => false,
            'payload'   => self::adminPayload($env),
        ];
    }

    /** @return array<string,mixed> */
    public static function publishedPayload(string $env): array {
        $config = self::storedConfig($env);
        return [
            'environment' => $env,
            'config'      => $config,
            'revision'    => (int) $config['revision'],
            'updatedAt'   => (int) $config['updatedAt'],
            'timezone'    => self::timezonePayload(),
            'serverNow'   => (int) floor(microtime(true) * 1000),
            'fingerprint' => self::fingerprint($env, $config),
        ];
    }

    public static function isValidPreviewToken(string $token): bool {
        return (bool) preg_match('/^[A-Za-z0-9_-]{16,96}$/', $token);
    }

    /** @return array<string,mixed>|WP_Error */
    public static function savePreview(string $env, mixed $body): array|WP_Error {
        if (self::optionName($env) === null) {
            return new WP_Error('invalid_env', '未知装饰环境。', ['status' => 400]);
        }
        if (!is_array($body) || !isset($body['token']) || !is_string($body['token'])
            || !self::isValidPreviewToken($body['token'])) {
            return new WP_Error('invalid_preview_token', '预览 token 无效。', ['status' => 400]);
        }
        if (!isset($body['config']) || !is_array($body['config'])) {
            return new WP_Error('invalid_body', '请求体必须包含 config 对象。', ['status' => 400]);
        }
        $normalized = self::normalizeConfig($body['config'], true);
        if (!empty($normalized['errors'])) {
            return new WP_Error('invalid_config', '装饰配置校验失败。', [
                'status' => 400,
                'errors' => $normalized['errors'],
            ]);
        }
        $token = $body['token'];
        $expiresAt = time() + self::PREVIEW_TTL;
        $payload = [
            'environment' => $env,
            'config'      => $normalized['config'],
            'timezone'    => self::timezonePayload(),
            'createdAt'   => time(),
            'expiresAt'   => $expiresAt,
            'userId'      => get_current_user_id(),
        ];
        set_transient(self::PREVIEW_PREFIX . $token, $payload, self::PREVIEW_TTL);
        return [
            'ok'        => true,
            'token'     => $token,
            'env'       => $env,
            'expiresAt' => $expiresAt,
        ];
    }

    /** @return array<string,mixed>|WP_Error */
    public static function deletePreview(mixed $body): array|WP_Error {
        if (!is_array($body) || !isset($body['token']) || !is_string($body['token'])
            || !self::isValidPreviewToken($body['token'])) {
            return new WP_Error('invalid_preview_token', '预览 token 无效。', ['status' => 400]);
        }
        delete_transient(self::PREVIEW_PREFIX . $body['token']);
        return ['ok' => true];
    }

    /** @return array<string,mixed>|WP_Error */
    public static function previewPayload(string $env, string $token): array|WP_Error {
        if (self::optionName($env) === null) {
            return new WP_Error('invalid_env', '未知装饰环境。', ['status' => 400]);
        }
        if (!self::isValidPreviewToken($token)) {
            return new WP_Error('preview_not_found', '预览草稿不存在或已过期。', ['status' => 404]);
        }
        $stored = get_transient(self::PREVIEW_PREFIX . $token);
        if (!is_array($stored) || ($stored['environment'] ?? '') !== $env || !isset($stored['config']) || !is_array($stored['config'])) {
            return new WP_Error('preview_not_found', '预览草稿不存在或已过期。', ['status' => 404]);
        }
        return [
            'environment' => $env,
            'config'      => $stored['config'],
            'timezone'    => self::timezonePayload(),
            'createdAt'   => (int) ($stored['createdAt'] ?? 0),
            'expiresAt'   => (int) ($stored['expiresAt'] ?? 0),
            'serverNow'   => (int) floor(microtime(true) * 1000),
        ];
    }

    public static function onTimezoneChanged(): void {
        $config = self::storedConfig('production');
        $fp = self::fingerprint('production', $config);
        MaltoseInternalEvents::post([
            'type'        => 'decoration',
            'env'         => 'production',
            'revision'    => (int) $config['revision'],
            'fingerprint' => $fp,
            'at'          => (int) floor(microtime(true) * 1000),
        ]);
    }
}

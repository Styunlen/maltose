import { createI18n, type UiLang } from "@maltose/shared";
import {
  timezoneOffsetMinutes,
  type DecorationField,
  type DecorationManifest,
  type DecorationMode,
  type DecorationPackManifest,
  type DecorationTimezone,
  type LunarEndpoint,
} from "@maltose/core/decorations";
import { getAdminLanguage } from "./i18n";

/**
 * Copy for values that come from the shared decoration manifest and state
 * helpers. Keys here are stable IDs (pack id, field key, option value) so a
 * manifest wording change never breaks the English translation.
 */
export const decorationMessages = {
  "decoration.pack.iceSnow.name": ["冰雪", "Ice & Snow"],
  "decoration.pack.iceSnow.description": [
    "全站轻雪、手绘雪帽与晴雪／雪夜配色",
    "Light sitewide snowfall, hand-drawn snowcaps, and sunny-snow / snowy-night palettes",
  ],
  "decoration.field.iceSnow.snowfall.label": ["飘雪", "Falling snow"],
  "decoration.field.iceSnow.snowfall.help": [
    "全站持续轻雪；系统减少动态效果或访客仅保留静态时不播放。",
    "Gentle snowfall across the site; paused when the system reduces motion or a visitor keeps only the static decoration.",
  ],
  "decoration.field.iceSnow.snowcaps.label": ["积雪", "Snowcaps"],
  "decoration.field.iceSnow.snowcaps.help": [
    "站点标题、精选卡片和部分侧栏卡片顶缘的手绘雪帽。",
    "Hand-drawn snowcaps on the top edges of the site title, featured cards, and some sidebar cards.",
  ],
  "decoration.field.iceSnow.palette.label": ["冰雪配色", "Winter palette"],
  "decoration.field.iceSnow.palette.help": [
    "临时使用晴雪／雪夜配色；不修改访客保存的个人主题色。",
    "Temporarily applies the sunny-snow / snowy-night palette without changing the visitor's saved personal theme color.",
  ],
  "decoration.field.iceSnow.intensity.label": ["雪量", "Snowfall amount"],
  "decoration.field.iceSnow.intensity.help": [
    "控制雪花密度与速度；手机自动减量。",
    "Controls snowflake density and speed; automatically reduced on phones.",
  ],
  "decoration.option.iceSnow.intensity.light": ["小雪", "Light"],
  "decoration.option.iceSnow.intensity.medium": ["中雪", "Medium"],
  "decoration.option.iceSnow.intensity.heavy": ["大雪", "Heavy"],
  "decoration.lunarMonth.1": ["正月", "First lunar month"],
  "decoration.lunarMonth.2": ["二月", "Second lunar month"],
  "decoration.lunarMonth.3": ["三月", "Third lunar month"],
  "decoration.lunarMonth.4": ["四月", "Fourth lunar month"],
  "decoration.lunarMonth.5": ["五月", "Fifth lunar month"],
  "decoration.lunarMonth.6": ["六月", "Sixth lunar month"],
  "decoration.lunarMonth.7": ["七月", "Seventh lunar month"],
  "decoration.lunarMonth.8": ["八月", "Eighth lunar month"],
  "decoration.lunarMonth.9": ["九月", "Ninth lunar month"],
  "decoration.lunarMonth.10": ["十月", "Tenth lunar month"],
  "decoration.lunarMonth.11": ["冬月", "Eleventh lunar month"],
  "decoration.lunarMonth.12": ["腊月", "Twelfth lunar month"],
  "decoration.lunarDay.n": ["{day}日", "day {day}"],
  "decoration.lunarDay.last": ["月末", "last day of month"],
  "decoration.lunarLeap.common": ["普通月", "Regular month"],
  "decoration.lunarLeap.leap": ["仅闰月", "Leap month only"],
  "decoration.lunarLeap.both": ["普通/闰月", "Regular or leap month"],
  "decoration.lunarEndpoint": ["{leap}{month}{day} {time}", "{month}, {day} ({leap}) at {time}"],
  "decoration.mode.off": ["关闭", "Off"],
  "decoration.mode.manual": ["手动指定", "Manual selection"],
  "decoration.mode.schedule": ["按日程", "By schedule"],
  "decoration.upcomingHeading": [
    "接下来的启停（站点时区 {timezone}）",
    "Upcoming on/off changes (site time zone: {timezone})",
  ],
  "decoration.state.off.label": ["关闭", "Off"],
  "decoration.state.off.detail": ["全站节日装饰已关闭。", "Seasonal decorations are turned off for the whole site."],
  "decoration.state.manualUnavailable.label": ["手动指定不可用", "Manual selection unavailable"],
  "decoration.state.manualUnavailable.detail": [
    "指定的装饰包不存在，前台按正常站点展示。",
    "The selected pack does not exist, so the public site is shown normally.",
  ],
  "decoration.state.manual.label": ["手动：{name}", "Manual: {name}"],
  "decoration.state.manual.detail": [
    "全站统一模式正在手动指定此装饰包；已保存的日程保持不变。",
    "The site-wide mode is manually using this pack; saved schedules remain unchanged.",
  ],
  "decoration.state.scheduleEmpty.label": ["当前无装饰", "No decoration active"],
  "decoration.state.scheduleEmpty.detail": [
    "按日程模式正在运行，但此刻没有命中的已启用装饰包。",
    "Schedule mode is running, but no enabled pack matches right now.",
  ],
  "decoration.state.schedule.label": ["日程：{name}", "Schedule: {name}"],
  "decoration.state.schedule.detail": [
    "按后台排序展示首个命中的已启用装饰包；其他命中包不叠加。",
    "The first matching enabled pack in the admin order is shown; other matching packs are not layered on top.",
  ],
  "decoration.error.lunarDateObject": ["农历日期必须是对象", "The lunar date must be an object"],
  "decoration.error.lunarMonthRange": ["农历月份必须在 1–12 之间", "The lunar month must be between 1 and 12"],
  "decoration.error.lunarDayRange": ["农历日必须是 1–30 或月末", "The lunar day must be between 1 and 30 or the last day"],
  "decoration.error.lunarLeapOption": ["闰月选项无效", "The leap-month option is invalid"],
  "decoration.error.timeRange": ["时间必须在 00:00–23:59 之间", "The time must be between 00:00 and 23:59"],
  "decoration.error.ruleObject": ["日程规则必须是对象", "The schedule rule must be an object"],
  "decoration.error.ruleIdFormat": ["规则 ID 格式无效", "The rule ID format is invalid"],
  "decoration.error.ruleIdDuplicate": ["规则 ID 不能重复", "Rule IDs must be unique"],
  "decoration.error.ruleLabelText": ["规则名称必须是文字", "The rule name must be text"],
  "decoration.error.ruleEnabledBoolean": ["启用状态必须是布尔值", "The enabled state must be a boolean"],
  "decoration.error.startTimeInvalid": ["开始时间无效", "The start time is invalid"],
  "decoration.error.endTimeInvalid": ["结束时间无效", "The end time is invalid"],
  "decoration.error.endAfterStart": ["结束时间必须晚于开始时间", "The end time must be later than the start time"],
  "decoration.error.annualStartInvalid": ["每年开始日期或时间无效", "The yearly start date or time is invalid"],
  "decoration.error.annualEndInvalid": ["每年结束日期或时间无效", "The yearly end date or time is invalid"],
  "decoration.error.endNotSameAsStart": ["结束时间不能与开始时间相同", "The end time cannot be the same as the start time"],
  "decoration.error.lunarEndNotSame": ["农历结束不能与开始完全相同", "The lunar end cannot be identical to the start"],
  "decoration.error.firstStartInvalid": ["首次开始时间无效", "The first start time is invalid"],
  "decoration.error.intervalRange": ["重复间隔必须是 1–366 天", "The repeat interval must be between 1 and 366 days"],
  "decoration.error.durationRange": ["每次持续时长必须在 1 分钟–30 天之间", "Each duration must be between 1 minute and 30 days"],
  "decoration.error.durationShorter": [
    "每次持续时长必须短于重复间隔，避免规则自身重叠",
    "Each duration must be shorter than the repeat interval to avoid overlapping rules",
  ],
  "decoration.error.untilInvalid": ["截止日期无效", "The end date is invalid"],
  "decoration.error.untilBeforeStart": ["截止日期不能早于首次开始日期", "The end date cannot be earlier than the first start date"],
  "decoration.error.unknownRuleType": ["未知的日程类型", "Unknown schedule type"],
  "decoration.error.configObject": ["配置必须是对象", "The configuration must be an object"],
  "decoration.error.modeInvalid": ["全站模式无效", "The site-wide mode is invalid"],
  "decoration.error.manualPackMissing": ["手动指定的装饰包不存在", "The manually selected pack does not exist"],
  "decoration.error.manualPackRequired": ["手动模式必须指定一个装饰包", "Manual mode requires a pack"],
  "decoration.error.packsArray": ["装饰包配置必须是数组", "Pack configurations must be an array"],
  "decoration.error.packIdMissing": ["装饰包配置缺少 ID", "The pack configuration is missing an ID"],
  "decoration.error.unknownPack": ["未知装饰包：{id}", "Unknown pack: {id}"],
  "decoration.error.packDuplicate": ["装饰包不能重复配置", "A pack cannot be configured more than once"],
  "decoration.error.autoEnabledBoolean": ["自动展示开关必须是布尔值", "The automatic display switch must be a boolean"],
  "decoration.error.rulesArray": ["日程规则必须是数组", "Schedule rules must be an array"],
  "decoration.error.rulesMax": ["每个装饰包最多 {max} 条日程规则", "Each pack can have at most {max} schedule rules"],
  "decoration.error.fieldToggle": ["{field}必须是开关值", "{field} must be a boolean"],
  "decoration.error.fieldOption": ["{field}选项无效", "{field} has an invalid option"],
  "decoration.error.fieldNumber": ["{field}必须是数字", "{field} must be a number"],
  "decoration.error.fieldRange": ["{field}必须在 {min}–{max} 之间", "{field} must be between {min} and {max}"],
} as const;

type DecorationKey = keyof typeof decorationMessages;
export const tDecoration = createI18n(decorationMessages, getAdminLanguage);

interface FieldCopyKeys {
  label: DecorationKey;
  help?: DecorationKey;
  options?: Record<string, DecorationKey>;
}

const PACK_KEYS: Record<
  string,
  {
    name: DecorationKey;
    description?: DecorationKey;
    fields: Record<string, FieldCopyKeys>;
  }
> = {
  "ice-snow": {
    name: "decoration.pack.iceSnow.name",
    description: "decoration.pack.iceSnow.description",
    fields: {
      snowfall: {
        label: "decoration.field.iceSnow.snowfall.label",
        help: "decoration.field.iceSnow.snowfall.help",
      },
      snowcaps: {
        label: "decoration.field.iceSnow.snowcaps.label",
        help: "decoration.field.iceSnow.snowcaps.help",
      },
      palette: {
        label: "decoration.field.iceSnow.palette.label",
        help: "decoration.field.iceSnow.palette.help",
      },
      intensity: {
        label: "decoration.field.iceSnow.intensity.label",
        help: "decoration.field.iceSnow.intensity.help",
        options: {
          light: "decoration.option.iceSnow.intensity.light",
          medium: "decoration.option.iceSnow.intensity.medium",
          heavy: "decoration.option.iceSnow.intensity.heavy",
        },
      },
    },
  },
};

const FIELD_LABEL_BY_ZH: Partial<Record<string, DecorationKey>> = {
  飘雪: "decoration.field.iceSnow.snowfall.label",
  积雪: "decoration.field.iceSnow.snowcaps.label",
  冰雪配色: "decoration.field.iceSnow.palette.label",
  雪量: "decoration.field.iceSnow.intensity.label",
};

function isEnglish(lang: UiLang): boolean {
  return lang === "en";
}

export function decorationPackName(
  pack: DecorationPackManifest,
  lang: UiLang = getAdminLanguage(),
): string {
  if (!isEnglish(lang)) return pack.name;
  const key = PACK_KEYS[pack.id]?.name;
  return key ? tDecoration(key, undefined, lang) : pack.name;
}

export function decorationPackDescription(
  pack: DecorationPackManifest,
  lang: UiLang = getAdminLanguage(),
): string | undefined {
  if (!isEnglish(lang)) return pack.description;
  const key = PACK_KEYS[pack.id]?.description;
  return key ? tDecoration(key, undefined, lang) : pack.description;
}

export function decorationPackNameById(
  id: string | null | undefined,
  fallback: string,
  manifest: DecorationManifest | undefined,
  lang: UiLang = getAdminLanguage(),
): string {
  if (!isEnglish(lang) || !id) return fallback;
  const pack = manifest?.packs.find((item) => item.id === id);
  return pack ? decorationPackName(pack, lang) : fallback;
}

export function decorationPackDisplay(
  pack: DecorationPackManifest,
  lang: UiLang = getAdminLanguage(),
): string {
  const name = decorationPackName(pack, lang);
  return isEnglish(lang) ? `${name} (${pack.id})` : `${name}（${pack.id}）`;
}

export function decorationFieldLabel(
  packId: string,
  field: DecorationField,
  lang: UiLang = getAdminLanguage(),
): string {
  if (!isEnglish(lang)) return field.label;
  const key = PACK_KEYS[packId]?.fields[field.key]?.label;
  return key ? tDecoration(key, undefined, lang) : field.label;
}

export function decorationFieldHelp(
  packId: string,
  field: DecorationField,
  lang: UiLang = getAdminLanguage(),
): string | undefined {
  if (!isEnglish(lang)) return field.help;
  const key = PACK_KEYS[packId]?.fields[field.key]?.help;
  return key ? tDecoration(key, undefined, lang) : field.help;
}

export function decorationOptionLabel(
  packId: string,
  fieldKey: string,
  value: string,
  fallback: string,
  lang: UiLang = getAdminLanguage(),
): string {
  if (!isEnglish(lang)) return fallback;
  const key = PACK_KEYS[packId]?.fields[fieldKey]?.options?.[value];
  return key ? tDecoration(key, undefined, lang) : fallback;
}

export function formatDecorationTimezone(
  zone: DecorationTimezone,
  epochMs: number,
  lang: UiLang = getAdminLanguage(),
): string {
  if (zone.kind === "fixed") {
    const offset = zone.offsetMinutes;
    const sign = offset >= 0 ? "+" : "-";
    const abs = Math.abs(offset);
    return `UTC${sign}${String(Math.floor(abs / 60)).padStart(2, "0")}:${String(abs % 60).padStart(2, "0")}`;
  }
  const offset = timezoneOffsetMinutes(zone, epochMs);
  const sign = offset >= 0 ? "+" : "-";
  const abs = Math.abs(offset);
  const utc = `UTC${sign}${String(Math.floor(abs / 60)).padStart(2, "0")}:${String(abs % 60).padStart(2, "0")}`;
  return isEnglish(lang) ? `${zone.name} (${utc})` : `${zone.name}（${utc}）`;
}

const LUNAR_MONTH_KEYS: Record<number, DecorationKey> = {
  1: "decoration.lunarMonth.1",
  2: "decoration.lunarMonth.2",
  3: "decoration.lunarMonth.3",
  4: "decoration.lunarMonth.4",
  5: "decoration.lunarMonth.5",
  6: "decoration.lunarMonth.6",
  7: "decoration.lunarMonth.7",
  8: "decoration.lunarMonth.8",
  9: "decoration.lunarMonth.9",
  10: "decoration.lunarMonth.10",
  11: "decoration.lunarMonth.11",
  12: "decoration.lunarMonth.12",
};

export function decorationLunarMonthLabel(
  month: number,
  lang: UiLang = getAdminLanguage(),
): string {
  const key = LUNAR_MONTH_KEYS[month];
  if (key) return tDecoration(key, undefined, lang);
  return isEnglish(lang) ? `Month ${month}` : `${month}月`;
}

function lunarTimeLabel(minute: number): string {
  return `${String(Math.floor(minute / 60)).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")}`;
}

export function formatLunarEndpointLabel(
  endpoint: LunarEndpoint,
  lang: UiLang = getAdminLanguage(),
): string {
  const month = decorationLunarMonthLabel(endpoint.month, lang);
  const dayKey =
    endpoint.day === "last"
      ? "decoration.lunarDay.last"
      : "decoration.lunarDay.n";
  const day = tDecoration(
    dayKey,
    endpoint.day === "last" ? undefined : { day: endpoint.day },
    lang,
  );
  const leapKey: DecorationKey =
    endpoint.leap === "common"
      ? "decoration.lunarLeap.common"
      : endpoint.leap === "leap"
        ? "decoration.lunarLeap.leap"
        : "decoration.lunarLeap.both";
  const leap = tDecoration(leapKey, undefined, lang);
  return tDecoration(
    "decoration.lunarEndpoint",
    { leap, month, day, time: lunarTimeLabel(endpoint.minute) },
    lang,
  );
}

export function decorationModeLabel(
  mode: DecorationMode,
  lang: UiLang = getAdminLanguage(),
): string {
  const key: Record<DecorationMode, DecorationKey> = {
    off: "decoration.mode.off",
    manual: "decoration.mode.manual",
    schedule: "decoration.mode.schedule",
  };
  return tDecoration(key[mode], undefined, lang);
}

export function formatDecorationUpcomingHeading(
  zone: DecorationTimezone,
  epochMs: number,
  lang: UiLang = getAdminLanguage(),
): string {
  return tDecoration(
    "decoration.upcomingHeading",
    { timezone: formatDecorationTimezone(zone, epochMs, lang) },
    lang,
  );
}

export function localizeDecorationState(
  description: { label: string; detail: string; activePackId: string | null },
  manifest: DecorationManifest,
  lang: UiLang = getAdminLanguage(),
): { label: string; detail: string; separator: string } {
  if (!isEnglish(lang)) {
    return { ...description, separator: "：" };
  }
  const { label, detail, activePackId } = description;
  const separator = ": ";
  if (label === "关闭") {
    return {
      label: tDecoration("decoration.state.off.label", undefined, lang),
      detail: tDecoration("decoration.state.off.detail", undefined, lang),
      separator,
    };
  }
  if (label === "手动指定不可用") {
    return {
      label: tDecoration("decoration.state.manualUnavailable.label", undefined, lang),
      detail: tDecoration("decoration.state.manualUnavailable.detail", undefined, lang),
      separator,
    };
  }
  if (label === "当前无装饰") {
    return {
      label: tDecoration("decoration.state.scheduleEmpty.label", undefined, lang),
      detail: tDecoration("decoration.state.scheduleEmpty.detail", undefined, lang),
      separator,
    };
  }
  if (label.startsWith("手动：")) {
    const name = decorationPackNameById(activePackId, label.slice("手动：".length), manifest, lang);
    return {
      label: tDecoration("decoration.state.manual.label", { name }, lang),
      detail: tDecoration("decoration.state.manual.detail", undefined, lang),
      separator,
    };
  }
  if (label.startsWith("日程：")) {
    const name = decorationPackNameById(activePackId, label.slice("日程：".length), manifest, lang);
    return {
      label: tDecoration("decoration.state.schedule.label", { name }, lang),
      detail: tDecoration("decoration.state.schedule.detail", undefined, lang),
      separator,
    };
  }
  return { ...description, separator };
}

const EXACT_ERROR_KEYS: Record<string, DecorationKey> = {
  "农历日期必须是对象": "decoration.error.lunarDateObject",
  "农历月份必须在 1–12 之间": "decoration.error.lunarMonthRange",
  "农历日必须是 1–30 或月末": "decoration.error.lunarDayRange",
  "闰月选项无效": "decoration.error.lunarLeapOption",
  "时间必须在 00:00–23:59 之间": "decoration.error.timeRange",
  "日程规则必须是对象": "decoration.error.ruleObject",
  "规则 ID 格式无效": "decoration.error.ruleIdFormat",
  "规则 ID 不能重复": "decoration.error.ruleIdDuplicate",
  "规则名称必须是文字": "decoration.error.ruleLabelText",
  "启用状态必须是布尔值": "decoration.error.ruleEnabledBoolean",
  "开始时间无效": "decoration.error.startTimeInvalid",
  "结束时间无效": "decoration.error.endTimeInvalid",
  "结束时间必须晚于开始时间": "decoration.error.endAfterStart",
  "每年开始日期或时间无效": "decoration.error.annualStartInvalid",
  "每年结束日期或时间无效": "decoration.error.annualEndInvalid",
  "结束时间不能与开始时间相同": "decoration.error.endNotSameAsStart",
  "农历结束不能与开始完全相同": "decoration.error.lunarEndNotSame",
  "首次开始时间无效": "decoration.error.firstStartInvalid",
  "重复间隔必须是 1–366 天": "decoration.error.intervalRange",
  "每次持续时长必须在 1 分钟–30 天之间": "decoration.error.durationRange",
  "每次持续时长必须短于重复间隔，避免规则自身重叠": "decoration.error.durationShorter",
  "截止日期无效": "decoration.error.untilInvalid",
  "截止日期不能早于首次开始日期": "decoration.error.untilBeforeStart",
  "未知的日程类型": "decoration.error.unknownRuleType",
  "配置必须是对象": "decoration.error.configObject",
  "全站模式无效": "decoration.error.modeInvalid",
  "手动指定的装饰包不存在": "decoration.error.manualPackMissing",
  "手动模式必须指定一个装饰包": "decoration.error.manualPackRequired",
  "装饰包配置必须是数组": "decoration.error.packsArray",
  "装饰包配置缺少 ID": "decoration.error.packIdMissing",
  "装饰包不能重复配置": "decoration.error.packDuplicate",
  "自动展示开关必须是布尔值": "decoration.error.autoEnabledBoolean",
  "日程规则必须是数组": "decoration.error.rulesArray",
};

/** Localize a validation message returned by the shared core helper. */
export function localizeDecorationError(
  message: string,
  lang: UiLang = getAdminLanguage(),
): string {
  if (!isEnglish(lang)) return message;
  const exact = EXACT_ERROR_KEYS[message];
  if (exact) return tDecoration(exact, undefined, lang);
  const unknownPack = /^未知装饰包：(.+)$/.exec(message);
  if (unknownPack) {
    return tDecoration("decoration.error.unknownPack", { id: unknownPack[1]! }, lang);
  }
  const maxRules = /^每个装饰包最多 (\d+) 条日程规则$/.exec(message);
  if (maxRules) {
    return tDecoration("decoration.error.rulesMax", { max: maxRules[1]! }, lang);
  }
  const toggle = /^(.+?)必须是开关值$/.exec(message);
  if (toggle) {
    const fieldKey = FIELD_LABEL_BY_ZH[toggle[1]!];
    const name = fieldKey ? tDecoration(fieldKey, undefined, lang) : toggle[1]!;
    return tDecoration("decoration.error.fieldToggle", { field: name }, lang);
  }
  const option = /^(.+?)选项无效$/.exec(message);
  if (option) {
    const field = FIELD_LABEL_BY_ZH[option[1]!];
    const name = field ? tDecoration(field, undefined, lang) : option[1]!;
    return tDecoration("decoration.error.fieldOption", { field: name }, lang);
  }
  const number = /^(.+?)必须是数字$/.exec(message);
  if (number) {
    const field = FIELD_LABEL_BY_ZH[number[1]!];
    const name = field ? tDecoration(field, undefined, lang) : number[1]!;
    return tDecoration("decoration.error.fieldNumber", { field: name }, lang);
  }
  const range = /^(.+?)必须在 (\d+)–(\d+) 之间$/.exec(message);
  if (range) {
    const field = FIELD_LABEL_BY_ZH[range[1]!];
    const name = field ? tDecoration(field, undefined, lang) : range[1]!;
    return tDecoration("decoration.error.fieldRange", { field: name, min: range[2]!, max: range[3]! }, lang);
  }
  return message;
}

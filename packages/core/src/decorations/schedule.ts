import {
  DECORATION_MANIFEST,
  defaultDecorationConfig,
  defaultSettingsForPack,
  findDecorationPack,
  normalizePackSettings,
} from "./manifest";
import {
  lunarEndpointCandidates,
  type LunarDayCandidate,
} from "./lunar";
import {
  addLocalDays,
  compareLocalDates,
  daysInMonth,
  epochToLocalDate,
  isValidLocalDate,
  isValidTimezone,
  localDateToOrdinal,
  localPartsAt,
  resolveWallToEpoch,
} from "./timezone";
import type {
  DecorationConfig,
  DecorationCurrentView,
  DecorationInterval,
  DecorationManifest,
  DecorationPackConfig,
  DecorationPackView,
  DecorationRule,
  DecorationSettings,
  DecorationSnapshot,
  DecorationTimezone,
  DecorationUpcomingView,
  DecorationValidationIssue,
  EveryDaysRule,
  LocalDate,
  LocalDateTime,
  LunarAnnualRule,
  LunarEndpoint,
  LunarLeapPolicy,
  OnceRule,
  SolarAnnualRule,
  StoredDecorationConfig,
} from "./types";

const MAX_RULES_PER_PACK = 40;
const WINDOW_DAYS = 800;
const DAY_MS = 86_400_000;
const UPCOMING_LIMIT = 8;

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

function validMinute(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= 1439;
}

function validLocalDate(value: unknown): value is LocalDate {
  if (!isRecord(value)) return false;
  return isValidLocalDate({
    year: Number(value.year),
    month: Number(value.month),
    day: Number(value.day),
  });
}

function validLocalDateTime(value: unknown): value is LocalDateTime {
  if (!isRecord(value) || !validMinute(value.minute)) return false;
  return isValidLocalDate({
    year: Number(value.year),
    month: Number(value.month),
    day: Number(value.day),
  });
}

function localDateTimeOrder(value: LocalDateTime): number {
  return (
    localDateToOrdinal(value) * 1440 +
    value.minute
  );
}

function validMonthDay(month: unknown, day: unknown): boolean {
  if (
    typeof month !== "number" ||
    typeof day !== "number" ||
    !Number.isInteger(month) ||
    !Number.isInteger(day)
  ) {
    return false;
  }
  if (month < 1 || month > 12) return false;
  // February 29 is accepted for annual rules and skipped in non-leap years.
  const max = month === 2 ? 29 : daysInMonth(2024, month);
  return day >= 1 && day <= max;
}

function validLeapPolicy(value: unknown): value is LunarLeapPolicy {
  return value === "common" || value === "leap" || value === "both";
}

function normalizeLunarEndpoint(
  raw: unknown,
  path: string,
  errors: DecorationValidationIssue[],
  strict: boolean,
): LunarEndpoint | null {
  if (!isRecord(raw)) {
    if (strict) errors.push({ path, message: "农历日期必须是对象" });
    return null;
  }
  const month = raw.month;
  const day = raw.day;
  const leap = raw.leap;
  const minute = raw.minute;
  let ok = true;
  if (typeof month !== "number" || !Number.isInteger(month) || month < 1 || month > 12) {
    strict && errors.push({ path: `${path}.month`, message: "农历月份必须在 1–12 之间" });
    ok = false;
  }
  if (day !== "last" && (typeof day !== "number" || !Number.isInteger(day) || day < 1 || day > 30)) {
    strict && errors.push({ path: `${path}.day`, message: "农历日必须是 1–30 或月末" });
    ok = false;
  }
  if (!validLeapPolicy(leap)) {
    strict && errors.push({ path: `${path}.leap`, message: "闰月选项无效" });
    ok = false;
  }
  if (!validMinute(minute)) {
    strict && errors.push({ path: `${path}.minute`, message: "时间必须在 00:00–23:59 之间" });
    ok = false;
  }
  if (!ok) return null;
  return {
    month: month as number,
    day: day as number | "last",
    leap: leap as LunarLeapPolicy,
    minute: minute as number,
  };
}

function normalizeRule(
  raw: unknown,
  index: number,
  path: string,
  errors: DecorationValidationIssue[],
  strict: boolean,
  seenIds: Set<string>,
): DecorationRule | null {
  if (!isRecord(raw)) {
    errors.push({ path, message: "日程规则必须是对象" });
    return null;
  }
  const before = errors.length;
  const type = raw.type;
  let id = typeof raw.id === "string" ? raw.id.trim() : "";
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(id)) {
    if (strict) errors.push({ path: `${path}.id`, message: "规则 ID 格式无效" });
    let candidate = `rule-${index + 1}`;
    let suffix = 1;
    while (seenIds.has(candidate)) candidate = `rule-${index + 1}-${suffix++}`;
    id = candidate;
  }
  if (seenIds.has(id)) {
    errors.push({ path: `${path}.id`, message: "规则 ID 不能重复" });
  }
  seenIds.add(id);
  const label =
    typeof raw.label === "string" && raw.label.trim()
      ? raw.label.trim().slice(0, 80)
      : undefined;
  if (raw.label !== undefined && typeof raw.label !== "string" && strict) {
    errors.push({ path: `${path}.label`, message: "规则名称必须是文字" });
  }
  const enabled = typeof raw.enabled === "boolean" ? raw.enabled : true;
  if (raw.enabled !== undefined && typeof raw.enabled !== "boolean" && strict) {
    errors.push({ path: `${path}.enabled`, message: "启用状态必须是布尔值" });
  }

  if (type === "once") {
    const start = raw.start;
    const end = raw.end;
    if (!validLocalDateTime(start)) {
      strict && errors.push({ path: `${path}.start`, message: "开始时间无效" });
    }
    if (!validLocalDateTime(end)) {
      strict && errors.push({ path: `${path}.end`, message: "结束时间无效" });
    }
    if (validLocalDateTime(start) && validLocalDateTime(end)) {
      if (localDateTimeOrder(end) <= localDateTimeOrder(start)) {
        errors.push({ path: `${path}.end`, message: "结束时间必须晚于开始时间" });
      }
    }
    if (!validLocalDateTime(start) || !validLocalDateTime(end) || errors.length > before) {
      return null;
    }
    return {
      id,
      ...(label ? { label } : {}),
      enabled,
      type: "once",
      start: {
        year: Number((start as LocalDateTime).year),
        month: Number((start as LocalDateTime).month),
        day: Number((start as LocalDateTime).day),
        minute: Number((start as LocalDateTime).minute),
      },
      end: {
        year: Number((end as LocalDateTime).year),
        month: Number((end as LocalDateTime).month),
        day: Number((end as LocalDateTime).day),
        minute: Number((end as LocalDateTime).minute),
      },
    } satisfies OnceRule;
  }

  if (type === "solar-annual") {
    const start = raw.start;
    const end = raw.end;
    const startOk =
      isRecord(start) && validMonthDay(start.month, start.day) && validMinute(start.minute);
    const endOk = isRecord(end) && validMonthDay(end.month, end.day) && validMinute(end.minute);
    if (!startOk) strict && errors.push({ path: `${path}.start`, message: "每年开始日期或时间无效" });
    if (!endOk) strict && errors.push({ path: `${path}.end`, message: "每年结束日期或时间无效" });
    if (startOk && endOk && isRecord(start) && isRecord(end)) {
      const startOrder = ((Number(start.month) * 32 + Number(start.day)) * 1440) + Number(start.minute);
      const endOrder = ((Number(end.month) * 32 + Number(end.day)) * 1440) + Number(end.minute);
      if (startOrder === endOrder) {
        errors.push({ path: `${path}.end`, message: "结束时间不能与开始时间相同" });
      }
    }
    if (errors.length > before) return null;
    if (!startOk || !endOk || !isRecord(start) || !isRecord(end)) return null;
    return {
      id,
      ...(label ? { label } : {}),
      enabled,
      type: "solar-annual",
      start: { month: Number(start.month), day: Number(start.day), minute: Number(start.minute) },
      end: { month: Number(end.month), day: Number(end.day), minute: Number(end.minute) },
    } satisfies SolarAnnualRule;
  }

  if (type === "lunar-annual") {
    const start = normalizeLunarEndpoint(raw.start, `${path}.start`, errors, strict);
    const end = normalizeLunarEndpoint(raw.end, `${path}.end`, errors, strict);
    if (start && end) {
      const same =
        start.month === end.month &&
        start.day === end.day &&
        start.leap === end.leap &&
        start.minute === end.minute;
      if (same) {
        errors.push({ path: `${path}.end`, message: "农历结束不能与开始完全相同" });
      }
    }
    if (!start || !end || errors.length > before) return null;
    return {
      id,
      ...(label ? { label } : {}),
      enabled,
      type: "lunar-annual",
      start,
      end,
    } satisfies LunarAnnualRule;
  }

  if (type === "every-days") {
    const start = raw.start;
    const startOk = validLocalDateTime(start);
    if (!startOk) {
      strict && errors.push({ path: `${path}.start`, message: "首次开始时间无效" });
    }
    const intervalDays = raw.intervalDays;
    const durationMinutes = raw.durationMinutes;
    const intervalOk =
      typeof intervalDays === "number" &&
      Number.isInteger(intervalDays) &&
      intervalDays >= 1 &&
      intervalDays <= 366;
    const durationOk =
      typeof durationMinutes === "number" &&
      Number.isInteger(durationMinutes) &&
      durationMinutes >= 1 &&
      durationMinutes <= 30 * 1440;
    if (!intervalOk) {
      strict && errors.push({ path: `${path}.intervalDays`, message: "重复间隔必须是 1–366 天" });
    }
    if (!durationOk) {
      strict && errors.push({ path: `${path}.durationMinutes`, message: "每次持续时长必须在 1 分钟–30 天之间" });
    }
    if (intervalOk && durationOk && durationMinutes >= intervalDays * 1440) {
      errors.push({ path: `${path}.durationMinutes`, message: "每次持续时长必须短于重复间隔，避免规则自身重叠" });
    }
    let until: LocalDate | null = null;
    if (raw.until !== undefined && raw.until !== null) {
      if (!validLocalDate(raw.until)) {
        strict && errors.push({ path: `${path}.until`, message: "截止日期无效" });
      } else if (startOk) {
        until = {
          year: Number((raw.until as LocalDate).year),
          month: Number((raw.until as LocalDate).month),
          day: Number((raw.until as LocalDate).day),
        };
        if (compareLocalDates(until, start as LocalDateTime) < 0) {
          errors.push({ path: `${path}.until`, message: "截止日期不能早于首次开始日期" });
        }
      }
    }
    if (errors.length > before) return null;
    if (!startOk) return null;
    return {
      id,
      ...(label ? { label } : {}),
      enabled,
      type: "every-days",
      start: {
        year: Number((start as LocalDateTime).year),
        month: Number((start as LocalDateTime).month),
        day: Number((start as LocalDateTime).day),
        minute: Number((start as LocalDateTime).minute),
      },
      durationMinutes: Number(durationMinutes),
      intervalDays: Number(intervalDays),
      until,
    } satisfies EveryDaysRule;
  }

  errors.push({ path: `${path}.type`, message: "未知的日程类型" });
  return null;
}

export interface NormalizeConfigResult {
  config: DecorationConfig;
  errors: DecorationValidationIssue[];
}

/** Validate and normalize a stored or submitted decoration config. */
export function normalizeDecorationConfig(
  raw: unknown,
  manifest: DecorationManifest = DECORATION_MANIFEST,
  options: { strict?: boolean } = {},
): NormalizeConfigResult {
  const strict = options.strict === true;
  const errors: DecorationValidationIssue[] = [];
  if (!isRecord(raw)) {
    if (strict) errors.push({ path: "", message: "配置必须是对象" });
    return { config: defaultDecorationConfig(manifest), errors };
  }
  const mode =
    raw.mode === "off" || raw.mode === "manual" || raw.mode === "schedule"
      ? raw.mode
      : null;
  if (!mode) {
    errors.push({ path: "mode", message: "全站模式无效" });
  }
  let manualPackId: string | null =
    typeof raw.manualPackId === "string" ? raw.manualPackId : null;
  if (manualPackId && !findDecorationPack(manualPackId, manifest)) {
    errors.push({ path: "manualPackId", message: "手动指定的装饰包不存在" });
    manualPackId = null;
  }
  if (mode === "manual" && !manualPackId) {
    errors.push({ path: "manualPackId", message: "手动模式必须指定一个装饰包" });
  }
  const manualSince =
    typeof raw.manualSince === "number" &&
    Number.isFinite(raw.manualSince) &&
    raw.manualSince >= 0
      ? Math.floor(raw.manualSince)
      : null;
  const rawPacks = Array.isArray(raw.packs) ? raw.packs : [];
  if (raw.packs !== undefined && !Array.isArray(raw.packs)) {
    errors.push({ path: "packs", message: "装饰包配置必须是数组" });
  }
  const byId = new Map<string, Record<string, unknown>>();
  for (const [i, item] of rawPacks.entries()) {
    if (!isRecord(item) || typeof item.id !== "string") {
      errors.push({ path: `packs[${i}]`, message: "装饰包配置缺少 ID" });
      continue;
    }
    if (!findDecorationPack(item.id, manifest)) {
      errors.push({ path: `packs[${i}].id`, message: `未知装饰包：${item.id}` });
      continue;
    }
    if (byId.has(item.id)) {
      errors.push({ path: `packs[${i}].id`, message: "装饰包不能重复配置" });
      continue;
    }
    byId.set(item.id, item);
  }

  const packs: DecorationPackConfig[] = [];
  for (const packManifest of manifest.packs) {
    const input = byId.get(packManifest.id);
    const base = defaultSettingsForPack(packManifest);
    if (!input) {
      packs.push({
        id: packManifest.id,
        autoEnabled: false,
        settings: base,
        rules: [],
      });
      continue;
    }
    let autoEnabled = typeof input.autoEnabled === "boolean" ? input.autoEnabled : false;
    if (input.autoEnabled !== undefined && typeof input.autoEnabled !== "boolean" && strict) {
      errors.push({ path: `packs.${packManifest.id}.autoEnabled`, message: "自动展示开关必须是布尔值" });
    }
    if (!strict && input.autoEnabled === undefined) autoEnabled = false;
    const settingsResult = normalizePackSettings(packManifest, input.settings, strict);
    for (const message of settingsResult.errors) {
      errors.push({ path: `packs.${packManifest.id}.settings`, message });
    }
    const rawRules = Array.isArray(input.rules) ? input.rules : [];
    if (input.rules !== undefined && !Array.isArray(input.rules)) {
      errors.push({ path: `packs.${packManifest.id}.rules`, message: "日程规则必须是数组" });
    }
    if (rawRules.length > MAX_RULES_PER_PACK) {
      errors.push({
        path: `packs.${packManifest.id}.rules`,
        message: `每个装饰包最多 ${MAX_RULES_PER_PACK} 条日程规则`,
      });
    }
    const rules: DecorationRule[] = [];
    const seenIds = new Set<string>();
    for (const [index, rawRule] of rawRules.slice(0, MAX_RULES_PER_PACK).entries()) {
      const rule = normalizeRule(
        rawRule,
        index,
        `packs.${packManifest.id}.rules[${index}]`,
        errors,
        strict,
        seenIds,
      );
      if (rule) rules.push(rule);
    }
    packs.push({
      id: packManifest.id,
      autoEnabled,
      settings: settingsResult.settings,
      rules,
    });
  }

  const finalMode = mode ?? "off";
  const config: DecorationConfig = {
    schemaVersion: 1,
    mode: finalMode,
    manualPackId: manualPackId,
    manualSince: mode === "manual" && manualPackId ? manualSince : null,
    packs,
  };
  if (!strict && errors.length > 0) {
    // Loading malformed stored data must fail safe and stay usable; keep a
    // valid base mode but normalize fields above. For manual missing pack,
    // keep manual to expose the explicit manual-missing reason.
    config.mode = mode ?? "off";
    config.manualPackId = manualPackId;
  }
  return { config, errors };
}

export interface ValidationResult {
  ok: boolean;
  config: DecorationConfig | null;
  errors: DecorationValidationIssue[];
}

export function validateDecorationConfig(
  raw: unknown,
  manifest: DecorationManifest = DECORATION_MANIFEST,
): ValidationResult {
  const { config, errors } = normalizeDecorationConfig(raw, manifest, { strict: true });
  if (errors.length > 0) return { ok: false, config: null, errors };
  return { ok: true, config, errors: [] };
}

function ruleSolarEndpointOrder(endpoint: { month: number; day: number; minute: number }): number {
  return ((endpoint.month * 32 + endpoint.day) * 1440) + endpoint.minute;
}

function compareLunarCandidates(
  start: LunarDayCandidate,
  a: { candidate: LunarDayCandidate; epoch: number },
  b: { candidate: LunarDayCandidate; epoch: number },
  endPolicy: LunarLeapPolicy,
): number {
  const yearRankA = a.candidate.lunarYear === start.lunarYear ? 0 : 1;
  const yearRankB = b.candidate.lunarYear === start.lunarYear ? 0 : 1;
  if (yearRankA !== yearRankB) return yearRankA - yearRankB;
  if (endPolicy === "both") {
    const leapRankA = a.candidate.isLeap === start.isLeap ? 0 : 1;
    const leapRankB = b.candidate.isLeap === start.isLeap ? 0 : 1;
    if (leapRankA !== leapRankB) return leapRankA - leapRankB;
  }
  return a.epoch - b.epoch;
}

function lunarEndpointOrder(endpoint: LunarEndpoint): number {
  const day = endpoint.day === "last" ? 31 : endpoint.day;
  return ((endpoint.month * 32 + day) * 1440) + endpoint.minute;
}

function lunarRuleOccurrences(
  rule: LunarAnnualRule,
  zone: DecorationTimezone,
  rangeStart: number,
  rangeEnd: number,
): DecorationInterval[] {
  const startYear = localPartsAt(zone, rangeStart).year;
  const endYear = localPartsAt(zone, rangeEnd).year;
  const result: DecorationInterval[] = [];
  const seenStarts = new Set<number>();
  // Only wrap into the next lunar year when the endpoint is nominally earlier
  // than the start (e.g. twelfth month -> first month). A missing leap month
  // or missing day must skip that occurrence instead of extending a year.
  const wrapToNextYear = lunarEndpointOrder(rule.end) < lunarEndpointOrder(rule.start);
  for (let lunarYear = Math.max(1900, startYear - 2); lunarYear <= Math.min(2200, endYear + 1); lunarYear++) {
    const starts = lunarEndpointCandidates(lunarYear, rule.start);
    for (const startCandidate of starts) {
      const startEpoch = resolveWallToEpoch(zone, {
        ...startCandidate.solar,
        minute: rule.start.minute,
      });
      if (startEpoch === null) continue;
      const ends: Array<{ candidate: LunarDayCandidate; epoch: number }> = [];
      for (const endLunarYear of wrapToNextYear ? [lunarYear, lunarYear + 1] : [lunarYear]) {
        for (const endCandidate of lunarEndpointCandidates(endLunarYear, rule.end)) {
          const epoch = resolveWallToEpoch(zone, {
            ...endCandidate.solar,
            minute: rule.end.minute,
          });
          if (epoch !== null && epoch > startEpoch) {
            ends.push({ candidate: endCandidate, epoch });
          }
        }
      }
      if (ends.length === 0) continue;
      ends.sort((a, b) => compareLunarCandidates(startCandidate, a, b, rule.end.leap));
      const chosen = ends[0];
      if (seenStarts.has(startEpoch)) continue;
      seenStarts.add(startEpoch);
      if (chosen.epoch >= rangeStart && startEpoch <= rangeEnd) {
        result.push({ start: startEpoch, end: chosen.epoch });
      }
    }
  }
  return result.sort((a, b) => a.start - b.start);
}

/** Expand one rule into sorted interval occurrences intersecting the range (inclusive endpoints). */
export function getRuleOccurrences(
  rule: DecorationRule,
  zone: DecorationTimezone,
  rangeStart: number,
  rangeEnd: number,
): DecorationInterval[] {
  if (!rule.enabled || !isValidTimezone(zone)) return [];
  if (rule.type === "once") {
    const start = resolveWallToEpoch(zone, rule.start);
    const end = resolveWallToEpoch(zone, rule.end);
    if (start === null || end === null || end <= start) return [];
    if (end < rangeStart || start > rangeEnd) return [];
    return [{ start, end }];
  }
  if (rule.type === "solar-annual") {
    const startYear = localPartsAt(zone, rangeStart).year;
    const endYear = localPartsAt(zone, rangeEnd).year;
    const result: DecorationInterval[] = [];
    const startOrder = ruleSolarEndpointOrder(rule.start);
    const endOrder = ruleSolarEndpointOrder(rule.end);
    for (let year = Math.max(1900, startYear - 1); year <= Math.min(2200, endYear + 1); year++) {
      const start = resolveWallToEpoch(zone, {
        year,
        month: rule.start.month,
        day: rule.start.day,
        minute: rule.start.minute,
      });
      if (start === null) continue;
      const end = resolveWallToEpoch(zone, {
        year: endOrder <= startOrder ? year + 1 : year,
        month: rule.end.month,
        day: rule.end.day,
        minute: rule.end.minute,
      });
      if (end === null || end <= start) continue;
      if (end >= rangeStart && start <= rangeEnd) result.push({ start, end });
    }
    return result.sort((a, b) => a.start - b.start);
  }
  if (rule.type === "lunar-annual") {
    return lunarRuleOccurrences(rule, zone, rangeStart, rangeEnd);
  }
  if (rule.type === "every-days") {
    const initial = rule.start;
    const initialOrdinal = localDateToOrdinal(initial);
    const rangeStartDate = epochToLocalDate(zone, rangeStart);
    const rangeEndDate = epochToLocalDate(zone, rangeEnd);
    const startOrdinal = localDateToOrdinal(rangeStartDate);
    const endOrdinal = localDateToOrdinal(rangeEndDate);
    let kStart =
      Math.floor((startOrdinal - initialOrdinal) / rule.intervalDays) - 1;
    if (kStart < 0) kStart = 0;
    const kEnd = Math.floor((endOrdinal - initialOrdinal) / rule.intervalDays) + 1;
    const result: DecorationInterval[] = [];
    const maxIterations = 10000;
    for (let k = kStart, count = 0; k <= kEnd && count < maxIterations; k++, count++) {
      const occDate = addLocalDays(initial, k * rule.intervalDays);
      if (rule.until && compareLocalDates(occDate, rule.until) > 0) break;
      const start = resolveWallToEpoch(zone, {
        ...occDate,
        minute: initial.minute,
      });
      if (start === null) continue;
      const end = start + rule.durationMinutes * 60_000;
      if (end >= rangeStart && start <= rangeEnd) {
        result.push({ start, end });
      }
    }
    return result;
  }
  return [];
}

interface PackIntervalData {
  pack: DecorationPackConfig;
  intervals: Array<DecorationInterval & { ruleId: string }>;
}

interface Winner {
  pack: DecorationPackConfig;
  ruleId?: string;
}

function createEvaluator(
  config: DecorationConfig,
  zone: DecorationTimezone,
  rangeStart: number,
  rangeEnd: number,
) {
  const packIntervals: PackIntervalData[] = config.packs.map((pack) => {
    const intervals: Array<DecorationInterval & { ruleId: string }> = [];
    for (const rule of pack.rules) {
      for (const occurrence of getRuleOccurrences(rule, zone, rangeStart, rangeEnd)) {
        intervals.push({ ...occurrence, ruleId: rule.id });
      }
    }
    return { pack, intervals };
  });

  const stateAt = (epoch: number): Winner | null => {
    if (config.mode === "off") return null;
    if (config.mode === "manual") {
      if (!config.manualPackId) return null;
      const pack = config.packs.find((p) => p.id === config.manualPackId);
      return pack ? { pack } : null;
    }
    for (const packData of packIntervals) {
      if (!packData.pack.autoEnabled) continue;
      const active = packData.intervals.find(
        (interval) => interval.start <= epoch && epoch < interval.end,
      );
      if (active) return { pack: packData.pack, ruleId: active.ruleId };
    }
    return null;
  };
  return { packIntervals, stateAt };
}

function packView(
  pack: DecorationPackConfig,
  segmentKey: string,
  startedAt: number | null,
  manifest: DecorationManifest,
): DecorationPackView {
  const def = findDecorationPack(pack.id, manifest);
  return {
    packId: pack.id,
    name: def?.name ?? pack.id,
    settings: { ...pack.settings },
    segmentKey,
    startedAt,
  };
}

function segmentKeyFor(
  config: DecorationConfig,
  packId: string,
  segmentStart: number | null,
): string {
  if (config.mode === "manual") {
    return `${packId}:manual:${config.manualSince ?? 0}`;
  }
  return `${packId}:${segmentStart !== null ? `s${segmentStart}` : "continuous"}`;
}

export interface BuildSnapshotOptions {
  fingerprint?: string;
  upcomingLimit?: number;
  manifest?: DecorationManifest;
}

/**
 * Evaluate the effective decoration at `nowMs` and the next display
 * transitions. Only the pack, settings, segment identity and next changes are
 * returned — rules and admin settings stay server-side.
 */
export function buildDecorationSnapshot(
  configInput: DecorationConfig | StoredDecorationConfig,
  zone: DecorationTimezone,
  nowMs: number,
  options: BuildSnapshotOptions = {},
): DecorationSnapshot {
  const manifest = options.manifest ?? DECORATION_MANIFEST;
  const { config } = normalizeDecorationConfig(configInput, manifest, { strict: false });
  const upcomingLimit = options.upcomingLimit ?? UPCOMING_LIMIT;
  const fingerprint =
    options.fingerprint ??
    ("revision" in configInput
      ? `r${(configInput as StoredDecorationConfig).revision}`
      : "draft");
  const base: DecorationSnapshot = {
    schemaVersion: 1,
    fingerprint,
    serverNow: nowMs,
    timezone: zone,
    current: null,
    upcoming: [],
  };
  if (!isValidTimezone(zone)) return base;

  if (config.mode === "manual") {
    const pack = config.packs.find((p) => p.id === config.manualPackId);
    if (!pack) {
      base.current = null;
      return base;
    }
    const current: DecorationCurrentView = {
      ...packView(
        pack,
        segmentKeyFor(config, pack.id, config.manualSince),
        config.manualSince,
        manifest,
      ),
      endsAt: null,
      reason: "manual",
    };
    base.current = current;
    return base;
  }
  if (config.mode === "off") return base;

  const rangeStart = nowMs - WINDOW_DAYS * DAY_MS;
  const rangeEnd = nowMs + WINDOW_DAYS * DAY_MS;
  const { packIntervals, stateAt } = createEvaluator(config, zone, rangeStart, rangeEnd);
  const pointSet = new Set<number>([rangeStart, rangeEnd]);
  for (const data of packIntervals) {
    for (const interval of data.intervals) {
      pointSet.add(interval.start);
      pointSet.add(interval.end);
    }
  }
  const points = [...pointSet].sort((a, b) => a - b);
  interface Change {
    at: number;
    winner: Winner | null;
  }
  const changes: Change[] = [];
  let previousState = stateAt(points[0]);
  for (let i = 1; i < points.length; i++) {
    const at = points[i];
    const state = stateAt(at);
    if ((state?.pack.id ?? null) !== (previousState?.pack.id ?? null)) {
      changes.push({ at, winner: state });
    }
    previousState = state;
  }
  const nowState = stateAt(nowMs);
  if (!nowState) {
    base.current = null;
  } else {
    let segmentStart: number | null = null;
    for (const change of changes) {
      if (change.at <= nowMs) {
        if ((change.winner?.pack.id ?? null) === nowState.pack.id) {
          segmentStart = change.at;
        }
      } else break;
    }
    // If the pack was already active at the window edge and there is no
    // recorded transition, segmentStart stays null (continuous identity).
    const futureChanges = changes.filter((change) => change.at > nowMs);
    const endsAt = futureChanges.length > 0 ? futureChanges[0].at : null;
    const def = findDecorationPack(nowState.pack.id, manifest);
    const current: DecorationCurrentView = {
      packId: nowState.pack.id,
      name: def?.name ?? nowState.pack.id,
      settings: { ...nowState.pack.settings },
      segmentKey: segmentKeyFor(config, nowState.pack.id, segmentStart),
      startedAt: segmentStart,
      endsAt,
      reason: "schedule",
      ...(nowState.ruleId ? { ruleId: nowState.ruleId } : {}),
    };
    base.current = current;
  }

  const upcoming: DecorationUpcomingView[] = [];
  for (const change of changes) {
    if (change.at <= nowMs) continue;
    if (upcoming.length >= upcomingLimit) break;
    if (!change.winner) {
      upcoming.push({ at: change.at, current: null });
      continue;
    }
    const pack = change.winner.pack;
    upcoming.push({
      at: change.at,
      current: packView(
        pack,
        segmentKeyFor(config, pack.id, change.at),
        change.at,
        manifest,
      ),
    });
  }
  base.upcoming = upcoming;
  return base;
}

/**
 * Describe why the current state was picked in human-readable terms for the
 * admin page, including invalid/missing manual selections.
 */
export function describeDecorationState(
  config: DecorationConfig,
  snapshot: DecorationSnapshot,
): {
  label: string;
  detail: string;
  activePackId: string | null;
} {
  if (config.mode === "off") {
    return { label: "关闭", detail: "全站节日装饰已关闭。", activePackId: null };
  }
  if (config.mode === "manual") {
    if (!snapshot.current) {
      return {
        label: "手动指定不可用",
        detail: "指定的装饰包不存在，前台按正常站点展示。",
        activePackId: null,
      };
    }
    return {
      label: `手动：${snapshot.current.name}`,
      detail: "全站统一模式正在手动指定此装饰包；已保存的日程保持不变。",
      activePackId: snapshot.current.packId,
    };
  }
  if (!snapshot.current) {
    return {
      label: "当前无装饰",
      detail: "按日程模式正在运行，但此刻没有命中的已启用装饰包。",
      activePackId: null,
    };
  }
  return {
    label: `日程：${snapshot.current.name}`,
    detail: "按后台排序展示首个命中的已启用装饰包；其他命中包不叠加。",
    activePackId: snapshot.current.packId,
  };
}

/**
 * Advance a previously fetched public snapshot to a timeline boundary without
 * another network request. The host then revalidates in the background.
 */
export function advanceSnapshotTo(
  snapshot: DecorationSnapshot,
  epochMs: number,
): DecorationSnapshot {
  if (!snapshot.upcoming.length) return snapshot;
  let current = snapshot.current;
  let upcoming = snapshot.upcoming;
  let changed = false;
  while (upcoming.length > 0 && upcoming[0].at <= epochMs) {
    const item = upcoming[0];
    upcoming = upcoming.slice(1);
    current = item.current
      ? {
          ...item.current,
          endsAt: upcoming[0]?.at ?? null,
          reason: "schedule",
        }
      : null;
    changed = true;
  }
  return changed ? { ...snapshot, current, upcoming } : snapshot;
}

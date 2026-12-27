import * as React from "react";
import {
  ArrowDown,
  ArrowUp,
  Copy,
  ExternalLink,
  Monitor,
  Plus,
  RefreshCw,
  Smartphone,
  Trash2,
} from "lucide-react";
import {
  DECORATION_MANIFEST,
  addLocalDays,
  buildDecorationSnapshot,
  describeDecorationState,
  epochToLocalDateTime,
  findDecorationPack,
  formatLocalDateTime,
  isValidTimezone,
  localDateToOrdinal,
  ordinalToLocalDate,
  parseLocalDateTimeString,
  resolveWallToEpoch,
  validateDecorationConfig,
  localPartsAt,
  type DecorationConfig,
  type DecorationEnvironment,
  type DecorationManifest,
  type DecorationMode,
  type DecorationPackConfig,
  type DecorationRule,
  type DecorationSnapshot,
  type DecorationTimezone,
  type EveryDaysRule,
  type LocalDate,
  type LocalDateTime,
  type LunarAnnualRule,
  type LunarEndpoint,
  type LunarLeapPolicy,
  type OnceRule,
  type SolarAnnualRule,
} from "@maltose/core/decorations";
import { Button, Card, PageHeader, Switch } from "../components";
import {
  adminApi,
  type DecorationAdminPayload,
} from "../lib/api";
import { toast } from "../lib/toast";
import { tAdmin as t } from "../lib/i18n";
import {
  decorationFieldHelp,
  decorationFieldLabel,
  decorationOptionLabel,
  decorationPackDescription,
  decorationPackDisplay,
  decorationPackName,
  decorationPackNameById,
  decorationModeLabel,
  formatDecorationTimezone,
  formatDecorationUpcomingHeading,
  formatLunarEndpointLabel,
  decorationLunarMonthLabel,
  localizeDecorationError,
  localizeDecorationState,
} from "../lib/decoration-i18n";

const RULE_TYPES = [
  { value: "once", label: "decoration.rule.once" as const },
  { value: "solar-annual", label: "decoration.rule.solar" as const },
  { value: "lunar-annual", label: "decoration.rule.lunar" as const },
  { value: "every-days", label: "decoration.rule.interval" as const },
] as const;

type RuleType = (typeof RULE_TYPES)[number]["value"];
type PreviewState = {
  status: "idle" | "posting" | "ready" | "error";
  src: string | null;
  token: string | null;
  env?: DecorationEnvironment;
  message?: string;
};

interface EnvSlot {
  payload: DecorationAdminPayload;
  draft: DecorationConfig;
  baseline: DecorationConfig;
  receivedAt: number;
  loading: boolean;
  error: string | null;
  dirty: boolean;
}

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function draftFromConfig(config: DecorationConfig): DecorationConfig {
  return {
    schemaVersion: 1,
    mode: config.mode,
    manualPackId: config.manualPackId ?? null,
    manualSince: config.manualSince ?? null,
    packs: clone(config.packs ?? []),
  };
}

function newId(prefix: string): string {
  const random =
    typeof crypto !== "undefined" && "getRandomValues" in crypto
      ? Array.from(crypto.getRandomValues(new Uint8Array(6)))
          .map((n) => n.toString(36).padStart(2, "0"))
          .join("")
      : Math.random().toString(36).slice(2, 10);
  return `${prefix}-${Date.now().toString(36)}-${random}`.slice(0, 56);
}

function createPreviewToken(): string {
  const bytes = new Uint8Array(18);
  if (typeof crypto !== "undefined" && "getRandomValues" in crypto) {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function timeInputValue(minute: number): string {
  return `${String(Math.floor(minute / 60)).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")}`;
}

function parseTimeInput(value: string): number | null {
  const match = /^(\d{2}):(\d{2})/.exec(value);
  if (!match) return null;
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  if (hour > 23 || minute > 59) return null;
  return hour * 60 + minute;
}

function dateInputValue(date: LocalDate): string {
  return `${date.year}-${String(date.month).padStart(2, "0")}-${String(date.day).padStart(2, "0")}`;
}

function parseDateInput(value: string): LocalDate | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return null;
  return {
    year: Number(match[1]),
    month: Number(match[2]),
    day: Number(match[3]),
  };
}

function addMinutesLocal(date: LocalDateTime, minutes: number): LocalDateTime {
  const total = date.minute + minutes;
  const days = Math.floor(total / 1440);
  const minute = ((total % 1440) + 1440) % 1440;
  return { ...ordinalToLocalDate(localDateToOrdinal(date) + days), minute };
}

function formatZoned(epochMs: number, zone: DecorationTimezone): string {
  const p = localPartsAt(zone, epochMs);
  return `${p.year}-${String(p.month).padStart(2, "0")}-${String(p.day).padStart(2, "0")} ${String(p.hour).padStart(2, "0")}:${String(p.minute).padStart(2, "0")}`;
}

function ruleSummary(rule: DecorationRule): string {
  const customLabel = rule.label?.trim();
  if (customLabel) return customLabel;
  const typeItem = RULE_TYPES.find((item) => item.value === rule.type);
  return typeItem ? t(typeItem.label) : rule.type;
}

function solarMonthDays(month: number): number {
  if (month === 2) return 29;
  return [4, 6, 9, 11].includes(month) ? 30 : 31;
}

function lunarEndpointLabel(endpoint: LunarEndpoint): string {
  return formatLunarEndpointLabel(endpoint);
}

function makeRuleFields(type: RuleType, now: LocalDateTime): DecorationRule {
  const id = newId(type);
  if (type === "once") {
    const start: LocalDateTime = {
      year: now.year,
      month: now.month,
      day: now.day,
      minute: 18 * 60,
    };
    const endDate = addLocalDays(now, 1);
    const end: LocalDateTime = {
      year: endDate.year,
      month: endDate.month,
      day: endDate.day,
      minute: 23 * 60 + 59,
    };
    return { id, enabled: true, type: "once", start, end };
  }
  if (type === "solar-annual") {
    return {
      id,
      enabled: true,
      type: "solar-annual",
      start: { month: 12, day: 20, minute: 18 * 60 },
      end: { month: 1, day: 5, minute: 8 * 60 },
    };
  }
  if (type === "lunar-annual") {
    return {
      id,
      enabled: true,
      type: "lunar-annual",
      start: { month: 12, day: "last", leap: "common", minute: 0 },
      end: { month: 1, day: 1, leap: "common", minute: 0 },
    };
  }
  return {
    id,
    enabled: true,
    type: "every-days",
    start: { year: now.year, month: now.month, day: now.day, minute: 18 * 60 },
    durationMinutes: 14 * 60,
    intervalDays: 7,
    until: null,
  };
}

function changeRuleType(rule: DecorationRule, nextType: RuleType, now: LocalDateTime): DecorationRule {
  if (rule.type === nextType) return rule;
  const next = makeRuleFields(nextType, now);
  return {
    ...next,
    id: rule.id,
    enabled: rule.enabled,
    ...(rule.label !== undefined ? { label: rule.label } : {}),
  } as DecorationRule;
}

function Labeled({
  label,
  hint,
  children,
  className,
}: {
  label: string;
  hint?: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <label className={`flex flex-col gap-1.5 ${className ?? ""}`}>
      <span className="text-xs font-semibold text-foreground/80">{label}</span>
      {children}
      {hint && <span className="text-[11px] leading-relaxed text-muted-foreground">{hint}</span>}
    </label>
  );
}

function LunarEndpointEditor({
  title,
  endpoint,
  onChange,
}: {
  title: string;
  endpoint: LunarEndpoint;
  onChange: (next: LunarEndpoint) => void;
}) {
  return (
    <div className="rounded-lg border border-border/70 bg-background/40 p-3">
      <div className="mb-2 text-xs font-bold text-foreground">{title}</div>
      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,11rem),1fr))] gap-2">
        <Labeled label={t("月份")}>
          <select
            value={endpoint.month}
            onChange={(e) => onChange({ ...endpoint, month: Number(e.target.value) })}
          >
            {Array.from({ length: 12 }, (_, index) => index + 1).map((month) => (
              <option key={month} value={month}>
                {decorationLunarMonthLabel(month)}
              </option>
            ))}
          </select>
        </Labeled>
        <Labeled label={t("日期")}>
          <select
            value={endpoint.day === "last" ? "last" : String(endpoint.day)}
            onChange={(e) =>
              onChange({
                ...endpoint,
                day: e.target.value === "last" ? "last" : Number(e.target.value),
              })
            }
          >
            <option value="last">{t("月末（大小月自动）")}</option>
            {Array.from({ length: 30 }, (_, i) => i + 1).map((day) => (
              <option key={day} value={day}>
                {day}  {t("日")}
              </option>
            ))}
          </select>
        </Labeled>
        <Labeled label={t("闰月规则")}>
          <select
            value={endpoint.leap}
            onChange={(e) => onChange({ ...endpoint, leap: e.target.value as LunarLeapPolicy })}
          >
            <option value="common">{t("普通月")}</option>
            <option value="leap">{t("仅闰月")}</option>
            <option value="both">{t("普通月与闰月")}</option>
          </select>
        </Labeled>
        <Labeled label={t("时间")}>
          <input
            type="time"
            value={timeInputValue(endpoint.minute)}
            onChange={(e) => {
              const minute = parseTimeInput(e.target.value);
              if (minute !== null) onChange({ ...endpoint, minute });
            }}
          />
        </Labeled>
      </div>
    </div>
  );
}

function RuleFields({
  rule,
  now,
  onChange,
}: {
  rule: DecorationRule;
  now: LocalDateTime;
  onChange: (next: DecorationRule) => void;
}) {
  if (rule.type === "once") {
    return (
      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,15rem),1fr))] gap-3">
        <Labeled label={t("开始时间（含）")} hint={t("按站点时区解释。")}>
          <input
            type="datetime-local"
            value={formatLocalDateTime(rule.start)}
            onChange={(e) => {
              const next = parseLocalDateTimeString(e.target.value);
              if (next) onChange({ ...rule, start: next } satisfies OnceRule);
            }}
          />
        </Labeled>
        <Labeled label={t("结束时间（不含）")}>
          <input
            type="datetime-local"
            value={formatLocalDateTime(rule.end)}
            onChange={(e) => {
              const next = parseLocalDateTimeString(e.target.value);
              if (next) onChange({ ...rule, end: next } satisfies OnceRule);
            }}
          />
        </Labeled>
      </div>
    );
  }
  if (rule.type === "solar-annual") {
    return (
      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,15rem),1fr))] gap-3">
        {(["start", "end"] as const).map((edge) => {
          const endpoint = rule[edge];
          const maxDay = solarMonthDays(endpoint.month);
          return (
            <div key={edge} className="rounded-lg border border-border/70 bg-background/40 p-3">
              <div className="mb-2 text-xs font-bold">
                {edge === "start" ? t("开始（含）") : t("结束（不含）")}
              </div>
              <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,11rem),1fr))] gap-2">
                <Labeled label={t("月")}>
                  <select
                    value={endpoint.month}
                    onChange={(e) => {
                      const month = Number(e.target.value);
                      const day = Math.min(endpoint.day, solarMonthDays(month));
                      onChange({
                        ...rule,
                        [edge]: { ...endpoint, month, day },
                      } satisfies SolarAnnualRule);
                    }}
                  >
                    {Array.from({ length: 12 }, (_, i) => i + 1).map((month) => (
                      <option key={month} value={month}>
                        {month}  {t("月")}
                      </option>
                    ))}
                  </select>
                </Labeled>
                <Labeled label={t("日")}>
                  <select
                    value={endpoint.day}
                    onChange={(e) =>
                      onChange({
                        ...rule,
                        [edge]: { ...endpoint, day: Number(e.target.value) },
                      } satisfies SolarAnnualRule)
                    }
                  >
                    {Array.from({ length: maxDay }, (_, i) => i + 1).map((day) => (
                      <option key={day} value={day}>
                        {day}
                      </option>
                    ))}
                  </select>
                </Labeled>
                <Labeled label={t("时间")}>
                  <input
                    type="time"
                    value={timeInputValue(endpoint.minute)}
                    onChange={(e) => {
                      const minute = parseTimeInput(e.target.value);
                      if (minute !== null) {
                        onChange({
                          ...rule,
                          [edge]: { ...endpoint, minute },
                        } satisfies SolarAnnualRule);
                      }
                    }}
                  />
                </Labeled>
              </div>
            </div>
          );
        })}
        <p className="col-span-full text-[11px] leading-relaxed text-muted-foreground">

          {t("每年按公历重复；结束时间早于开始时间视为跨到次年；2 月 29 日在非闰年跳过。结束时间不含。")}
        </p>
      </div>
    );
  }
  if (rule.type === "lunar-annual") {
    return (
      <div className="flex flex-col gap-2">
        <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,24rem),1fr))] gap-2">
          <LunarEndpointEditor
            title={t("开始（含）")}
            endpoint={rule.start}
            onChange={(start) => onChange({ ...rule, start } satisfies LunarAnnualRule)}
          />
          <LunarEndpointEditor
            title={t("结束（不含）")}
            endpoint={rule.end}
            onChange={(end) => onChange({ ...rule, end } satisfies LunarAnnualRule)}
          />
        </div>
        <p className="text-[11px] leading-relaxed text-muted-foreground">

          {t("每年按农历重复，起止分别选择普通月或闰月；两端都选「普通/闰月」时同类优先配对。结束早于开始视为跨农历年；缺日或指定闰月不存在则跳过该次，不延长到下一年。")}
        </p>
      </div>
    );
  }
  if (rule.type === "every-days") {
    const approxEnd = addMinutesLocal(rule.start, rule.durationMinutes);
    return (
      <div className="flex flex-col gap-3">
        <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,15rem),1fr))] gap-3">
          <Labeled label={t("首次开始（含）")}>
            <input
              type="datetime-local"
              value={formatLocalDateTime(rule.start)}
              onChange={(e) => {
                const next = parseLocalDateTimeString(e.target.value);
                if (next) onChange({ ...rule, start: next } satisfies EveryDaysRule);
              }}
            />
          </Labeled>
          <Labeled label={t("每 N 天重复")} hint={t("以首次开始时间为基准。")}>
            <input
              type="number"
              min={1}
              max={366}
              value={rule.intervalDays}
              onChange={(e) =>
                onChange({
                  ...rule,
                  intervalDays: Number(e.target.value),
                } satisfies EveryDaysRule)
              }
            />
          </Labeled>
          <Labeled
            label={t("每次持续（分钟）")}
            hint={t("decoration.durationHint", { time: formatLocalDateTime(approxEnd) })}
          >
            <input
              type="number"
              min={1}
              max={43200}
              value={rule.durationMinutes}
              onChange={(e) =>
                onChange({
                  ...rule,
                  durationMinutes: Number(e.target.value),
                } satisfies EveryDaysRule)
              }
            />
          </Labeled>
          <Labeled label={t("重复截止日期（可选）")} hint={t("留空一直重复；按开始日期包含当天。")}>
            <input
              type="date"
              value={rule.until ? dateInputValue(rule.until) : ""}
              onChange={(e) => {
                const value = e.target.value;
                const until = value ? parseDateInput(value) : null;
                onChange({ ...rule, until } satisfies EveryDaysRule);
              }}
            />
          </Labeled>
        </div>
        <p className="text-[11px] leading-relaxed text-muted-foreground">

          {t("每次展示实际持续时长相同；持续时间必须短于重复间隔，避免规则自身重叠。")}
        </p>
      </div>
    );
  }
  return null;
}

function RuleEditor({
  rule,
  index,
  now,
  onChange,
  onDelete,
}: {
  rule: DecorationRule;
  index: number;
  now: LocalDateTime;
  onChange: (next: DecorationRule) => void;
  onDelete: () => void;
}) {
  return (
    <div className="rounded-xl border border-border/70 bg-card/60 p-4">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <span className="rounded-md bg-muted px-2 py-1 text-[11px] font-bold text-muted-foreground">

          {t("规则")} {index + 1}
        </span>
        <input
          type="text"
          className="min-w-36 flex-1"
          maxLength={80}
          placeholder={t("规则名称（可选）")}
          value={rule.label ?? ""}
          aria-label={t("decoration.ruleName", { n: index + 1 })}
          onChange={(e) => {
            const value = e.target.value;
            onChange({ ...rule, label: value || undefined } as DecorationRule);
          }}
        />
        <select
          aria-label={t("decoration.ruleType", { n: index + 1 })}
          className="w-40"
          value={rule.type}
          onChange={(e) => onChange(changeRuleType(rule, e.target.value as RuleType, now))}
        >
            {RULE_TYPES.map((item) => (
            <option key={item.value} value={item.value}>
              {t(item.label)}
            </option>
          ))}
        </select>
        <div className="flex items-center gap-1.5">
          <Switch
            checked={rule.enabled}
            onChange={(enabled) => onChange({ ...rule, enabled } as DecorationRule)}
            label={t("decoration.ruleEnable", { summary: ruleSummary(rule) })}
          />
          <span className="text-xs text-muted-foreground">{t("启用")}</span>
        </div>
        <Button variant="ghost" className="h-8 px-2" onClick={onDelete} aria-label={t("删除日程规则")}>
          <Trash2 className="size-4" />
        </Button>
      </div>
      <RuleFields rule={rule} now={now} onChange={onChange} />
    </div>
  );
}

function PackEditor({
  pack,
  manifest,
  index,
  total,
  now,
  onChange,
  onMove,
}: {
  pack: DecorationPackConfig;
  manifest: DecorationManifest;
  index: number;
  total: number;
  now: LocalDateTime;
  onChange: (next: DecorationPackConfig) => void;
  onMove: (direction: -1 | 1) => void;
}) {
  const manifestPack = findDecorationPack(pack.id, manifest);
  const packName = manifestPack ? decorationPackName(manifestPack) : pack.id;
  const packDescription = manifestPack ? decorationPackDescription(manifestPack) : undefined;
  const fields = manifestPack?.fields ?? [];
  const rules = pack.rules ?? [];
  const updateSetting = (key: string, value: boolean | string | number) => {
    onChange({ ...pack, settings: { ...pack.settings, [key]: value } });
  };
  const addRule = (type: RuleType) => {
    onChange({ ...pack, rules: [...rules, makeRuleFields(type, now)] });
  };
  return (
    <Card className="mb-4">
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-base font-bold text-foreground">
              {packName}
            </h3>
            <span className="rounded-md bg-muted px-2 py-1 text-[11px] text-muted-foreground">

              {t("优先级")} {index + 1} · {pack.id}
            </span>
          </div>
          {packDescription && (
            <p className="mt-1 text-xs text-muted-foreground">{packDescription}</p>
          )}
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="secondary"
            className="h-8 px-2"
            disabled={index === 0}
            onClick={() => onMove(-1)}
            aria-label={t("decoration.moveUp", { name: packName })}
          >
            <ArrowUp className="size-4" />
          </Button>
          <Button
            variant="secondary"
            className="h-8 px-2"
            disabled={index === total - 1}
            onClick={() => onMove(1)}
            aria-label={t("decoration.moveDown", { name: packName })}
          >
            <ArrowDown className="size-4" />
          </Button>
          <div className="flex items-center gap-2 rounded-lg border border-border/70 px-3 py-1.5">
            <Switch
              checked={pack.autoEnabled}
              onChange={(autoEnabled) => onChange({ ...pack, autoEnabled })}
              label={t("decoration.autoToggle", { name: packName })}
            />
            <span className="text-xs font-semibold text-foreground/80">{t("参与自动展示")}</span>
          </div>
        </div>
      </div>

      <div className="mb-4 grid gap-3 rounded-xl border border-border/70 bg-background/40 p-4 sm:grid-cols-2 lg:grid-cols-4">
        {fields.map((field) => {
          const value = pack.settings[field.key];
          const fieldLabel = decorationFieldLabel(pack.id, field);
          const fieldHelp = decorationFieldHelp(pack.id, field);
          if (field.type === "toggle") {
            return (
              <div
                key={field.key}
                className="flex items-start justify-between gap-3 rounded-lg bg-card/70 p-3"
              >
                <div className="min-w-0">
                  <div className="text-xs font-bold">{fieldLabel}</div>
                  {fieldHelp && (
                    <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">
                      {fieldHelp}
                    </p>
                  )}
                </div>
                <Switch
                  checked={value === true}
                  onChange={(next) => updateSetting(field.key, next)}
                  label={fieldLabel}
                />
              </div>
            );
          }
          if (field.type === "select") {
            return (
              <Labeled key={field.key} label={fieldLabel} hint={fieldHelp}>
                <select
                  value={typeof value === "string" ? value : field.default}
                  onChange={(e) => updateSetting(field.key, e.target.value)}
                >
                  {field.options.map((option) => (
                    <option key={option.value} value={option.value}>
                      {decorationOptionLabel(pack.id, field.key, option.value, option.label)}
                    </option>
                  ))}
                </select>
              </Labeled>
            );
          }
          return (
            <Labeled key={field.key} label={fieldLabel} hint={fieldHelp}>
              <input
                type="number"
                min={field.min}
                max={field.max}
                step={field.step ?? 1}
                value={typeof value === "number" ? value : field.default}
                onChange={(e) => updateSetting(field.key, Number(e.target.value))}
              />
            </Labeled>
          );
        })}
      </div>

      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="text-sm font-semibold">{t("自动展示日程")}</div>
          <div className="mt-0.5 text-xs text-muted-foreground">

            {t("同一包内多条规则取并集；只展示后台顺序最靠前的命中装饰包，不叠加。")}
          </div>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {RULE_TYPES.map((item) => (
            <Button
              key={item.value}
              variant="secondary"
              className="h-8 px-2.5 text-xs"
              onClick={() => addRule(item.value)}
            >
              <Plus className="size-3.5" />
              {t(item.label)}
            </Button>
          ))}
        </div>
      </div>
      {rules.length === 0 ? (
        <p className="rounded-lg border border-dashed border-border p-4 text-center text-xs text-muted-foreground">

          {t("暂无日程规则。开启上方「参与自动展示」并添加规则后，日程模式才会展示这个装饰包。")}
        </p>
      ) : (
        <div className="flex flex-col gap-3">
          {rules.map((rule, ruleIndex) => (
            <RuleEditor
              key={rule.id}
              rule={rule}
              index={ruleIndex}
              now={now}
              onChange={(next) =>
                onChange({
                  ...pack,
                  rules: rules.map((r, i) => (i === ruleIndex ? next : r)),
                })
              }
              onDelete={() =>
                onChange({ ...pack, rules: rules.filter((_, i) => i !== ruleIndex) })
              }
            />
          ))}
        </div>
      )}
    </Card>
  );
}

function StatusSummary({
  snapshot,
  zone,
  evalNow,
  evaluateError,
  manifest,
}: {
  snapshot: DecorationSnapshot | null;
  zone: DecorationTimezone;
  evalNow: number;
  evaluateError?: string | null;
  manifest: DecorationManifest;
}) {
  if (!snapshot) {
    return (
      <p className="text-xs text-muted-foreground">
        {evaluateError || t("修正配置或模拟时间后显示当前生效状态。")}
      </p>
    );
  }
  const next = snapshot.upcoming.slice(0, 5);
  return (
    <div className="flex flex-col gap-3">
      <div className="rounded-lg border border-border/70 bg-background/40 p-3">
        <div className="text-xs font-bold text-foreground">
          {snapshot.current
            ? t("decoration.current", {
                name: decorationPackNameById(snapshot.current.packId, snapshot.current.name, manifest),
              })
            : t("decoration.currentNone")}
        </div>
        <div className="mt-1 text-[11px] leading-relaxed text-muted-foreground">
          {snapshot.current ? t("按当前模式与规则命中，详情见上方状态说明。") : t("此刻没有任何已启用装饰包命中。")}
        </div>
        {snapshot.current && (
          <div className="mt-2 flex flex-wrap gap-1.5 text-[11px] text-muted-foreground">
            {Object.entries(snapshot.current.settings).map(([key, value]) => (
              <span key={key} className="rounded bg-muted px-1.5 py-0.5">
                {key}: {String(value)}
              </span>
            ))}
            <span className="rounded bg-muted px-1.5 py-0.5">

              {t("展示标识:")} {snapshot.current.segmentKey}
            </span>
          </div>
        )}
      </div>
      <div>
        <div className="mb-1 text-xs font-bold text-foreground">{formatDecorationUpcomingHeading(zone, evalNow)}</div>
        {next.length === 0 ? (
          <p className="text-[11px] text-muted-foreground">{t("当前及可计算范围内没有后续切换。")}</p>
        ) : (
          <ol className="flex flex-col gap-1 text-[11px] text-muted-foreground">
            {next.map((item, index) => (
              <li key={`${item.at}-${index}`} className="flex items-center gap-2">
                <span className="font-mono">{formatZoned(item.at, zone)}</span>
                <span>→</span>
                <span className="font-semibold text-foreground/80">
                  {item.current
                    ? decorationPackNameById(item.current.packId, item.current.name, manifest)
                    : t("无装饰（停止）")}
                </span>
              </li>
            ))}
          </ol>
        )}
      </div>
    </div>
  );
}

export function DecorationsPage() {
  const [section, setSection] = React.useState<"settings" | "preview">("settings");
  const [env, setEnv] = React.useState<DecorationEnvironment>("dev");
  const [slots, setSlots] = React.useState<Partial<Record<DecorationEnvironment, EnvSlot>>>({});
  const [saving, setSaving] = React.useState(false);
  const [copying, setCopying] = React.useState(false);
  const [confirmPublish, setConfirmPublish] = React.useState(false);
  const [simValue, setSimValue] = React.useState("");
  const [forcedPack, setForcedPack] = React.useState("");
  const [device, setDevice] = React.useState<"desktop" | "mobile">("desktop");
  const [preview, setPreview] = React.useState<PreviewState>({
    status: "idle",
    src: null,
    token: null,
  });
  const [previewNonce, setPreviewNonce] = React.useState(0);
  const [nowTick, setNowTick] = React.useState(Date.now());
  const tokensRef = React.useRef<Partial<Record<DecorationEnvironment, string>>>({});
  const previewRevRef = React.useRef(0);

  const slot = slots[env];
  const manifest = slot?.payload?.manifest ?? DECORATION_MANIFEST;

  React.useEffect(() => {
    const timer = window.setInterval(() => setNowTick(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  React.useEffect(() => {
    return () => {
      for (const token of Object.values(tokensRef.current)) {
        if (token) void adminApi.deleteDecorationPreview(token).catch(() => undefined);
      }
    };
  }, []);

  const loadEnv = React.useCallback(
    async (target: DecorationEnvironment, force = false) => {
      if (!force) {
        const existing = slots[target];
        if (existing && !existing.error) return;
      }
      setSlots((prev) => ({
        ...prev,
        [target]: prev[target]
          ? { ...prev[target]!, loading: true, error: null }
          : {
              payload: null as unknown as DecorationAdminPayload,
              draft: draftFromConfig(validateDecorationConfig(
                { schemaVersion: 1, mode: "off", manualPackId: null, manualSince: null, packs: [] },
                DECORATION_MANIFEST,
              ).config!),
              baseline: draftFromConfig(validateDecorationConfig(
                { schemaVersion: 1, mode: "off", manualPackId: null, manualSince: null, packs: [] },
                DECORATION_MANIFEST,
              ).config!),
              receivedAt: Date.now(),
              loading: true,
              error: null,
              dirty: false,
            },
      }));
      try {
        const payload = await adminApi.getDecorations(target);
        const draft = draftFromConfig(payload.config);
        setSlots((prev) => ({
          ...prev,
          [target]: {
            payload,
            draft,
            baseline: clone(draft),
            receivedAt: Date.now(),
            loading: false,
            error: null,
            dirty: false,
          },
        }));
      } catch (err) {
        const message = err instanceof Error ? err.message : t("compatibility.loadError");
        setSlots((prev) => {
          const existing = prev[target];
          if (!existing) return prev;
          return {
            ...prev,
            [target]: { ...existing, loading: false, error: message },
          };
        });
        toast.error(message);
      }
    },
    [slots],
  );

  React.useEffect(() => {
    if (!slots[env] && !slot) void loadEnv(env);
  }, [env, loadEnv, slot, slots]);

  const patchDraft = React.useCallback(
    (updater: (draft: DecorationConfig) => DecorationConfig) => {
      setSlots((prev) => {
        const current = prev[env];
        if (!current || !current.payload) return prev;
        const draft = updater(clone(current.draft));
        return {
          ...prev,
          [env]: {
            ...current,
            draft,
            dirty: JSON.stringify(draft) !== JSON.stringify(current.baseline),
          },
        };
      });
    },
    [env],
  );

  const validation = React.useMemo(() => {
    if (!slot?.draft) return null;
    return validateDecorationConfig(slot.draft, manifest);
  }, [slot?.draft, manifest]);
  const normalizedDraft = validation?.ok && validation.config ? validation.config : null;
  const draftKey = normalizedDraft ? JSON.stringify(normalizedDraft) : "";
  const errors = validation?.errors ?? [];

  const zone: DecorationTimezone = React.useMemo(() => {
    const timezone = slot?.payload?.timezone;
    return timezone && isValidTimezone(timezone)
      ? timezone
      : { kind: "iana", name: "UTC" };
  }, [slot?.payload?.timezone]);

  const simParsed = React.useMemo(() => {
    if (!simValue) return { empty: true, epoch: null as number | null, error: null as "format" | "range" | null };
    const parsed = parseLocalDateTimeString(simValue);
    if (!parsed) return { empty: false, epoch: null, error: "format" as const };
    const epoch = resolveWallToEpoch(zone, parsed);
    if (epoch === null) return { empty: false, epoch: null, error: "range" as const };
    return { empty: false, epoch, error: null };
  }, [simValue, zone]);
  const simError = simParsed.error
    ? t(simParsed.error === "format" ? "decoration.simFormat" : "decoration.simOutOfRange")
    : null;

  const evalNow = React.useMemo(() => {
    if (!simParsed.empty) return simParsed.epoch ?? Date.now();
    if (!slot?.payload) return Date.now();
    return slot.payload.serverNow + Math.max(0, nowTick - slot.receivedAt);
  }, [nowTick, simParsed, slot?.payload, slot?.receivedAt]);

  const nowLocal = React.useMemo(
    () => epochToLocalDateTime(zone, Number.isFinite(evalNow) ? evalNow : Date.now()),
    [zone, evalNow],
  );

  const snapshot = React.useMemo(() => {
    if (!normalizedDraft || !slot?.payload || simParsed.error) return null;
    try {
      return buildDecorationSnapshot(normalizedDraft, zone, evalNow, {
        fingerprint: "draft",
        upcomingLimit: 6,
      });
    } catch {
      return null;
    }
  }, [normalizedDraft, slot?.payload, simParsed.error, zone, evalNow]);

  // Live page preview: debounce draft changes, post the env-bound transient,
  // then point the iframe at the real site with the token + simulation query.
  React.useEffect(() => {
    const clearPreview = () => {
      setPreview((prev) =>
        prev.status === "idle" && prev.src === null && !prev.message
          ? prev
          : { ...prev, status: "idle", src: null, message: undefined },
      );
    };
    if (section !== "preview" || !normalizedDraft || !slot?.payload || simParsed.error) {
      clearPreview();
      return;
    }
    const baseUrl = slot.payload.previewUrls?.[env];
    if (!baseUrl) {
      setPreview({
        status: "error",
        src: null,
        token: null,
        env,
        message: t("decoration.previewNoSite"),
      });
      return;
    }
    let cancelled = false;
    setPreview((prev) => ({ ...prev, status: "posting", message: undefined }));
    const timer = window.setTimeout(async () => {
      const token = tokensRef.current[env] ?? createPreviewToken();
      tokensRef.current[env] = token;
      try {
        await adminApi.saveDecorationPreview(env, token, normalizedDraft);
        if (cancelled) return;
        const url = new URL(baseUrl);
        url.searchParams.set("maltose_decoration_preview", token);
        if (simValue) url.searchParams.set("decor_sim", simValue);
        if (forcedPack) url.searchParams.set("decor_pack", forcedPack);
        url.searchParams.set("decor_preview_rev", String(++previewRevRef.current));
        setPreview({ status: "ready", token, src: url.toString(), env });
      } catch (err) {
        if (cancelled) return;
        setPreview({
          status: "error",
          token,
          src: null,
          env,
          message: err instanceof Error ? err.message : t("decoration.previewError"),
        });
      }
    }, 550);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
    // draftKey captures normalized config changes; other deps are scalar.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [section, env, draftKey, simValue, forcedPack, simParsed.error, previewNonce, slot?.payload?.previewUrls?.[env]]);

  const save = async () => {
    if (!normalizedDraft || saving) return;
    setSaving(true);
    try {
      const result = await adminApi.saveDecorations(env, normalizedDraft);
      const nextDraft = draftFromConfig(result.config);
      setSlots((prev) => ({
        ...prev,
        [env]: {
          payload: result,
          draft: nextDraft,
          baseline: clone(nextDraft),
          receivedAt: Date.now(),
          loading: false,
          error: null,
          dirty: false,
        },
      }));
      setConfirmPublish(false);
      toast.success(
        result.unchanged
          ? t("decoration.noChanges")
          : env === "production"
            ? t("decoration.productionPublished")
            : t("decoration.devSaved"),
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t("compatibility.saveError"));
    } finally {
      setSaving(false);
    }
  };

  const copyToProduction = async () => {
    if (!normalizedDraft || copying) return;
    const existing = slots.production;
    if (existing?.dirty) {
      toast.error(t("decoration.productionDirty"));
      return;
    }
    setCopying(true);
    try {
      let productionSlot = existing;
      if (!productionSlot?.payload) {
        const payload = await adminApi.getDecorations("production");
        const base = draftFromConfig(payload.config);
        productionSlot = {
          payload,
          draft: base,
          baseline: clone(base),
          receivedAt: Date.now(),
          loading: false,
          error: null,
          dirty: false,
        };
      }
      const copied = clone(normalizedDraft);
      copied.manualSince = null;
      setSlots((prev) => ({
        ...prev,
        production: {
          ...productionSlot!,
          draft: copied,
          dirty: JSON.stringify(copied) !== JSON.stringify(productionSlot!.baseline),
        },
      }));
      setEnv("production");
      toast.success(t("decoration.copied"));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t("decoration.copyError"));
    } finally {
      setCopying(false);
    }
  };

  const movePack = (index: number, direction: -1 | 1) => {
    patchDraft((draft) => {
      const nextIndex = index + direction;
      if (nextIndex < 0 || nextIndex >= draft.packs.length) return draft;
      const packs = [...draft.packs];
      [packs[index], packs[nextIndex]] = [packs[nextIndex], packs[index]];
      return { ...draft, packs };
    });
  };

  const rawSelectedDescription =
    normalizedDraft && snapshot
      ? describeDecorationState(normalizedDraft, snapshot)
      : null;
  const selectedDescription = rawSelectedDescription
    ? localizeDecorationState(rawSelectedDescription, manifest)
    : null;

  const reload = async () => {
    if (slot?.dirty && !window.confirm(t("decoration.reloadConfirm"))) return;
    await loadEnv(env, true);
  };

  const refreshPreview = () => {
    const token = tokensRef.current[env];
    if (token) {
      delete tokensRef.current[env];
      void adminApi.deleteDecorationPreview(token).catch(() => undefined);
    }
    setPreviewNonce((value) => value + 1);
  };

  if (!slot || (!slot.payload && slot.loading)) {
    return (
      <>
        <PageHeader
          title={t("节日装饰")}
          description={t("节日限定装饰包、自动日程、手动开关与真页面预览")}
        />
        <Card>
          <p className="text-sm text-muted-foreground">{t("加载中…")}</p>
        </Card>
      </>
    );
  }
  if (!slot.payload && slot.error) {
    return (
      <>
        <PageHeader
          title={t("节日装饰")}
          description={t("节日限定装饰包、自动日程、手动开关与真页面预览")}
        />
        <Card>
          <p className="mb-3 text-sm text-destructive">{slot.error}</p>
          <Button onClick={() => void loadEnv(env, true)}>{t("重试")}</Button>
        </Card>
      </>
    );
  }

  const envLabel = env === "dev" ? t("decoration.env.dev") : t("decoration.env.production");

  return (
    <>
      <PageHeader
        title={t("节日装饰")}
        description={t("节日限定装饰包、自动日程、手动开关与真页面预览")}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {slot.dirty && (
              <Button
                variant="ghost"
                onClick={() =>
                  patchDraft(() => clone(slot.baseline))
                }
              >

                {t("丢弃修改")}
              </Button>
            )}
            <Button
              onClick={() => {
                if (!normalizedDraft || saving) return;
                if (env === "production") setConfirmPublish(true);
                else void save();
              }}
              disabled={!normalizedDraft || saving || !slot.dirty}
            >
              {saving ? t("保存中…") : env === "production" ? t("发布正式配置") : t("保存并同步试运行")}
            </Button>
          </div>
        }
      />

      <Card className="mb-4 border-primary/30">
        <div className="flex flex-wrap items-start gap-4">
          <div className="flex rounded-lg border border-border p-1" role="tablist" aria-label={t("装饰环境")}>
            {(["dev", "production"] as const).map((item) => (
              <button
                key={item}
                type="button"
                role="tab"
                aria-selected={env === item}
                onClick={() => setEnv(item)}
                className={`rounded-md px-3 py-1.5 text-xs font-bold transition-colors ${
                  env === item
                    ? "bg-primary text-primary-foreground"
                    : "text-muted-foreground hover:bg-muted hover:text-foreground"
                }`}
              >
                {item === "dev" ? t("开发站试运行") : t("正式站发布")}
                {slots[item]?.dirty ? " ·" : ""}
              </button>
            ))}
          </div>
          <div className="min-w-64 flex-1 text-xs leading-relaxed text-muted-foreground">
            {env === "dev" ? (
              <>

                {t("开发站独立保存试运行配置，保存后由 dev 服务端约 10 秒内同步；不会影响正式站。")}
              </>
            ) : (
              <>

                {t("正式配置发布后才会生效。请在「装饰设置」查看草稿状态和下次切换时间，在「页面预览」确认效果。")}
              </>
            )}
            {slot.dirty && (
              <span className="ml-1 font-semibold text-amber-600 dark:text-amber-400">

                {t("有未保存修改")}
              </span>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {env === "dev" && (
              <Button
                variant="secondary"
                onClick={() => void copyToProduction()}
                disabled={!normalizedDraft || copying}
              >
                <Copy className="size-4" />
                {copying ? t("复制中…") : t("复制为正式草稿")}
              </Button>
            )}
            <Button variant="ghost" onClick={() => void reload()} disabled={slot.loading}>
              <RefreshCw className="size-4" />

              {t("重新读取")}
            </Button>
          </div>
        </div>
      </Card>

      <div className="mb-4 flex flex-wrap gap-1 rounded-xl border border-border bg-muted/40 p-1" role="tablist" aria-label={t("节日装饰页面")}>
        {([
          ["settings", t("装饰设置")],
          ["preview", t("页面预览")],
        ] as const).map(([value, label]) => (
          <button
            key={value}
            type="button"
            role="tab"
            aria-selected={section === value}
            aria-controls={`decoration-${value}-panel`}
            tabIndex={section === value ? 0 : -1}
            onKeyDown={(event) => {
              if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
                event.preventDefault();
                const next = value === "settings" ? "preview" : "settings";
                setSection(next);
                document.getElementById(`decoration-tab-${next}`)?.focus();
              }
            }}
            onClick={() => setSection(value)}
            id={`decoration-tab-${value}`}
            className={`rounded-lg px-4 py-2 text-sm font-semibold transition-colors ${
              section === value
                ? "bg-background text-foreground shadow-sm"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {section === "settings" ? (
      <section id="decoration-settings-panel" role="tabpanel" aria-label={t("装饰设置")}>
      {errors.length > 0 && (
        <Card className="mb-4 border-destructive/60 bg-destructive/5">
          <div className="mb-2 text-sm font-bold text-destructive">{t("配置有误，修正后才能保存或预览")}</div>
          <ul className="list-disc space-y-1 pl-5 text-xs text-foreground/80">
            {errors.slice(0, 12).map((issue, index) => (
              <li key={`${issue.path}-${index}`}>
                {issue.path ? <code className="mr-1">{issue.path}</code> : null}
                {localizeDecorationError(issue.message)}
              </li>
            ))}
          </ul>
        </Card>
      )}

      <div className="min-w-0">
          <Card className="mb-4">
            <h3 className="mb-2 text-base font-bold">{t("草稿状态")}</h3>
            {selectedDescription && (
              <p className="mb-3 rounded-lg bg-primary/10 px-3 py-2 text-xs font-semibold text-foreground/85">
                {selectedDescription.label}{selectedDescription.separator}{selectedDescription.detail}
              </p>
            )}
            <StatusSummary snapshot={snapshot} zone={zone} evalNow={Number.isFinite(evalNow) ? evalNow : Date.now()} evaluateError={simError} manifest={manifest} />
          </Card>
          <Card className="mb-4">
            <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
              <div>
                <h3 className="text-base font-bold">{t("全站统一模式")}</h3>
                <p className="mt-1 text-xs text-muted-foreground">

                  {t("切到手动时暂停自动选择；切回按日程立即重新计算。切换模式会保留各包已填效果、日程和顺序。")}
                </p>
              </div>
              <span className="rounded-md bg-muted px-2 py-1 text-[11px] text-muted-foreground">

                {t("站点时区：")}{formatDecorationTimezone(zone, Number.isFinite(evalNow) ? evalNow : Date.now())}
              </span>
            </div>
            <div className="grid gap-2 sm:grid-cols-3" role="radiogroup" aria-label={t("全站模式")}>
              {(
                [
                  { value: "off", label: decorationModeLabel("off"), hint: t("不展示任何节日装饰") },
                  { value: "manual", label: decorationModeLabel("manual"), hint: t("临时换装或暂停自动选择") },
                  { value: "schedule", label: decorationModeLabel("schedule"), hint: t("按以下规则和优先级自动展示") },
                ] as Array<{ value: DecorationMode; label: string; hint: string }>
              ).map((item) => {
                const active = slot.draft.mode === item.value;
                return (
                  <button
                    key={item.value}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() =>
                      patchDraft((draft) => ({
                        ...draft,
                        mode: item.value,
                        manualPackId:
                          item.value === "manual"
                            ? draft.manualPackId || manifest.packs[0]?.id || null
                            : draft.manualPackId,
                      }))
                    }
                    className={`rounded-xl border p-3 text-left transition-colors ${
                      active
                        ? "border-primary bg-primary/10"
                        : "border-border bg-background/40 hover:bg-muted/50"
                    }`}
                  >
                    <div className="text-sm font-bold">{item.label}</div>
                    <div className="mt-1 text-[11px] text-muted-foreground">{item.hint}</div>
                  </button>
                );
              })}
            </div>
            {slot.draft.mode === "manual" && (
              <div className="mt-3 max-w-sm">
                <Labeled label={t("手动指定的装饰包")}>
                  <select
                    value={slot.draft.manualPackId ?? ""}
                    onChange={(e) =>
                      patchDraft((draft) => ({
                        ...draft,
                        manualPackId: e.target.value || null,
                      }))
                    }
                  >
                    {manifest.packs.map((pack) => (
                      <option key={pack.id} value={pack.id}>
                        {decorationPackDisplay(pack)}
                      </option>
                    ))}
                  </select>
                </Labeled>
              </div>
            )}
          </Card>

          {manifest.packs.map((manifestPack) => {
            const index = slot.draft.packs.findIndex((pack) => pack.id === manifestPack.id);
            const pack = slot.draft.packs[index];
            if (!pack) return null;
            return (
              <PackEditor
                key={pack.id}
                pack={pack}
                manifest={manifest}
                index={index}
                total={slot.draft.packs.length}
                now={nowLocal}
                onChange={(next) =>
                  patchDraft((draft) => ({
                    ...draft,
                    packs: draft.packs.map((item) => (item.id === next.id ? next : item)),
                  }))
                }
                onMove={(direction) => movePack(index, direction)}
              />
            );
          })}
        </div>
      </section>
      ) : (
      <section id="decoration-preview-panel" role="tabpanel" aria-label={t("页面预览")}>
        <Card className="mb-4">
          <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
            <div>
              <h3 className="text-base font-bold">{t("真页面预览")}</h3>
              <p className="mt-1 text-xs leading-relaxed text-muted-foreground">

                {t("预览")}{envLabel}{t("的当前草稿，无需保存。预览链接一小时后过期，不影响访客。")}
              </p>
            </div>
            <Button variant="secondary" className="h-8 px-2.5 text-xs" onClick={refreshPreview}>
              <RefreshCw className="size-3.5" />{t("刷新预览")}
            </Button>
          </div>
          <div className="mb-3 grid grid-cols-[repeat(auto-fit,minmax(min(100%,15rem),1fr))] gap-3">
            <Labeled
              label={t("模拟站点时间（可选）")}
              hint={t("按站点时区解释；留空使用当前站点时间。支持跨夏令时前后移动。")}
            >
              <input
                type="datetime-local"
                value={simValue}
                onChange={(e) => setSimValue(e.target.value)}
              />
            </Labeled>
            <Labeled
              label={t("直接预览装饰包（可选）")}
              hint={t("选择后不受草稿模式和日程限制，直接查看该包当前效果。")}
            >
              <select value={forcedPack} onChange={(e) => setForcedPack(e.target.value)}>
                <option value="">{t("跟随草稿模式与日程")}</option>
                {manifest.packs.map((pack) => (
                  <option key={pack.id} value={pack.id}>

                    {t("强制：")}{decorationPackDisplay(pack)}
                  </option>
                ))}
              </select>
            </Labeled>
          </div>
          {simError && <p className="mb-2 text-xs font-semibold text-destructive">{simError}</p>}
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <div className="flex rounded-lg border border-border p-1" role="group" aria-label={t("预览视口")}>
              {(
                [
                  { value: "desktop", label: t("桌面"), icon: Monitor },
                  { value: "mobile", label: t("手机"), icon: Smartphone },
                ] as const
              ).map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.value}
                    type="button"
                    aria-pressed={device === item.value}
                    onClick={() => setDevice(item.value)}
                    className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold ${
                      device === item.value
                        ? "bg-primary text-primary-foreground"
                        : "text-muted-foreground hover:bg-muted hover:text-foreground"
                    }`}
                  >
                    <Icon className="size-3.5" />
                    {item.label}
                  </button>
                );
              })}
            </div>
            {preview.src && preview.env === env && (
              <a
                href={preview.src}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline"
              >
                <ExternalLink className="size-3.5" />

                {t("在新窗口打开预览")}
              </a>
            )}
            {preview.status === "posting" && (
              <span className="text-xs text-muted-foreground">{t("正在更新预览…")}</span>
            )}
            {preview.status === "error" && (
              <span className="text-xs font-semibold text-destructive">{preview.message}</span>
            )}
          </div>
          {preview.src && preview.env === env ? (
            <div
              className={`mx-auto w-full overflow-hidden rounded-xl border border-border bg-background shadow-inner ${
                device === "mobile" ? "max-w-[392px]" : "max-w-full"
              }`}
            >
              <iframe
                key={`${env}:${preview.src}`}
                title={t("节日装饰页面预览")}
                src={preview.src}
                className={`block w-full border-0 bg-background ${
                  device === "mobile" ? "h-[760px]" : "h-[75vh] min-h-[560px]"
                }`}
                loading="lazy"
                sandbox="allow-scripts allow-same-origin allow-forms allow-popups"
              />
            </div>
          ) : preview.status === "error" ? null : (
            <div className="flex h-64 items-center justify-center rounded-xl border border-dashed border-border text-xs text-muted-foreground">
              {normalizedDraft ? t("预览准备中…") : t("修正配置错误后生成页面预览")}
            </div>
          )}
          <p className="mt-2 text-[11px] leading-relaxed text-muted-foreground">

            {t("预览只渲染草稿并禁用访客偏好保存与文章阅读量记录；嵌入受限时可使用新窗口打开。")}
          </p>
        </Card>
      </section>
      )}

      {confirmPublish && (
        <div
          className="fixed inset-0 z-[120] flex items-center justify-center bg-black/55 p-4"
          role="presentation"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setConfirmPublish(false);
          }}
        >
          <div
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="decor-publish-title"
            className="w-full max-w-lg rounded-xl border border-border bg-card p-5 text-card-foreground shadow-2xl"
          >
            <h3 id="decor-publish-title" className="text-base font-bold">

              {t("确认发布正式站节日装饰配置？")}
            </h3>
            <p className="mt-2 text-sm leading-relaxed text-muted-foreground">

              {t("该操作会更新正式站配置、递增版本并通知所有在线访客立即切换。当前草稿：")}
              <span className="font-semibold text-foreground">
                {normalizedDraft?.mode === "off"
                  ? decorationModeLabel("off")
                  : normalizedDraft?.mode === "manual"
                    ? t("decoration.manual", {
                        name: decorationPackNameById(
                          normalizedDraft.manualPackId,
                          findDecorationPack(normalizedDraft.manualPackId ?? "", manifest)?.name ??
                            normalizedDraft.manualPackId ??
                            "",
                          manifest,
                        ),
                      })
                    : t("按日程")}
              </span>

              {t("。请确认已在「页面预览」中核对效果。")}
            </p>
            <div className="mt-4 flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setConfirmPublish(false)} disabled={saving}>

                {t("取消")}
              </Button>
              <Button onClick={() => void save()} disabled={saving}>
                {saving ? t("发布中…") : t("确认发布正式设置")}
              </Button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

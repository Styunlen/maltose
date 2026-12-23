/** Shared, UI-independent domain model for seasonal site decorations. */

export type DecorationEnvironment = "dev" | "production";
export type DecorationMode = "off" | "manual" | "schedule";

export interface DecorationSelectOption {
  value: string;
  label: string;
}

export type DecorationField =
  | {
      key: string;
      label: string;
      type: "toggle";
      default: boolean;
      help?: string;
    }
  | {
      key: string;
      label: string;
      type: "select";
      default: string;
      options: DecorationSelectOption[];
      help?: string;
    }
  | {
      key: string;
      label: string;
      type: "range";
      default: number;
      min: number;
      max: number;
      step?: number;
      help?: string;
    };

export interface DecorationPackManifest {
  id: string;
  name: string;
  description?: string;
  version: number;
  /** Key resolved by the front end to a rendering module; never executed from config. */
  renderer: string;
  fields: DecorationField[];
}

export interface DecorationManifest {
  schemaVersion: number;
  packs: DecorationPackManifest[];
}

export type DecorationSettingValue = boolean | string | number;
export type DecorationSettings = Record<string, DecorationSettingValue>;

export type LunarLeapPolicy = "common" | "leap" | "both";

export interface LocalMinute {
  /** Minutes from midnight, 0..1439. */
  minute: number;
}

export interface LocalDate {
  year: number;
  month: number;
  day: number;
}

export interface LocalDateTime extends LocalDate, LocalMinute {}

export interface OnceRule {
  id: string;
  label?: string;
  enabled: boolean;
  type: "once";
  start: LocalDateTime;
  /** Exclusive end instant in the configured local wall clock. */
  end: LocalDateTime;
}

export interface SolarAnnualRule {
  id: string;
  label?: string;
  enabled: boolean;
  type: "solar-annual";
  start: { month: number; day: number } & LocalMinute;
  /** Exclusive. An end at or before start means the following Gregorian year. */
  end: { month: number; day: number } & LocalMinute;
}

export interface LunarEndpoint {
  month: number;
  /** 1..30, or "last" meaning the month's actual last day. */
  day: number | "last";
  leap: LunarLeapPolicy;
  minute: number;
}

export interface LunarAnnualRule {
  id: string;
  label?: string;
  enabled: boolean;
  type: "lunar-annual";
  start: LunarEndpoint;
  /** Exclusive. Pairing picks the same lunar year when possible, then the next year. */
  end: LunarEndpoint;
}

export interface EveryDaysRule {
  id: string;
  label?: string;
  enabled: boolean;
  type: "every-days";
  start: LocalDateTime;
  /** Real elapsed duration of each occurrence, in minutes. */
  durationMinutes: number;
  /** Calendar-day spacing between occurrences, anchored at the first start. */
  intervalDays: number;
  /** Recurrences whose start local date is after this date are not shown. */
  until?: LocalDate | null;
}

export type DecorationRule =
  | OnceRule
  | SolarAnnualRule
  | LunarAnnualRule
  | EveryDaysRule;

export interface DecorationPackConfig {
  id: string;
  autoEnabled: boolean;
  settings: DecorationSettings;
  rules: DecorationRule[];
}

export interface DecorationConfig {
  schemaVersion: 1;
  mode: DecorationMode;
  manualPackId: string | null;
  /** Activation marker persisted on save for manual-mode segment identity. */
  manualSince: number | null;
  packs: DecorationPackConfig[];
}

export interface StoredDecorationConfig extends DecorationConfig {
  revision: number;
  updatedAt: number;
}

export type DecorationTimezone =
  | { kind: "iana"; name: string }
  | { kind: "fixed"; offsetMinutes: number };

export interface DecorationPackView {
  packId: string;
  name: string;
  settings: DecorationSettings;
  segmentKey: string;
  startedAt: number | null;
}

export type DecorationReason =
  | "off"
  | "manual"
  | "manual-missing"
  | "schedule"
  | "schedule-none";

export interface DecorationCurrentView extends DecorationPackView {
  endsAt: number | null;
  reason: DecorationReason;
  ruleId?: string;
}

export interface DecorationUpcomingView {
  at: number;
  current: DecorationPackView | null;
}

export interface DecorationSnapshot {
  schemaVersion: 1;
  fingerprint: string;
  serverNow: number;
  timezone: DecorationTimezone;
  current: DecorationCurrentView | null;
  upcoming: DecorationUpcomingView[];
}

export interface DecorationInterval {
  start: number;
  end: number;
}

export interface DecorationValidationIssue {
  path: string;
  message: string;
}

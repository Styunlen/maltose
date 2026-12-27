/* Hallmark · pre-emit critique: P5 H4 E5 S4 R5 V5 */
/**
 * Relative-time formatting (pattern studied from blog.anheyu.com): cards read
 * "2个月前" instead of absolute dates, giving the feed a new-content pulse.
 * Past ~1 year falls back to absolute date so old posts don't read as stale.
 */

import {
  formatCommentTime as commentTime,
  formatPostRelative as postRelative,
  type CommentTimestamp,
} from "@maltose/core/time";
import { getLang } from "./i18n";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const MONTH = 30 * DAY;
const YEAR = 365 * DAY;
let englishTime: Intl.RelativeTimeFormat | undefined;

function ago(value: number, unit: Intl.RelativeTimeFormatUnit) {
  englishTime ??= new Intl.RelativeTimeFormat("en");
  return englishTime.format(-value, unit);
}

// Core owns the Asia/Shanghai and visitor calendar cutoffs (shared with the
// mini-program). Adapt only its finite set of relative labels, never content.
const units = { 分钟: "minute", 小时: "hour", 天: "day", 个月: "month", 年: "year" } as const;
function englishLabel(label: string): string {
  if (label === "刚刚") return "just now";
  const [day, clock] = label.split(" ");
  if (day === "今天" || day === "昨天" || day === "前天") {
    const text = day === "今天" ? "Today" : day === "昨天" ? "Yesterday" : ago(2, "day");
    return clock ? `${text} at ${clock}` : text;
  }
  const match = /^(\d+) (分钟|小时|天|个月|年)前(?: (\d\d:\d\d))?$/.exec(label);
  if (!match) return label;
  const text = ago(Number(match[1]), units[match[2] as keyof typeof units]);
  return match[3] ? `${text} at ${match[3]}` : text;
}

export function localizedDayLabel(label: string): string {
  return getLang() === "en" ? englishLabel(label) : label;
}

export function formatCommentTime(input: CommentTimestamp, now = new Date()) {
  const time = commentTime(input, now);
  if (getLang() === "zh") return time;
  const relative = englishLabel(time.relative);
  return { ...time, relative, display: time.display === time.relative ? relative : englishLabel(time.display) };
}

export function formatPostRelative(date: string, now = new Date()) {
  return localizedDayLabel(postRelative(date, now));
}

export function formatRelativeTime(iso: string | Date, now: Date = new Date()): string {
  const then = typeof iso === "string" ? new Date(iso) : iso;
  if (Number.isNaN(then.getTime())) return "";
  const diff = now.getTime() - then.getTime();
  if (getLang() === "en") {
    if (diff < MINUTE) return "just now";
    if (diff >= YEAR) return then.toLocaleDateString("en", { year: "numeric", month: "long", day: "numeric" });
    if (diff < HOUR) return ago(Math.floor(diff / MINUTE), "minute");
    if (diff < DAY) return ago(Math.floor(diff / HOUR), "hour");
    if (diff < MONTH) return ago(Math.floor(diff / DAY), "day");
    return ago(Math.floor(diff / MONTH), "month");
  }
  if (diff < MINUTE) return "刚刚";
  if (diff < HOUR) return `${Math.floor(diff / MINUTE)} 分钟前`;
  if (diff < DAY) return `${Math.floor(diff / HOUR)} 小时前`;
  if (diff < MONTH) return `${Math.floor(diff / DAY)} 天前`;
  if (diff < YEAR) return `${Math.floor(diff / MONTH)} 个月前`;
  return then.toLocaleDateString("zh-CN", { year: "numeric", month: "long", day: "numeric" });
}

export function isNew(iso: string | Date, days = 30, now: Date = new Date()): boolean {
  const then = typeof iso === "string" ? new Date(iso) : iso;
  if (Number.isNaN(then.getTime())) return false;
  return now.getTime() - then.getTime() <= days * DAY;
}

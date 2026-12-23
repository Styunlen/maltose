import type {
  DecorationTimezone,
  LocalDate,
  LocalDateTime,
} from "./types";

/** Civil-date helpers and wall-clock conversion without changing host TZ. */

const DAY_MS = 86_400_000;
const formatterCache = new Map<string, Intl.DateTimeFormat>();

export interface LocalParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
}

export function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

export function daysInMonth(year: number, month: number): number {
  if (month === 2) return isLeapYear(year) ? 29 : 28;
  return [4, 6, 9, 11].includes(month) ? 30 : 31;
}

export function isValidLocalDate(date: LocalDate): boolean {
  if (
    !Number.isInteger(date.year) ||
    !Number.isInteger(date.month) ||
    !Number.isInteger(date.day)
  ) {
    return false;
  }
  if (date.year < 1900 || date.year > 2200) return false;
  if (date.month < 1 || date.month > 12) return false;
  return date.day >= 1 && date.day <= daysInMonth(date.year, date.month);
}

function utcMillis(year: number, month: number, day: number, hour = 0, minute = 0, second = 0): number {
  const d = new Date(0);
  d.setUTCFullYear(year, month - 1, day);
  d.setUTCHours(hour, minute, second, 0);
  return d.getTime();
}

export function localDateToOrdinal(date: LocalDate): number {
  return Math.floor(utcMillis(date.year, date.month, date.day) / DAY_MS);
}

export function ordinalToLocalDate(ordinal: number): LocalDate {
  const d = new Date(ordinal * DAY_MS);
  return {
    year: d.getUTCFullYear(),
    month: d.getUTCMonth() + 1,
    day: d.getUTCDate(),
  };
}

export function addLocalDays(date: LocalDate, days: number): LocalDate {
  return ordinalToLocalDate(localDateToOrdinal(date) + days);
}

export function compareLocalDates(a: LocalDate, b: LocalDate): number {
  return localDateToOrdinal(a) - localDateToOrdinal(b);
}

function getFormatter(timeZone: string): Intl.DateTimeFormat {
  let formatter = formatterCache.get(timeZone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat("en-CA", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23",
    });
    formatterCache.set(timeZone, formatter);
  }
  return formatter;
}

export function isValidTimezone(zone: DecorationTimezone): boolean {
  if (zone.kind === "fixed") {
    return (
      Number.isFinite(zone.offsetMinutes) &&
      zone.offsetMinutes >= -14 * 60 &&
      zone.offsetMinutes <= 14 * 60 &&
      Math.abs(zone.offsetMinutes - Math.round(zone.offsetMinutes)) < 1e-9
    );
  }
  if (!zone.name || typeof zone.name !== "string") return false;
  try {
    getFormatter(zone.name).format(new Date(0));
    return true;
  } catch {
    return false;
  }
}

export function localPartsAt(zone: DecorationTimezone, epochMs: number): LocalParts {
  if (zone.kind === "fixed") {
    const d = new Date(epochMs + zone.offsetMinutes * 60_000);
    return {
      year: d.getUTCFullYear(),
      month: d.getUTCMonth() + 1,
      day: d.getUTCDate(),
      hour: d.getUTCHours(),
      minute: d.getUTCMinutes(),
      second: d.getUTCSeconds(),
    };
  }
  const parts = getFormatter(zone.name).formatToParts(new Date(epochMs));
  const map: Record<string, number> = {};
  for (const part of parts) {
    if (part.type !== "literal") map[part.type] = Number(part.value);
  }
  return {
    year: map.year,
    month: map.month,
    day: map.day,
    hour: map.hour === 24 ? 0 : map.hour,
    minute: map.minute,
    second: map.second,
  };
}

function offsetMinutesAt(zone: DecorationTimezone, epochMs: number): number {
  if (zone.kind === "fixed") return zone.offsetMinutes;
  const truncated = Math.floor(epochMs / 1000) * 1000;
  const p = localPartsAt(zone, truncated);
  return Math.round(
    (utcMillis(p.year, p.month, p.day, p.hour, p.minute, p.second) - truncated) /
      60_000,
  );
}

export interface ResolveWallOptions {
  /** Interpret a nonexistent spring-forward wall time as the earlier offset (moves past the gap). */
  gap?: "forward";
}

/**
 * Resolve a local civil date/time to an absolute epoch in the decoration zone.
 *
 * DST rules: an ambiguous fall-back time chooses the earlier occurrence; a
 * nonexistent spring-forward time moves forward over the gap (preserving the
 * pre-transition offset, e.g. 02:30 -> 03:30 in a one-hour gap).
 */
export function resolveWallToEpoch(
  zone: DecorationTimezone,
  date: LocalDateTime,
): number | null {
  if (!isValidTimezone(zone)) return null;
  const baseDate = { year: date.year, month: date.month, day: date.day };
  if (!isValidLocalDate(baseDate)) return null;
  if (
    !Number.isInteger(date.minute) ||
    date.minute < 0 ||
    date.minute > 1439
  ) {
    return null;
  }
  const hour = Math.floor(date.minute / 60);
  const minute = date.minute % 60;
  const guess = utcMillis(date.year, date.month, date.day, hour, minute, 0);

  if (zone.kind === "fixed") {
    return guess - zone.offsetMinutes * 60_000;
  }

  const offsets = new Set<number>();
  for (const delta of [-2, -1, 0, 1, 2]) {
    offsets.add(offsetMinutesAt(zone, guess + delta * DAY_MS));
  }
  const matches: number[] = [];
  const candidates: number[] = [];
  for (const offset of offsets) {
    const candidate = guess - offset * 60_000;
    candidates.push(candidate);
    const p = localPartsAt(zone, candidate);
    if (
      p.year === date.year &&
      p.month === date.month &&
      p.day === date.day &&
      p.hour === hour &&
      p.minute === minute &&
      p.second === 0
    ) {
      matches.push(candidate);
    }
  }
  if (matches.length > 0) return Math.min(...matches);
  // Nonexistent wall time inside a gap: the largest candidate uses the
  // pre-transition offset and lands after the gap.
  return Math.max(...candidates);
}

export function epochToLocalDate(
  zone: DecorationTimezone,
  epochMs: number,
): LocalDate {
  const p = localPartsAt(zone, epochMs);
  return { year: p.year, month: p.month, day: p.day };
}

export function epochToLocalDateTime(
  zone: DecorationTimezone,
  epochMs: number,
): LocalDateTime {
  const p = localPartsAt(zone, epochMs);
  return {
    year: p.year,
    month: p.month,
    day: p.day,
    minute: p.hour * 60 + p.minute,
  };
}

export function formatLocalDateTime(date: LocalDateTime): string {
  const hour = String(Math.floor(date.minute / 60)).padStart(2, "0");
  const minute = String(date.minute % 60).padStart(2, "0");
  return `${date.year}-${String(date.month).padStart(2, "0")}-${String(date.day).padStart(2, "0")}T${hour}:${minute}`;
}

export function parseLocalDateTimeString(
  value: string,
): LocalDateTime | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(value.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const hour = Number(match[4]);
  const minute = Number(match[5]);
  if (hour > 23 || minute > 59) return null;
  if (!isValidLocalDate({ year, month, day })) return null;
  return { year, month, day, minute: hour * 60 + minute };
}

export function timezoneOffsetMinutes(zone: DecorationTimezone, epochMs: number): number {
  return offsetMinutesAt(zone, epochMs);
}

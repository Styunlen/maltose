import { LunarDay, LunarYear, SolarDay } from "tyme4ts";
import type { LocalDate, LunarEndpoint } from "./types";

/**
 * Chinese lunar calendar adapter. All lunar tables come from the pinned
 * tyme4ts package so Node, Bun, browsers and tests use the same data instead
 * of relying on runtime ICU differences.
 */

export interface LunarMonthInfo {
  year: number;
  month: number;
  isLeap: boolean;
  dayCount: number;
  /** Negative month key used by tyme4ts (e.g. -6 for leap sixth month). */
  monthKey: number;
}

export interface LunarDayCandidate {
  lunarYear: number;
  month: number;
  isLeap: boolean;
  day: number;
  solar: LocalDate;
}

const MIN_YEAR = 1900;
const MAX_YEAR = 2200;
const monthCache = new Map<number, LunarMonthInfo[]>();

export function getLunarMonths(year: number): LunarMonthInfo[] {
  if (!Number.isInteger(year) || year < MIN_YEAR || year > MAX_YEAR) return [];
  const cached = monthCache.get(year);
  if (cached) return cached;
  try {
    const months = LunarYear.fromYear(year)
      .getMonths()
      .map((month) => {
        const value = month.getMonth();
        const isLeap = month.isLeap();
        return {
          year,
          month: value,
          isLeap,
          dayCount: month.getDayCount(),
          monthKey: isLeap ? -value : value,
        };
      });
    monthCache.set(year, months);
    return months;
  } catch {
    return [];
  }
}

export function lunarToGregorian(
  lunarYear: number,
  month: number,
  isLeap: boolean,
  day: number,
): LocalDate | null {
  try {
    const info = getLunarMonths(lunarYear).find(
      (m) => m.month === month && m.isLeap === isLeap,
    );
    if (!info || day < 1 || day > info.dayCount) return null;
    const solar = LunarDay.fromYmd(lunarYear, info.monthKey, day).getSolarDay();
    return {
      year: solar.getYear(),
      month: solar.getMonth(),
      day: solar.getDay(),
    };
  } catch {
    return null;
  }
}

export function gregorianToLunar(
  date: LocalDate,
): { year: number; month: number; isLeap: boolean; day: number } | null {
  try {
    const lunar = SolarDay.fromYmd(date.year, date.month, date.day).getLunarDay();
    const month = lunar.getLunarMonth();
    const value = Math.abs(month.getMonth());
    return {
      year: month.getYear(),
      month: value,
      isLeap: month.isLeap(),
      day: lunar.getDay(),
    };
  } catch {
    return null;
  }
}

/**
 * Resolve all occurrences of an endpoint specification inside one lunar year.
 * A missing leap month or a missing 30th day returns no candidates for that
 * occurrence; it never silently shifts to another date.
 */
export function lunarEndpointCandidates(
  lunarYear: number,
  endpoint: LunarEndpoint,
): LunarDayCandidate[] {
  const months = getLunarMonths(lunarYear).filter((month) => {
    if (month.month !== endpoint.month) return false;
    if (endpoint.leap === "common") return !month.isLeap;
    if (endpoint.leap === "leap") return month.isLeap;
    return true;
  });
  const result: LunarDayCandidate[] = [];
  for (const month of months) {
    const day = endpoint.day === "last" ? month.dayCount : endpoint.day;
    if (day < 1 || day > month.dayCount) continue;
    const solar = lunarToGregorian(lunarYear, month.month, month.isLeap, day);
    if (!solar) continue;
    result.push({
      lunarYear,
      month: month.month,
      isLeap: month.isLeap,
      day,
      solar,
    });
  }
  return result;
}

export function hasLeapMonth(year: number, month: number): boolean {
  return getLunarMonths(year).some((m) => m.month === month && m.isLeap);
}

import { describe, expect, it } from "vitest";
import {
  commentDateTime,
  commentDateValue,
  commentLocalDayKey,
  formatCommentClock,
  formatCommentDayLabel,
  formatCommentEdited,
  formatCommentTime,
} from "./time";

function localClock(utcTimestamp: string): string {
  return new Intl.DateTimeFormat("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(new Date(utcTimestamp));
}

function localDay(utcTimestamp: string): string {
  return new Intl.DateTimeFormat("en-CA", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(utcTimestamp));
}

describe("comment timestamps", () => {
  it("prefers dateGmt as canonical UTC over site-local date", () => {
    const timestamp = {
      date: "2026-09-09T12:00:00",
      dateGmt: "2026-09-09T04:00:00",
    };

    expect(commentDateTime(timestamp)).toBe("2026-09-09T04:00:00.000Z");
    expect(commentDateValue(timestamp)).toBe(Date.parse("2026-09-09T04:00:00.000Z"));
  });

  it("parses date fallback as Asia/Shanghai site-local time", () => {
    const timestamp = { date: "2026-09-09T12:00:00" };

    expect(commentDateTime(timestamp)).toBe("2026-09-09T04:00:00.000Z");
  });

  it("formats using dateGmt precedence", () => {
    const timestamp = {
      date: "2026-09-09T20:00:00",
      dateGmt: "2026-09-09T04:00:00",
    };
    const now = new Date("2026-09-09T05:00:00.000Z");

    expect(formatCommentTime(timestamp, now).display).toBe("1 小时前");
  });

  it("includes visitor-local clock time for yesterday comments", () => {
    const timestamp = { dateGmt: "2026-09-08T04:34:00" };
    const now = new Date("2026-09-09T05:34:00.000Z");

    expect(formatCommentTime(timestamp, now)).toMatchObject({
      display: `昨天 ${localClock("2026-09-08T04:34:00.000Z")}`,
      relative: `昨天 ${localClock("2026-09-08T04:34:00.000Z")}`,
    });
  });

  it("includes visitor-local clock time for day-before-yesterday comments", () => {
    const timestamp = { dateGmt: "2026-09-07T04:34:00" };
    const now = new Date("2026-09-09T05:34:00.000Z");

    expect(formatCommentTime(timestamp, now)).toMatchObject({
      display: `前天 ${localClock("2026-09-07T04:34:00.000Z")}`,
      relative: `前天 ${localClock("2026-09-07T04:34:00.000Z")}`,
    });
  });

  it("includes visitor-local clock time for older day-relative comments", () => {
    const timestamp = { dateGmt: "2026-09-06T04:34:00" };
    const now = new Date("2026-09-09T05:34:00.000Z");

    expect(formatCommentTime(timestamp, now)).toMatchObject({
      display: `3 天前 ${localClock("2026-09-06T04:34:00.000Z")}`,
      relative: `3 天前 ${localClock("2026-09-06T04:34:00.000Z")}`,
    });
  });

  it("formats bubble clock, day key and sticky labels in local time", () => {
    const timestamp = { dateGmt: "2026-09-08T04:34:00" };
    const today = localDay(new Date().toISOString());
    const old = "2020-01-02";

    expect(formatCommentClock(timestamp)).toBe(
      localClock("2026-09-08T04:34:00.000Z"),
    );
    expect(commentLocalDayKey(timestamp)).toBe(
      localDay("2026-09-08T04:34:00.000Z"),
    );
    expect(formatCommentDayLabel(today)).toBe("今天");
    expect(formatCommentDayLabel(old)).toBe(old);
  });

  it("formats edited timestamps with day/year context", () => {
    const sent = { dateGmt: "2026-09-07T04:00:00" };

    const sameDay = "2026-09-07T10:20:00Z";
    expect(formatCommentEdited(sameDay, sent)).toBe(
      `edited ${localClock(sameDay)}`,
    );

    const sameYear = "2026-09-09T10:20:00Z";
    expect(formatCommentEdited(sameYear, sent)).toBe(
      `edited ${localDay(sameYear).slice(5)} ${localClock(sameYear)}`,
    );

    const otherYear = "2027-09-09T10:20:00Z";
    expect(formatCommentEdited(otherYear, sent)).toBe(
      `edited ${localDay(otherYear)} ${localClock(otherYear)}`,
    );
  });
});

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  DECORATION_MANIFEST,
  advanceSnapshotTo,
  buildDecorationSnapshot,
  defaultDecorationConfig,
  getRuleOccurrences,
  lunarToGregorian,
  gregorianToLunar,
  normalizeDecorationConfig,
  resolveWallToEpoch,
  localPartsAt,
  validateDecorationConfig,
  type DecorationConfig,
  type DecorationPackConfig,
  type DecorationRule,
  type DecorationTimezone,
  type EveryDaysRule,
  type LunarAnnualRule,
  type OnceRule,
  type SolarAnnualRule,
} from "./index";

const SH: DecorationTimezone = { kind: "iana", name: "Asia/Shanghai" };
const NY: DecorationTimezone = { kind: "iana", name: "America/New_York" };

function at(text: string, zone: DecorationTimezone = SH): number {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(text);
  if (!match) throw new Error(`bad datetime: ${text}`);
  const epoch = resolveWallToEpoch(zone, {
    year: Number(match[1]),
    month: Number(match[2]),
    day: Number(match[3]),
    minute: Number(match[4]) * 60 + Number(match[5]),
  });
  if (epoch === null) throw new Error(`invalid datetime: ${text}`);
  return epoch;
}

function pack(id: string, rules: DecorationRule[], autoEnabled = true): DecorationPackConfig {
  const manifestPack = DECORATION_MANIFEST.packs.find((p) => p.id === id)!;
  const settings = Object.fromEntries(
    manifestPack.fields.map((field) => [field.key, field.default]),
  );
  return { id, autoEnabled, settings, rules };
}

const once = (
  id: string,
  start: string,
  end: string,
): OnceRule => ({
  id,
  enabled: true,
  type: "once",
  start: { ...parseLocal(start) },
  end: { ...parseLocal(end) },
});

function parseLocal(text: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(text);
  if (!match) throw new Error("bad local " + text);
  return {
    year: Number(match[1]),
    month: Number(match[2]),
    day: Number(match[3]),
    minute: Number(match[4]) * 60 + Number(match[5]),
  };
}

describe("decoration manifest and lunar calendar", () => {
  it("keeps the WordPress declarative copy identical to the shared JSON", () => {
    const local = readFileSync(
      new URL("./packs.json", import.meta.url),
      "utf8",
    );
    const wp = readFileSync(
      new URL("../../../../wordpress-theme/includes/decorations-packs.json", import.meta.url),
      "utf8",
    );
    expect(wp).toBe(local);
    expect(DECORATION_MANIFEST.packs.map((p) => p.id)).toEqual(["ice-snow"]);
  });

  it("matches HKO examples including 2025 leap sixth month and 2027 New Year", () => {
    expect(lunarToGregorian(2025, 6, true, 1)).toEqual({ year: 2025, month: 7, day: 25 });
    expect(lunarToGregorian(2025, 6, true, 29)).toEqual({ year: 2025, month: 8, day: 22 });
    expect(lunarToGregorian(2025, 6, false, 1)).toEqual({ year: 2025, month: 6, day: 25 });
    expect(lunarToGregorian(2027, 1, false, 1)).toEqual({ year: 2027, month: 2, day: 6 });
    expect(lunarToGregorian(2026, 12, false, 29)).toEqual({ year: 2027, month: 2, day: 5 });
    expect(lunarToGregorian(2026, 12, false, 30)).toBeNull();
    expect(gregorianToLunar({ year: 2027, month: 2, day: 6 })).toMatchObject({
      year: 2027,
      month: 1,
      isLeap: false,
      day: 1,
    });
    expect(lunarToGregorian(2025, 6, true, 30)).toBeNull();
  });
});

describe("decoration timezone handling", () => {
  it("handles fixed offset and DST gap/overlap with the chosen rules", () => {
    const fixed: DecorationTimezone = { kind: "fixed", offsetMinutes: 480 };
    const epoch = at("2026-12-24T18:00", fixed);
    expect(epoch).toBe(Date.UTC(2026, 11, 24, 10, 0));
    expect(localPartsAt(fixed, epoch).hour).toBe(18);

    // 2025-03-09 02:30 does not exist in New York; move forward to 03:30 EDT.
    const gap = at("2025-03-09T02:30", NY);
    expect(localPartsAt(NY, gap).hour).toBe(3);
    expect(localPartsAt(NY, gap).minute).toBe(30);
    expect(gap).toBe(Date.UTC(2025, 2, 9, 7, 30));

    // 2025-11-02 01:30 occurs twice; choose the earlier (EDT, UTC-4).
    const overlap = at("2025-11-02T01:30", NY);
    expect(overlap).toBe(Date.UTC(2025, 10, 2, 5, 30));
    expect(resolveWallToEpoch(NY, { ...parseLocal("2025-02-30T10:00") })).toBeNull();
  });
});

describe("decoration schedule validation", () => {
  it("fails safe for default config and rejects invalid rules in strict mode", () => {
    const initial = defaultDecorationConfig();
    expect(initial.mode).toBe("off");
    expect(initial.packs[0]).toMatchObject({
      id: "ice-snow",
      settings: { snowfall: true, snowcaps: true, palette: true, intensity: "light" },
    });
    expect(validateDecorationConfig(initial).ok).toBe(true);
    const bad = validateDecorationConfig({
      ...initial,
      mode: "manual",
      manualPackId: "ice-snow",
      packs: [{ id: "ice-snow", autoEnabled: true, rules: [{ type: "every-days", id: "x" }] }],
    });
    expect(bad.ok).toBe(false);
    expect(bad.errors.map((e) => e.path).join(",")).toContain("rules[0].start");
    const overlap = validateDecorationConfig({
      ...initial,
      packs: [
        {
          id: "ice-snow",
          autoEnabled: true,
          settings: {},
          rules: [
            {
              id: "self-overlap",
              enabled: true,
              type: "every-days",
              start: parseLocal("2026-12-23T18:00"),
              intervalDays: 1,
              durationMinutes: 1440,
            },
          ],
        },
      ],
    });
    expect(overlap.ok).toBe(false);
    expect(overlap.errors.some((e) => e.message.includes("短于重复间隔"))).toBe(true);
  });

  it("normalizes malformed stored config without throwing", () => {
    const result = normalizeDecorationConfig({
      mode: "manual",
      manualPackId: "missing",
      packs: [{ id: "ice-snow", autoEnabled: true, rules: [{ type: "once" }] }],
    });
    expect(result.config.mode).toBe("manual");
    expect(result.config.manualPackId).toBeNull();
    expect(buildDecorationSnapshot(result.config, SH, 0).current).toBeNull();
  });
});

describe("decoration scheduling model", () => {
  it("handles annual solar cross-year boundaries at exact minute", () => {
    const rule: SolarAnnualRule = {
      id: "winter",
      enabled: true,
      type: "solar-annual",
      start: { month: 12, day: 20, minute: 18 * 60 },
      end: { month: 1, day: 5, minute: 8 * 60 },
    };
    const config: DecorationConfig = {
      ...defaultDecorationConfig(),
      mode: "schedule",
      packs: [pack("ice-snow", [rule])],
    };
    expect(getRuleOccurrences(rule, SH, at("2026-12-01T00:00"), at("2027-02-01T00:00"))).toEqual([
      { start: at("2026-12-20T18:00"), end: at("2027-01-05T08:00") },
    ]);
    const before = buildDecorationSnapshot(config, SH, at("2026-12-20T17:59"));
    expect(before.current).toBeNull();
    expect(before.upcoming[0]?.at).toBe(at("2026-12-20T18:00"));
    const inside = buildDecorationSnapshot(config, SH, at("2026-12-24T12:00"));
    expect(inside.current?.packId).toBe("ice-snow");
    expect(inside.current?.startedAt).toBe(at("2026-12-20T18:00"));
    expect(inside.current?.endsAt).toBe(at("2027-01-05T08:00"));
    expect(buildDecorationSnapshot(config, SH, at("2027-01-05T08:00")).current).toBeNull();
  });

  it("pairs lunar leap endpoints independently and with same-kind preference", () => {
    const bothRule: LunarAnnualRule = {
      id: "leap-both",
      enabled: true,
      type: "lunar-annual",
      start: { month: 6, day: 1, leap: "both", minute: 0 },
      end: { month: 6, day: 5, leap: "both", minute: 0 },
    };
    const both = getRuleOccurrences(
      bothRule,
      SH,
      at("2025-01-01T00:00"),
      at("2026-12-31T00:00"),
    );
    const bothDates = both.map((o) => [
      localPartsAt(SH, o.start),
      localPartsAt(SH, o.end),
    ]);
    expect(bothDates[0].map((p) => [p.month, p.day])).toEqual([[6, 25], [6, 29]]);
    expect(bothDates[1].map((p) => [p.month, p.day])).toEqual([[7, 25], [7, 29]]);

    const cross: LunarAnnualRule = {
      ...bothRule,
      id: "cross-leap",
      start: { ...bothRule.start, leap: "common" },
      end: { ...bothRule.end, leap: "leap" },
    };
    expect(getRuleOccurrences(cross, SH, at("2025-01-01T00:00"), at("2025-12-31T00:00"))).toEqual([
      { start: at("2025-06-25T00:00"), end: at("2025-07-29T00:00") },
    ]);

    const lastDay: LunarAnnualRule = {
      id: "eve",
      enabled: true,
      type: "lunar-annual",
      start: { month: 12, day: "last", leap: "common", minute: 0 },
      end: { month: 1, day: 1, leap: "common", minute: 0 },
    };
    const eve = getRuleOccurrences(
      lastDay,
      SH,
      at("2027-01-01T00:00"),
      at("2027-12-31T00:00"),
    );
    // 2027 lunar New Year is Feb 6: last day of lunar 2026 is Feb 5.
    expect(eve[0]).toEqual({ start: at("2027-02-05T00:00"), end: at("2027-02-06T00:00") });
  });

  it("repeats every N days from the first start and respects until", () => {
    const rule: EveryDaysRule = {
      id: "weekend",
      enabled: true,
      type: "every-days",
      start: parseLocal("2026-12-23T18:00"),
      durationMinutes: 14 * 60,
      intervalDays: 7,
      until: { year: 2027, month: 1, day: 7 },
    };
    const occurrences = getRuleOccurrences(rule, SH, at("2026-12-01T00:00"), at("2027-02-28T00:00"));
    expect(occurrences).toEqual([
      { start: at("2026-12-23T18:00"), end: at("2026-12-24T08:00") },
      { start: at("2026-12-30T18:00"), end: at("2026-12-31T08:00") },
      { start: at("2027-01-06T18:00"), end: at("2027-01-07T08:00") },
    ]);
  });

  it("selects manual first and ordered schedule pack without stacking", () => {
    const a = once("a", "2026-12-24T00:00", "2026-12-26T00:00");
    const b = once("b", "2026-12-24T00:00", "2026-12-26T00:00");
    const base: DecorationConfig = {
      ...defaultDecorationConfig(),
      mode: "schedule",
      packs: [pack("ice-snow", [a]), pack("ice-snow", [b])],
    };
    // Only one manifest pack exists today: verify order/rule choice with two rules in one pack.
    const both = buildDecorationSnapshot(base, SH, at("2026-12-25T00:00"));
    expect(both.current?.packId).toBe("ice-snow");
    expect(both.current?.ruleId).toBe("a");
    const manual = buildDecorationSnapshot(
      { ...base, mode: "manual", manualPackId: "ice-snow", manualSince: 42 },
      SH,
      at("2026-12-25T00:00"),
    );
    expect(manual.current?.reason).toBe("manual");
    expect(manual.current?.segmentKey).toBe("ice-snow:manual:42");
  });

  it("supports additional code-defined packs through the manifest and resolves priority handoffs", () => {
    const testManifest = {
      schemaVersion: 1,
      packs: [
        DECORATION_MANIFEST.packs[0],
        {
          id: "test-lantern",
          name: "测试灯笼（不上线）",
          version: 1,
          renderer: "test-lantern",
          fields: [
            { key: "lanterns", label: "灯笼", type: "toggle" as const, default: true },
          ],
        },
      ],
    };
    const iceRule = once("ice", "2026-12-24T00:00", "2026-12-25T00:00");
    const lanternRule = once("lantern", "2026-12-24T00:00", "2026-12-26T00:00");
    const rawConfig = {
      schemaVersion: 1,
      mode: "schedule",
      manualPackId: null,
      manualSince: null,
      packs: [
        { id: "ice-snow", autoEnabled: true, settings: { snowfall: true, snowcaps: true, palette: true, intensity: "light" }, rules: [iceRule] },
        { id: "test-lantern", autoEnabled: true, settings: { lanterns: true }, rules: [lanternRule] },
      ],
    };
    const validated = validateDecorationConfig(rawConfig, testManifest);
    expect(validated.ok).toBe(true);
    expect(validated.config?.packs.map((p) => p.id)).toEqual(["ice-snow", "test-lantern"]);
    const duringIce = buildDecorationSnapshot(
      validated.config!,
      SH,
      at("2026-12-24T12:00"),
      { manifest: testManifest },
    );
    expect(duringIce.current?.packId).toBe("ice-snow");
    const handoff = buildDecorationSnapshot(
      validated.config!,
      SH,
      at("2026-12-25T12:00"),
      { manifest: testManifest },
    );
    expect(handoff.current?.packId).toBe("test-lantern");
    expect(handoff.current?.startedAt).toBe(at("2026-12-25T00:00"));
    expect(handoff.upcoming[0]).toMatchObject({ at: at("2026-12-26T00:00"), current: null });
    const manual = buildDecorationSnapshot(
      { ...validated.config!, mode: "manual", manualPackId: "test-lantern", manualSince: 55 },
      SH,
      at("2026-12-24T12:00"),
      { manifest: testManifest },
    );
    expect(manual.current?.packId).toBe("test-lantern");
    expect(manual.current?.settings).toEqual({ lanterns: true });
  });

  it("keeps one display segment across adjacent rules and resets after a real gap", () => {
    const first = once("first", "2026-12-24T00:00", "2026-12-25T00:00");
    const adjacent = once("adjacent", "2026-12-25T00:00", "2026-12-26T00:00");
    const afterGap = once("after", "2026-12-27T00:00", "2026-12-28T00:00");
    const config: DecorationConfig = {
      ...defaultDecorationConfig(),
      mode: "schedule",
      packs: [pack("ice-snow", [first, adjacent, afterGap])],
    };
    const during = buildDecorationSnapshot(config, SH, at("2026-12-25T12:00"));
    const later = buildDecorationSnapshot(config, SH, at("2026-12-25T18:00"));
    expect(during.current?.segmentKey).toBe(later.current?.segmentKey);
    expect(during.current?.segmentKey).toBe(`ice-snow:s${at("2026-12-24T00:00")}`);
    expect(during.upcoming.map((u) => u.at)).toEqual([
      at("2026-12-26T00:00"),
      at("2026-12-27T00:00"),
      at("2026-12-28T00:00"),
    ]);
    const off = buildDecorationSnapshot(config, SH, at("2026-12-26T12:00"));
    expect(off.current).toBeNull();
    const restarted = buildDecorationSnapshot(config, SH, at("2026-12-27T12:00"));
    expect(restarted.current?.segmentKey).not.toBe(during.current?.segmentKey);
    expect(restarted.current?.segmentKey).toBe(`ice-snow:s${at("2026-12-27T00:00")}`);

    const beforeEnd = buildDecorationSnapshot(config, SH, at("2026-12-25T23:59"));
    const advanced = advanceSnapshotTo(beforeEnd, at("2026-12-26T00:00"));
    expect(advanced.current).toBeNull();
    expect(advanced.upcoming[0]?.at).toBe(at("2026-12-27T00:00"));
    const next = advanceSnapshotTo(advanced, at("2026-12-27T00:00"));
    expect(next.current?.packId).toBe("ice-snow");
  });
});

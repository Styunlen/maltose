import { describe, expect, it } from "vitest";
import {
  DEFAULT_READING_SETTINGS,
  normalizeReadingSettings,
} from "./reading-settings-store";

describe("reading settings normalization", () => {
  it("defaults to the standard reading settings", () => {
    expect(normalizeReadingSettings({})).toEqual(DEFAULT_READING_SETTINGS);
  });

  it("normalizes valid values and ignores legacy scrollFps fields", () => {
    const normalized = normalizeReadingSettings({
      font: "serif",
      shadow: "deep",
      filter: "darken",
      radius: 30,
      primary: "#38BDF8",
      scrollFps: 60,
    });
    expect(normalized).toEqual({
      font: "serif",
      shadow: "deep",
      filter: "darken",
      radius: 30,
      primary: "#38bdf8",
    });
    expect("scrollFps" in normalized).toBe(false);
  });
});

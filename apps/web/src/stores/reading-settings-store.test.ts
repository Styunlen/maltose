import { describe, expect, it } from "vitest";
import {
  DEFAULT_READING_SETTINGS,
  normalizeReadingSettings,
} from "./reading-settings-store";

describe("reading settings scrollFps", () => {
  it("defaults to following the display refresh rate", () => {
    expect(DEFAULT_READING_SETTINGS.scrollFps).toBe("auto");
    expect(normalizeReadingSettings({}).scrollFps).toBe("auto");
  });

  it("accepts auto and numeric 30/60, rejects other values", () => {
    expect(normalizeReadingSettings({ scrollFps: "auto" }).scrollFps).toBe(
      "auto",
    );
    expect(normalizeReadingSettings({ scrollFps: 30 }).scrollFps).toBe(30);
    expect(normalizeReadingSettings({ scrollFps: 60 }).scrollFps).toBe(60);
    expect(normalizeReadingSettings({ scrollFps: 120 }).scrollFps).toBe(
      "auto",
    );
    expect(normalizeReadingSettings({ scrollFps: "fast" }).scrollFps).toBe(
      "auto",
    );
  });
});

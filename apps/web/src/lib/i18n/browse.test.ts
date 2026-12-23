import { describe, expect, it } from "vitest";
import {
  canonicalSearchPath,
  normalizeSearchQuery,
  parseSearchTypes,
} from "@maltose/core/search";
import { pageHref } from "../language-routing";
import { messages, t } from "./browse";

describe("browse translations", () => {
  it("provides a non-empty Chinese and English string for every browse key", () => {
    for (const [key, variants] of Object.entries(messages)) {
      expect(variants[0], `${key} Chinese`).toBeTruthy();
      expect(variants[1], `${key} English`).toBeTruthy();
    }
  });

  it("keeps interpolation placeholders aligned and substitutes variables", () => {
    for (const [key, [zh, en]] of Object.entries(messages)) {
      const placeholders = (value: string) =>
        [...value.matchAll(/\{(\w+)\}/g)].map((match) => match[1]).sort();
      expect(placeholders(en), `${key} placeholders`).toEqual(placeholders(zh));
    }

    expect(t("browse.search.queryMissing", { query: "maltose" }, "en")).toBe(
      "No results found for “maltose”",
    );
    expect(t("browse.archive.summary", { count: 4 }, "en")).toBe(
      "4 posts · browse by year and month",
    );
    expect(t("browse.search.type.moment")).toBe("说说");
    expect(t("browse.search.type.moment", undefined, "en")).toBe("Moments");
  });

  it("keeps English search canonical URLs explicit and stable", () => {
    const origin = "https://site.test";
    const canonicalFor = (input: string) => {
      const url = new URL(input, origin);
      const query = normalizeSearchQuery(url.searchParams.get("q"));
      const types = parseSearchTypes(url.searchParams.getAll("type"));
      const page = Number.parseInt(url.searchParams.get("page") || "1", 10);
      return pageHref(
        canonicalSearchPath(query, types, Number.isFinite(page) ? page : 1),
        "en",
        origin,
      );
    };

    const canonical = canonicalFor(
      "/search?type=post&lang=en&q=sample&page=1",
    );
    expect(canonical).toBe("/search?q=sample&type=post&lang=en");
    expect(canonicalFor(canonical)).toBe(canonical);
  });
});

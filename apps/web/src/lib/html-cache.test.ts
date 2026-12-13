import { describe, expect, it } from "vitest";
import { cacheControlFor } from "./html-cache";

describe("html cache policy", () => {
  it("builds the short TTL + SWR header", () => {
    expect(
      cacheControlFor({
        mode: "swr",
        maxAge: 30,
        staleWhileRevalidate: 120,
      }),
    ).toBe("public, s-maxage=30, stale-while-revalidate=120");
  });

  it("omits stale-while-revalidate when it is zero", () => {
    expect(
      cacheControlFor({ mode: "swr", maxAge: 60, staleWhileRevalidate: 0 }),
    ).toBe("public, s-maxage=60");
  });

  it("clamps values to the supported ranges", () => {
    expect(
      cacheControlFor({ mode: "swr", maxAge: 0, staleWhileRevalidate: 999999 }),
    ).toBe("public, s-maxage=1, stale-while-revalidate=86400");
  });

  it("uses no-cache for the always-revalidate mode", () => {
    expect(
      cacheControlFor({
        mode: "no-cache",
        maxAge: 30,
        staleWhileRevalidate: 120,
      }),
    ).toBe("no-cache, must-revalidate");
  });
});

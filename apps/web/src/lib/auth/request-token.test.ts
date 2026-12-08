import { describe, expect, it } from "vitest";
import { extractBearerToken, getRequestWpToken } from "./request-token";

describe("request-token", () => {
  it("extracts Bearer tokens case-insensitively", () => {
    expect(extractBearerToken("Bearer abc.def")).toBe("abc.def");
    expect(extractBearerToken("bearer   xyz ")).toBe("xyz");
    expect(extractBearerToken("Basic abc")).toBeNull();
    expect(extractBearerToken(null)).toBeNull();
  });

  it("prefers Bearer over the wp_token cookie", () => {
    const request = new Request("http://localhost/api/comments/create", {
      headers: { Authorization: "Bearer header-token" },
    });
    const cookies = {
      get: (name: string) => (name === "wp_token" ? { value: "cookie-token" } : undefined),
    } as any;
    expect(getRequestWpToken(request, cookies)).toBe("header-token");
  });

  it("falls back to the wp_token cookie", () => {
    const request = new Request("http://localhost/api/comments/create");
    const cookies = {
      get: (name: string) => (name === "wp_token" ? { value: "cookie-token" } : undefined),
    } as any;
    expect(getRequestWpToken(request, cookies)).toBe("cookie-token");
  });
});

import { describe, expect, it } from "vitest";
import type { APIContext } from "astro";
import { getSafeClientAddress, resolveClientIp } from "./client-address";

function makeContext(options: {
  clientAddress?: string | (() => string);
  headers?: Record<string, string>;
}): APIContext {
  const request = new Request("http://localhost/api", {
    headers: options.headers,
  });
  const context = { request } as unknown as APIContext;

  if (typeof options.clientAddress === "function") {
    Object.defineProperty(context, "clientAddress", {
      get: options.clientAddress,
    });
  } else if (options.clientAddress !== undefined) {
    Object.defineProperty(context, "clientAddress", {
      value: options.clientAddress,
    });
  }

  return context;
}

describe("client address helpers", () => {
  it("returns a trusted adapter address", () => {
    const context = makeContext({ clientAddress: "203.0.113.5" });
    expect(getSafeClientAddress(context)).toBe("203.0.113.5");
    expect(resolveClientIp(context)).toBe("203.0.113.5");
  });

  it("prefers the trusted adapter value over a spoofable header", () => {
    const context = makeContext({
      clientAddress: "203.0.113.5",
      headers: { "x-forwarded-for": "198.51.100.7" },
    });
    expect(resolveClientIp(context)).toBe("203.0.113.5");
  });

  it("does not throw when the adapter rejects clientAddress", () => {
    const context = makeContext({
      clientAddress: () => {
        throw new Error("ClientAddressNotAvailable");
      },
    });
    expect(getSafeClientAddress(context)).toBe("");
    expect(resolveClientIp(context)).toBe("");
  });

  it("falls back to the first X-Forwarded-For hop", () => {
    const context = makeContext({
      clientAddress: () => {
        throw new Error("ClientAddressNotAvailable");
      },
      headers: { "x-forwarded-for": "198.51.100.7, 10.0.0.1" },
    });
    expect(resolveClientIp(context)).toBe("198.51.100.7");
  });

  it("falls back to X-Real-IP", () => {
    const context = makeContext({
      clientAddress: "::1",
      headers: { "x-real-ip": "198.51.100.8" },
    });
    expect(resolveClientIp(context)).toBe("198.51.100.8");
  });

  it("does not return a loopback address when no proxy header exists", () => {
    const context = makeContext({ clientAddress: "127.0.0.1" });
    expect(resolveClientIp(context)).toBe("");
  });
});

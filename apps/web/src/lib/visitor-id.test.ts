import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  generateVisitorToken,
  visitorActorFromToken,
} from "./visitor-id";

describe("visitor identity", () => {
  it("generates distinct high-entropy tokens", () => {
    const a = generateVisitorToken();
    const b = generateVisitorToken();
    expect(a).not.toBe(b);
    expect(a.length).toBeGreaterThanOrEqual(40);
  });

  it("derives a stable v:<sha256> actor without exposing the cookie", () => {
    const token = "example-cookie-token";
    const actor = visitorActorFromToken(token);
    expect(actor).toBe(
      `v:${createHash("sha256").update(token).digest("hex")}`,
    );
    expect(actor).toMatch(/^v:[a-f0-9]{64}$/);
    expect(actor).not.toContain(token);
    expect(visitorActorFromToken(token)).toBe(actor);
  });
});

import { createHash } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { POST } from "./events";

function signedContext(payload: unknown, secret = "test-secret", sign = true) {
  const ts = String(Math.floor(Date.now() / 1000));
  const sig = createHash("sha256").update(secret + ts).digest("hex");
  const request = new Request("http://localhost/api/internal/events", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(sign
        ? { "X-Maltose-Timestamp": ts, "X-Maltose-Signature": sig }
        : {}),
    },
    body: JSON.stringify(payload),
  });
  return {
    request,
    url: new URL(request.url),
    clientAddress: "127.0.0.1",
  } as never;
}

describe("internal decoration events", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("accepts signed production version events and rejects invalid/unsigned bodies", async () => {
    vi.stubEnv("WP_GRAPHQL_SECRET_KEY", "test-secret");
    const valid = await POST(
      signedContext({
        type: "decoration",
        env: "production",
        revision: 4,
        fingerprint: "abcdef0123456789abcdef01",
        at: 123,
      }),
    );
    expect(valid.status).toBe(202);
    expect(await valid.json()).toEqual({ ok: true, delivered: 1 });

    const badEnv = await POST(
      signedContext({
        type: "decoration",
        env: "dev",
        revision: 4,
        fingerprint: "abcdef0123456789abcdef01",
      }),
    );
    expect(badEnv.status).toBe(400);

    const badFingerprint = await POST(
      signedContext({
        type: "decoration",
        env: "production",
        revision: 4,
        fingerprint: "bad",
      }),
    );
    expect(badFingerprint.status).toBe(400);

    const unsigned = await POST(
      signedContext({ type: "decoration", env: "production", revision: 4, fingerprint: "abcdef0123456789abcdef01" }, "test-secret", false),
    );
    expect(unsigned.status).toBe(403);
  });
});

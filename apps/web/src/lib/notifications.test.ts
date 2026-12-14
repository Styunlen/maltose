import { createHash, createHmac } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  signInternalHeaders,
  unsubscribeViaWordPress,
  verifyUnsubscribeToken,
} from "./notifications";

function b64url(value: string): string {
  return Buffer.from(value, "utf8")
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

function signToken(payload: Record<string, unknown>, secret: string): string {
  const body = b64url(JSON.stringify(payload));
  return `${body}.${createHmac("sha256", secret).update(body).digest("hex")}`;
}

afterEach(() => {
  vi.unstubAllGlobals();
  delete process.env.WP_GRAPHQL_SECRET_KEY;
  delete process.env.WORDPRESS_API_URL;
});

describe("verifyUnsubscribeToken", () => {
  const future = Math.floor(Date.now() / 1000) + 3600;
  const payload = {
    v: 1,
    sub: "u:42",
    post: 1863,
    type: "reply",
    title: "一篇文章",
    exp: future,
  };

  it("accepts a token signed with the theme secret", () => {
    process.env.WP_GRAPHQL_SECRET_KEY = "test-secret";
    const parsed = verifyUnsubscribeToken(signToken(payload, "test-secret"));
    expect(parsed?.sub).toBe("u:42");
    expect(parsed?.post).toBe(1863);
    expect(parsed?.type).toBe("reply");
    expect(parsed?.title).toBe("一篇文章");
  });

  it("rejects a tampered payload", () => {
    process.env.WP_GRAPHQL_SECRET_KEY = "test-secret";
    const token = signToken(payload, "test-secret");
    const forged = signToken({ ...payload, sub: "u:1" }, "test-secret");
    expect(
      verifyUnsubscribeToken(forged.split(".")[0] + "." + token.split(".")[1]),
    ).toBeNull();
  });

  it("rejects expired tokens, unknown versions and bad types", () => {
    process.env.WP_GRAPHQL_SECRET_KEY = "test-secret";
    expect(
      verifyUnsubscribeToken(
        signToken(
          { ...payload, exp: Math.floor(Date.now() / 1000) - 1 },
          "test-secret",
        ),
      ),
    ).toBeNull();
    expect(
      verifyUnsubscribeToken(signToken({ ...payload, v: 2 }, "test-secret")),
    ).toBeNull();
    expect(
      verifyUnsubscribeToken(
        signToken({ ...payload, type: "like" }, "test-secret"),
      ),
    ).toBeNull();
  });

  it("returns null when the secret is missing", () => {
    expect(
      verifyUnsubscribeToken(signToken(payload, "test-secret")),
    ).toBeNull();
  });
});

describe("signInternalHeaders", () => {
  it("signs timestamp with sha256(secret + timestamp)", () => {
    process.env.WP_GRAPHQL_SECRET_KEY = "test-secret";
    const headers = signInternalHeaders();
    expect(headers).not.toBeNull();
    const timestamp = headers!["X-Maltose-Timestamp"];
    expect(headers!["X-Maltose-Signature"]).toBe(
      createHash("sha256")
        .update("test-secret" + timestamp)
        .digest("hex"),
    );
  });

  it("returns null without a secret", () => {
    expect(signInternalHeaders()).toBeNull();
  });
});

describe("unsubscribeViaWordPress", () => {
  it("posts the signed token to the WP REST route", async () => {
    process.env.WP_GRAPHQL_SECRET_KEY = "test-secret";
    process.env.WORDPRESS_API_URL = "https://wp.test/graphql";
    const fetchMock = vi.fn(
      async () =>
        new Response(
          JSON.stringify({ ok: true, type: "reply", postId: 7, title: "文章" }),
          {
            status: 200,
          },
        ),
    );
    vi.stubGlobal("fetch", fetchMock);

    const result = await unsubscribeViaWordPress("token-value");
    expect(result).toMatchObject({
      ok: true,
      type: "reply",
      postId: 7,
      title: "文章",
    });

    const [url, init] = fetchMock.mock.calls[0] as unknown as [
      string,
      RequestInit,
    ];
    expect(url).toBe(
      "https://wp.test/wp-json/maltose/v1/notifications/unsubscribe",
    );
    expect(JSON.parse(String(init.body))).toEqual({ token: "token-value" });
    const headers = init.headers as Record<string, string>;
    expect(headers["X-Maltose-Timestamp"]).toBeTruthy();
    expect(headers["X-Maltose-Signature"]).toBeTruthy();
  });

  it("surfaces the WP error message", async () => {
    process.env.WP_GRAPHQL_SECRET_KEY = "test-secret";
    process.env.WORDPRESS_API_URL = "https://wp.test/graphql";
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(JSON.stringify({ error: "链接无效或已过期" }), {
            status: 400,
          }),
      ),
    );
    await expect(unsubscribeViaWordPress("bad")).resolves.toEqual({
      ok: false,
      error: "链接无效或已过期",
    });
  });
});

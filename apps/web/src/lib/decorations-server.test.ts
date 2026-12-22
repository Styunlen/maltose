import { afterEach, describe, expect, it, vi } from "vitest";
import { getDecorationEnvironment } from "./decorations-env";
import {
  getDecorationPreviewSnapshot,
  getDecorationSource,
  resetDecorationServerForTests,
} from "./decorations-server";

const defaults = {
  schemaVersion: 1,
  mode: "manual",
  manualPackId: "ice-snow",
  manualSince: 20,
  packs: [
    {
      id: "ice-snow",
      autoEnabled: false,
      settings: { snowfall: true, snowcaps: true, palette: true, intensity: "light" },
      rules: [],
    },
  ],
};

function publishedResponse(fingerprint: string) {
  return new Response(
    JSON.stringify({
      environment: "dev",
      config: { ...defaults, revision: 1, updatedAt: 10 },
      revision: 1,
      updatedAt: 10,
      timezone: { kind: "iana", name: "Asia/Shanghai" },
      serverNow: 1000,
      fingerprint,
    }),
    { status: 200, headers: { "Content-Type": "application/json" } },
  );
}

describe("decoration server source cache", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    resetDecorationServerForTests();
  });

  it("derives dev/production from trusted config and hostname fallback", () => {
    vi.stubEnv("DECORATION_ENV", "");
    vi.stubEnv("PUBLIC_DECORATION_ENV", "");
    vi.stubEnv("SITE_ENV", "");
    expect(getDecorationEnvironment("dev.styunlen.cn")).toBe("dev");
    expect(getDecorationEnvironment("styunlen.cn")).toBe("production");
    vi.stubEnv("SITE_ENV", "staging");
    expect(getDecorationEnvironment("styunlen.cn")).toBe("dev");
  });

  it("coalesces concurrent fetches and bypasses cache for a newer SSE fingerprint", async () => {
    vi.stubEnv("WP_GRAPHQL_SECRET_KEY", "test-secret");
    vi.stubEnv("WORDPRESS_API_URL", "https://wp.test/graphql");
    let responseFingerprint = "fp-old";
    const fetchMock = vi.fn(async () =>
      publishedResponse(responseFingerprint),
    );
    vi.stubGlobal("fetch", fetchMock);
    const [a, b] = await Promise.all([
      getDecorationSource("dev"),
      getDecorationSource("dev"),
    ]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(a?.fingerprint).toBe("fp-old");
    expect(b?.fingerprint).toBe("fp-old");
    expect(fetchMock.mock.calls[0]?.[0]).toContain(
      "/wp-json/maltose/v1/decorations/published/dev",
    );

    responseFingerprint = "fp-new";
    const updated = await getDecorationSource("dev", {
      expectedFingerprint: "fp-new",
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(updated?.fingerprint).toBe("fp-new");
  });

  it("keeps the last valid config on transient WordPress failure", async () => {
    vi.stubEnv("WP_GRAPHQL_SECRET_KEY", "test-secret");
    vi.stubEnv("WORDPRESS_API_URL", "https://wp.test/graphql");
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(publishedResponse("fp-1"))
      .mockResolvedValueOnce(new Response("err", { status: 503 }));
    vi.stubGlobal("fetch", fetchMock);
    const first = await getDecorationSource("production");
    const second = await getDecorationSource("production", { force: true });
    expect(first?.fingerprint).toBe("fp-1");
    expect(second?.fingerprint).toBe("fp-1");
  });

  it("maps expired previews and wrong packs to explicit preview states", async () => {
    vi.stubEnv("WP_GRAPHQL_SECRET_KEY", "test-secret");
    vi.stubEnv("WORDPRESS_API_URL", "https://wp.test/graphql");
    const fetchMock = vi.fn(async (input: string | URL) => {
      const url = String(input);
      if (url.includes("/decorations/preview")) {
        return new Response(
          JSON.stringify({
            environment: "dev",
            config: defaults,
            timezone: { kind: "iana", name: "Asia/Shanghai" },
            serverNow: 1000,
            expiresAt: 2000,
          }),
          { status: 200 },
        );
      }
      return new Response("not found", { status: 404 });
    });
    vi.stubGlobal("fetch", fetchMock);
    const preview = await getDecorationPreviewSnapshot(
      "preview_token_123456789012",
      "dev",
      { sim: "2026-12-24T18:00", pack: "ice-snow" },
    );
    expect(preview.status).toBe("ok");
    expect(preview.simulated).toBe(true);
    expect(preview.forcedPackId).toBe("ice-snow");
    expect(preview.snapshot?.current?.packId).toBe("ice-snow");
    expect(preview.snapshot?.serverNow).toBe(Date.parse("2026-12-24T10:00:00Z"));

    const invalidPack = await getDecorationPreviewSnapshot(
      "preview_token_123456789012",
      "dev",
      { pack: "missing" },
    );
    expect(invalidPack.status).toBe("invalid-query");

    fetchMock.mockResolvedValue(new Response("expired", { status: 404 }));
    const expired = await getDecorationPreviewSnapshot(
      "preview_token_123456789012",
      "dev",
    );
    expect(expired.status).toBe("expired");
  });
});

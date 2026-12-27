import { createHash } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { getCustomizationPreview } from "./customization";

const payload = {
  customHeadHtml: '<script src="https://cdn.test/lib.js"></script>',
  footerCopyright: "© 2016–2026 九仞 版权所有",
  footerHtml: '<div class="maltose-footer-row"><a href="/about">关于</a></div>',
  leftSidebarModules: [
    { id: "author", type: "author", enabled: true, title: "", html: "" },
    {
      id: "custom-links",
      type: "custom",
      enabled: false,
      title: "友情链接",
      html: '<a href="https://example.com">示例</a>',
    },
    null,
    "bad-entry",
  ],
};

afterEach(() => {
  vi.unstubAllGlobals();
  delete process.env.WP_GRAPHQL_SECRET_KEY;
  delete process.env.WORDPRESS_API_URL;
});

describe("getCustomizationPreview", () => {
  it("signs the draft request and normalizes the preview payload", async () => {
    process.env.WP_GRAPHQL_SECRET_KEY = "test-secret";
    process.env.WORDPRESS_API_URL = "https://wp.test/graphql";
    const fetchMock = vi.fn(
      async () => new Response(JSON.stringify(payload), { status: 200 }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const preview = await getCustomizationPreview("preview_token_1234567890");

    expect(preview).toEqual({
      customHeadHtml: payload.customHeadHtml,
      footerCopyright: payload.footerCopyright,
      footerHtml: payload.footerHtml,
      leftSidebarModules: payload.leftSidebarModules.slice(0, 2),
    });

    const [url, init] = fetchMock.mock.calls[0] as unknown as [
      string,
      RequestInit,
    ];
    expect(url).toContain(
      "https://wp.test/wp-json/maltose/v1/customization-preview?token=preview_token_1234567890",
    );
    expect(url).toContain("&_=");
    const headers = init.headers as Record<string, string>;
    const timestamp = headers["X-Maltose-Timestamp"];
    const expected = createHash("sha256")
      .update("test-secret" + timestamp)
      .digest("hex");
    expect(headers["X-Maltose-Signature"]).toBe(expected);
    expect(timestamp.length).toBeGreaterThan(0);
  });

  it("rejects an invalid token before issuing a request", async () => {
    process.env.WP_GRAPHQL_SECRET_KEY = "test-secret";
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    expect(await getCustomizationPreview("too-short")).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("returns null when the signing secret is missing", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    expect(
      await getCustomizationPreview("preview_token_1234567890"),
    ).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("returns null when the draft endpoint rejects the request", async () => {
    process.env.WP_GRAPHQL_SECRET_KEY = "test-secret";
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("[]", { status: 404 })),
    );

    expect(
      await getCustomizationPreview("preview_token_1234567890"),
    ).toBeNull();
  });

  it("normalizes an unsaved preview menu snapshot", async () => {
    process.env.WP_GRAPHQL_SECRET_KEY = "test-secret";
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(
            JSON.stringify({
              ...payload,
              navMenu: {
                id: 12,
                name: "Primary",
                menuItems: {
                  nodes: [
                    { label: "Home", uri: "/", url: "https://wp.test/", order: 1 },
                    {
                      label: "Docs",
                      uri: "https://docs.example/",
                      url: "https://docs.example/",
                      order: 2,
                    },
                    { label: "Broken", uri: 7, order: "3" },
                    null,
                  ],
                },
              },
            }),
            { status: 200 },
          ),
      ),
    );

    const preview = await getCustomizationPreview("preview_token_1234567890");

    expect(preview?.navMenu).toEqual({
      id: 12,
      name: "Primary",
      menuItems: {
        nodes: [
          { label: "Home", uri: "/", url: "https://wp.test/", order: 1 },
          {
            label: "Docs",
            uri: "https://docs.example/",
            url: "https://docs.example/",
            order: 2,
          },
          { label: "Broken", uri: "/", url: "", order: 3 },
        ],
      },
    });
  });

  it("treats an explicit null navMenu as hidden and leaves old drafts untouched", async () => {
    process.env.WP_GRAPHQL_SECRET_KEY = "test-secret";
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(JSON.stringify({ ...payload, navMenu: null }), {
            status: 200,
          }),
      ),
    );
    const hidden = await getCustomizationPreview("preview_token_1234567890");
    expect(hidden).toHaveProperty("navMenu", null);

    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify(payload), { status: 200 })),
    );
    const legacy = await getCustomizationPreview("preview_token_1234567890");
    expect(legacy).not.toHaveProperty("navMenu");
  });
});

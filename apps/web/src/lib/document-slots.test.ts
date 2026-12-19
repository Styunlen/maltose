import { createHash } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { getDocumentSlots } from "./document-slots";

const jsonHeaders = { "Content-Type": "application/json" };

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: jsonHeaders });
}

const payload = {
  cacheVersion: "cache-v1",
  modified: "2026-12-10 00:00:00",
  document: {
    head: [
      {
        key: "link:stylesheet:https://wp.test/plugin.css",
        kind: "link",
        source: "plugin",
        html: '<link rel="stylesheet" href="https://wp.test/plugin.css">',
      },
    ],
    bodyClasses: ["single", "postid-1863"],
    bodyOpenHtml: "<script>open()</script>",
    footerHtml: "<script src=\"https://wp.test/footer.js\"></script>",
  },
  shortcodesHtml: { "abc#0": "<div class=\"ngg-galleryoverview\"></div>" },
  contentFilters: { perBlockSafe: ["do_shortcode"], documentLevel: [] },
};

afterEach(() => {
  vi.unstubAllGlobals();
  delete process.env.WP_GRAPHQL_SECRET_KEY;
});

describe("getDocumentSlots", () => {
  it("signs the postId request and parses the document slots", async () => {
    process.env.WP_GRAPHQL_SECRET_KEY = "test-secret";
    const fetchMock = vi.fn(async () => jsonResponse(payload));
    vi.stubGlobal("fetch", fetchMock);

    const slots = await getDocumentSlots({
      postId: 1863,
      modified: "2026-12-10 00:00:00",
    });

    expect(slots).not.toBeNull();
    expect(slots?.cacheVersion).toBe("cache-v1");
    expect(slots?.document.bodyClasses).toEqual(["single", "postid-1863"]);
    expect(slots?.document.head[0].key).toBe(
      "link:stylesheet:https://wp.test/plugin.css",
    );
    expect(slots?.document.footerHtml).toContain("footer.js");
    expect(slots?.shortcodesHtml["abc#0"]).toContain("ngg-galleryoverview");

    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toContain("/?maltose_document=1863");
    expect(url).not.toContain("wp-json");
    expect(url).toContain("&_=");
    expect(init.redirect).toBe("manual");
    const headers = init.headers as Record<string, string>;
    const timestamp = headers["X-Maltose-Timestamp"];
    const expected = createHash("sha256")
      .update("test-secret" + timestamp)
      .digest("hex");
    expect(headers["X-Maltose-Signature"]).toBe(expected);
  });

  it("requests a URI through the document URI flag", async () => {
    process.env.WP_GRAPHQL_SECRET_KEY = "test-secret";
    const fetchMock = vi.fn(async () => jsonResponse(payload));
    vi.stubGlobal("fetch", fetchMock);

    const slots = await getDocumentSlots({ uri: "/archives/notes" });

    expect(slots).not.toBeNull();
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toContain("/archives/notes?maltose_document_uri=1");
    expect(init.redirect).toBe("manual");
    const headers = init.headers as Record<string, string>;
    expect(headers["X-Maltose-Signature"]).toBeTruthy();
  });

  it("fails closed on redirects instead of following them", async () => {
    process.env.WP_GRAPHQL_SECRET_KEY = "test-secret";
    const fetchMock = vi.fn(async () =>
      new Response(null, {
        status: 301,
        headers: { location: "https://styunlen.cn/archives/redirected" },
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    expect(
      await getDocumentSlots({ uri: "/archives/redirected" }),
    ).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(init.redirect).toBe("manual");
  });

  it("rejects non-JSON 200 responses", async () => {
    process.env.WP_GRAPHQL_SECRET_KEY = "test-secret";
    const fetchMock = vi.fn(
      async () =>
        new Response("<!doctype html><html></html>", {
          status: 200,
          headers: { "Content-Type": "text/html; charset=utf-8" },
        }),
    );
    vi.stubGlobal("fetch", fetchMock);

    expect(
      await getDocumentSlots({ uri: "/archives/html-body" }),
    ).toBeNull();
  });

  it("returns null when no postId or uri is given", async () => {
    process.env.WP_GRAPHQL_SECRET_KEY = "test-secret";
    expect(await getDocumentSlots({})).toBeNull();
  });

  it("returns null when the secret is missing", async () => {
    delete process.env.WP_GRAPHQL_SECRET_KEY;
    const slots = await getDocumentSlots({ postId: 1864, modified: "x" });
    expect(slots).toBeNull();
  });
});

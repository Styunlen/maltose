import { createHash } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { getDocumentSlots } from "./document-slots";

const payload = {
  cacheVersion: "cache-v1",
  modified: "2026-12-10 00:00:00",
  document: {
    headHtml: "<title>WP</title>",
    bodyClasses: ["single", "postid-1863"],
    bodyOpenHtml: "<script>open()</script>",
    footerHtml: "<script src=\"https://wp.test/footer.js\"></script>",
  },
  shortcodesHtml: { "abc#0": "<div class=\"ngg-galleryoverview\"></div>" },
  inlineScripts: [
    {
      handle: "kadence-blocks-progress-bar",
      position: "data",
      code: "var progress = {};",
    },
  ],
  contentFilters: { perBlockSafe: ["do_shortcode"], documentLevel: [] },
};

afterEach(() => {
  vi.unstubAllGlobals();
  delete process.env.WP_GRAPHQL_SECRET_KEY;
});

describe("getDocumentSlots", () => {
  it("signs the request and parses the document slots", async () => {
    process.env.WP_GRAPHQL_SECRET_KEY = "test-secret";
    const fetchMock = vi.fn(async () => new Response(JSON.stringify(payload), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    const slots = await getDocumentSlots(1863, "2026-12-10 00:00:00");

    expect(slots).not.toBeNull();
    expect(slots?.cacheVersion).toBe("cache-v1");
    expect(slots?.document.bodyClasses).toEqual(["single", "postid-1863"]);
    expect(slots?.shortcodesHtml["abc#0"]).toContain("ngg-galleryoverview");
    expect(slots?.inlineScripts?.[0].handle).toBe("kadence-blocks-progress-bar");

    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toContain("/wp-json/maltose/v1/document-slots?postId=1863");
    expect(url).toContain("&_=");
    const headers = init.headers as Record<string, string>;
    const timestamp = headers["X-Maltose-Timestamp"];
    const expected = createHash("sha256")
      .update("test-secret" + timestamp)
      .digest("hex");
    expect(headers["X-Maltose-Signature"]).toBe(expected);
  });

  it("returns null when the secret is missing", async () => {
    delete process.env.WP_GRAPHQL_SECRET_KEY;
    const slots = await getDocumentSlots(1864, "x");
    expect(slots).toBeNull();
  });
});

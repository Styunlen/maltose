import { describe, expect, it } from "vitest";
import {
  SEARCH_TYPES,
  SEARCH_TYPE_LABELS,
  canonicalSearchPath,
  highlightSearchText,
  makeSnippet,
  normalizeSiteSearchData,
  paginateSearchResults,
  parseSearchTypes,
  normalizeSearchQuery,
  type SearchResultItem,
} from "./search";

describe("search helpers", () => {
  it("normalizes whitespace, compatibility width, and length", () => {
    expect(normalizeSearchQuery("  Astro\n\tSearch  ")).toBe("Astro Search");
    expect(normalizeSearchQuery("ＡＢＣ")).toBe("ABC");
    expect(normalizeSearchQuery("x".repeat(100))).toHaveLength(80);
  });

  it("parses multi-select types from repeated or comma query params", () => {
    expect(parseSearchTypes(["post,page", "comment", "bad"])).toEqual([
      "post",
      "page",
      "comment",
    ]);
    expect(parseSearchTypes(["moment"])).toEqual(["moment"]);
    expect(SEARCH_TYPES).toEqual(["post", "page", "moment", "comment", "tag", "category"]);
    expect(SEARCH_TYPE_LABELS.moment).toBe("说说");
    expect(parseSearchTypes([])).toEqual(["post", "page", "moment", "comment", "tag", "category"]);
  });

  it("builds canonical query strings in stable type order", () => {
    expect(canonicalSearchPath("  mint ", ["comment", "post"], 2)).toBe(
      "/search?q=mint&type=post&type=comment&page=2",
    );
    expect(canonicalSearchPath("mint", ["post", "page", "moment", "comment", "tag", "category"], 1)).toBe(
      "/search?q=mint",
    );
    expect(canonicalSearchPath("mint", ["moment"], 1)).toBe("/search?q=mint&type=moment");
  });

  it("creates safe highlighted snippets without preserving unsafe HTML", () => {
    const snippet = makeSnippet('<script>alert(1)</script><p>Hello <b>Astro</b> &amp; friends</p>', "astro");
    expect(snippet).toContain("Hello Astro & friends");
    expect(snippet).not.toContain("<script>");
    expect(highlightSearchText(snippet, "astro &")).toBe(
      "alert(1) Hello <mark>Astro</mark> <mark>&amp;</mark> friends",
    );
  });

  it("paginates deterministically across type groups", () => {
    const items: SearchResultItem[] = [
      { id: "comment:1", type: "comment", title: "c", url: "/c", snippet: "", date: "2024-01-01" },
      { id: "post:1", type: "post", title: "old", url: "/old", snippet: "", date: "2023-01-01" },
      { id: "post:2", type: "post", title: "new", url: "/new", snippet: "", date: "2025-01-01" },
      { id: "post:3", type: "post", title: "newer", url: "/newer", snippet: "", date: "2026-01-01" },
    ];
    const result = paginateSearchResults(items, ["post", "comment"], 1, 2);
    expect(result.items.map((item) => item.id)).toEqual(["post:3", "post:2", "comment:1"]);
    expect(result.groups.find((group) => group.type === "post")?.total).toBe(3);
    expect(result.totalPages).toBe(2);
    expect(paginateSearchResults(items, ["post", "comment"], 2, 2).items.map((item) => item.id)).toEqual(["post:1"]);
  });

  it("sorts moments after pages and before comments", () => {
    const items: SearchResultItem[] = [
      { id: "comment:1", type: "comment", title: "c", url: "/c", snippet: "" },
      { id: "moment:1", type: "moment", title: "old moment", url: "/m/old", snippet: "", date: "2023-01-01" },
      { id: "page:1", type: "page", title: "p", url: "/p", snippet: "" },
      { id: "moment:2", type: "moment", title: "new moment", url: "/m/new", snippet: "", date: "2025-01-01" },
    ];
    const result = paginateSearchResults(items, SEARCH_TYPES, 1, 10);
    expect(result.items.map((item) => item.id)).toEqual(["page:1", "moment:2", "moment:1", "comment:1"]);
    expect(result.groups.map((group) => group.type)).toEqual(SEARCH_TYPES);
    expect(result.groups.find((group) => group.type === "moment")?.label).toBe("说说");
  });

  it("normalizes moments and falls back for auto-generated titles", () => {
    const data = {
      posts: {
        nodes: [
          { databaseId: 1, title: "Post", uri: "/post-1", content: "<p>Post body</p>", date: "2025-03-01T00:00:00", commentCount: 2 },
        ],
      },
      pages: {
        nodes: [
          { databaseId: 2, title: "Page", uri: "/page-2", content: "<p>Page body</p>", date: "2025-02-01T00:00:00" },
        ],
      },
      moments: {
        nodes: [
          {
            databaseId: 10,
            title: "说说 · 2026-12-16 10:00",
            uri: "/moments/post-10.html",
            content: "<p>Hello <b>moment</b></p>",
            date: "2026-12-16T10:00:00",
            commentCount: 3,
          },
          {
            databaseId: 11,
            title: "自定义标题",
            uri: "/moments/post-11.html",
            content: "<p>Another moment</p>",
            date: "2026-12-15T09:00:00",
          },
          { uri: "/moments/missing-id.html" },
        ],
      },
      comments: {
        nodes: [
          {
            databaseId: 3,
            content: "Nice",
            date: "2025-01-01T00:00:00",
            commentedOn: { node: { title: "Post", uri: "/post-1" } },
          },
        ],
      },
      tags: { nodes: [{ databaseId: 4, name: "Tag", uri: "/tag/4", description: "", count: 1 }] },
      categories: { nodes: [{ databaseId: 5, name: "Cat", uri: "/cat/5", description: "", count: 1 }] },
    };

    const items = normalizeSiteSearchData(data, "moment");
    expect(items.map((item) => item.id)).toEqual([
      "post:1",
      "page:2",
      "moment:10",
      "moment:11",
      "comment:3",
      "tag:4",
      "category:5",
    ]);

    const auto = items.find((item) => item.id === "moment:10");
    expect(auto).toMatchObject({
      type: "moment",
      title: "2026-12-16T10:00:00",
      url: "/moments/post-10.html",
      snippet: "Hello moment",
      date: "2026-12-16T10:00:00",
      count: 3,
    });

    const custom = items.find((item) => item.id === "moment:11");
    expect(custom).toMatchObject({
      type: "moment",
      title: "自定义标题",
      url: "/moments/post-11.html",
      snippet: "Another moment",
      date: "2026-12-15T09:00:00",
    });

    const fallbackDate = normalizeSiteSearchData(
      { moments: { nodes: [{ databaseId: 12, title: "说说 · 无日期", uri: "/moments/post-12.html" }] } },
      "",
    );
    expect(fallbackDate[0]?.title).toBe("说说");
  });
});

import { describe, expect, it } from "vitest";
import {
  linkMomentHashtags,
  linkMomentTagsInBlocks,
  momentTagsNotInContent,
  parseTrailingMomentTags,
  type MomentTagTerm,
} from "./moment-tags";

const terms: MomentTagTerm[] = [
  { name: "生活", slug: "life" },
  { name: "Astro", slug: "astro" },
  { name: "2026", slug: "2026" },
  { name: "dev_notes", slug: "dev_notes" },
  { name: "web-dev", slug: "web-dev" },
];

describe("moment tag parser", () => {
  it("extracts trailing Chinese, English, numeric, underscore and hyphen tags", () => {
    expect(parseTrailingMomentTags("<p>今天天气不错 #生活 #Astro #2026 #dev_notes #web-dev</p>")).toEqual([
      "生活",
      "Astro",
      "2026",
      "dev_notes",
      "web-dev",
    ]);
  });

  it("ignores trailing empty blocks and block comments", () => {
    const html =
      '<!-- wp:paragraph --><p>内容</p><!-- /wp:paragraph --><p>#生活</p><!-- wp:paragraph --><p>&nbsp;</p><!-- /wp:paragraph -->';
    expect(parseTrailingMomentTags(html)).toEqual(["生活"]);
  });

  it("allows hashtags across whitespace-separated blocks at the end", () => {
    expect(parseTrailingMomentTags("<p>#生活</p><p>#Astro</p>")).toEqual(["生活", "Astro"]);
  });

  it("requires a boundary before # and ignores middle hashtag text", () => {
    expect(parseTrailingMomentTags("<p>foo#bar</p>")).toEqual([]);
    expect(parseTrailingMomentTags("<p>#生活 is nice</p>")).toEqual([]);
    expect(parseTrailingMomentTags("<p>先说 #中间，再说别的</p>")).toEqual([]);
  });

  it("ignores hashtags in code blocks and links", () => {
    expect(parseTrailingMomentTags("<pre><code>#代码</code></pre>")).toEqual([]);
    expect(parseTrailingMomentTags('<p><a href="/x">#链接</a></p>')).toEqual([]);
    expect(parseTrailingMomentTags("<p>#生活</p><pre><code>#代码</code></pre>")).toEqual([]);
  });

  it("deduplicates repeated trailing tags case-insensitively", () => {
    expect(parseTrailingMomentTags("<p>#Astro #astro #生活</p>")).toEqual(["Astro", "生活"]);
  });
});

describe("moment tag links", () => {
  it("links only trailing hashtags that match known terms and escapes hrefs", () => {
    const html = linkMomentHashtags("<p>正文 #生活 #unknown</p>", terms);
    expect(html).toContain('<a class="moment-tag-link" href="/moments/tag/life">#生活</a>');
    expect(html).toContain("#unknown");
    expect(html).not.toContain("tag/unknown");
  });

  it("leaves middle hashtags and code/link text untouched", () => {
    const html = linkMomentHashtags(
      '<p>#生活 在中间</p><pre><code>#生活</code></pre><p>#Astro</p>',
      terms,
    );
    expect(html).toContain("<p>#生活 在中间</p>");
    expect(html).toContain("<pre><code>#生活</code></pre>");
    expect(html).toContain('<a class="moment-tag-link" href="/moments/tag/astro">#Astro</a>');
  });

  it("finds taxonomy-only tags not present in the content", () => {
    expect(
      momentTagsNotInContent("<p>#生活</p>", terms).map((tag) => tag.name),
    ).toEqual(["Astro", "2026", "dev_notes", "web-dev"]);
    expect(
      momentTagsNotInContent("<p>#生活 #ASTRO</p>", terms).map((tag) => tag.name),
    ).toEqual(["2026", "dev_notes", "web-dev"]);
  });

  it("links trailing tags inside the final paragraph block", () => {
    const blocks = [
      {
        clientId: "a",
        type: "CoreParagraph",
        attributes: { content: "正文 #生活 在中间 #Astro" },
      },
      {
        clientId: "b",
        type: "CoreParagraph",
        attributes: { content: "最后 #生活 #Astro" },
      },
    ] as any;
    const result = linkMomentTagsInBlocks(blocks, terms);
    expect(result[0].attributes.content).toBe("正文 #生活 在中间 #Astro");
    expect(result[1].attributes.content).toContain('href="/moments/tag/life"');
    expect(result[1].attributes.content).toContain('href="/moments/tag/astro"');
    expect(blocks[1].attributes.content).toBe("最后 #生活 #Astro");
  });

  it("returns blocks unchanged when no trailing tags match", () => {
    const blocks = [
      { clientId: "a", type: "CoreParagraph", attributes: { content: "<p>#生活 在中间</p>" } },
    ] as any;
    const result = linkMomentTagsInBlocks(blocks, terms);
    expect(result[0].attributes.content).toBe("<p>#生活 在中间</p>");
  });
});

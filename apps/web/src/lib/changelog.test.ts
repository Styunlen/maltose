import { describe, expect, it } from "vitest";
import { parseChangelogFiles, parseFrontmatter } from "./changelog";

describe("changelog parser", () => {
  it("parses frontmatter and body", () => {
    const parsed = parseFrontmatter(
      '---\nversion: "1.2.3"\ndate: 2026-12-20\ntitle: 修复若干问题\n---\n\n## 修复\n\n- 一条',
    );
    expect(parsed.data).toEqual({
      version: "1.2.3",
      date: "2026-12-20",
      title: "修复若干问题",
    });
    expect(parsed.body).toContain("## 修复");
  });

  it("sorts versions semantically, keeps in-progress out of versions, and sanitizes html", () => {
    const result = parseChangelogFiles({
      "/content/changelog/1.9.0.md":
        "---\nversion: 1.9.0\ndate: 2026-01-01\ntitle: 旧版\n---\n\n- 旧内容",
      "/content/changelog/1.10.0.md":
        '---\nversion: "1.10.0"\ndate: 2026-02-01\ntitle: 新版\n---\n\n- 新内容\n\n<script>alert(1)</script>',
      "/content/changelog/in-progress.md": "## 进行中\n\n- 开发功能",
    });

    expect(result.versions.map((v) => v.version)).toEqual(["1.10.0", "1.9.0"]);
    expect(result.latest?.title).toBe("新版");
    expect(result.latest?.bodyHtml).toContain("新内容");
    expect(result.latest?.bodyHtml).not.toContain("<script");
    expect(result.inProgressHtml).toContain("开发功能");
  });

  it("falls back to filename when version is missing and handles empty input", () => {
    const result = parseChangelogFiles({
      "/content/changelog/2.0.0.md": "## 新增\n\n- 内容",
    });
    expect(result.versions[0]?.version).toBe("2.0.0");
    expect(result.versions[0]?.date).toBe("");
    expect(result.latest?.version).toBe("2.0.0");

    const empty = parseChangelogFiles({});
    expect(empty.versions).toEqual([]);
    expect(empty.latest).toBeNull();
    expect(empty.inProgressHtml).toBe("");
  });
});

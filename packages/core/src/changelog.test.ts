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

  it("sorts versions semantically, keeps in-progress out of versions, and renders markdown html", () => {
    const result = parseChangelogFiles({
      "/content/changelog/web/1.9.0.md":
        "---\nversion: 1.9.0\ndate: 2026-01-01\ntitle: 旧版\n---\n\n- 旧内容",
      "/content/changelog/web/1.10.0.md":
        '---\nversion: "1.10.0"\ndate: 2026-02-01\ntitle: 新版\n---\n\n- 新内容\n\n**加粗**',
      "/content/changelog/web/in-progress.md": "## 进行中\n\n- 开发功能",
    });

    expect(result.versions.map((v) => v.version)).toEqual(["1.10.0", "1.9.0"]);
    expect(result.latest?.title).toBe("新版");
    expect(result.latest?.bodyHtml).toContain("新内容");
    expect(result.latest?.bodyHtml).toContain("<strong>加粗</strong>");
    expect(result.inProgressHtml).toContain("开发功能");
  });

  it("orders prerelease versions below the matching stable version", () => {
    const result = parseChangelogFiles({
      "/content/changelog/web/1.0.0-rc.1.md":
        "---\nversion: 1.0.0-rc.1\ndate: 2026-09-01\ntitle: RC.1\n---\n\n- RC.1",
      "/content/changelog/web/1.0.0.md":
        "---\nversion: 1.0.0\ndate: 2026-12-12\ntitle: Stable\n---\n\n- Stable",
      "/content/changelog/web/1.0.0-rc.10.md":
        "---\nversion: 1.0.0-rc.10\ndate: 2026-09-01\ntitle: RC.10\n---\n\n- RC.10",
      "/content/changelog/web/1.0.0-rc.2.md":
        "---\nversion: 1.0.0-rc.2\ndate: 2026-09-01\ntitle: RC.2\n---\n\n- RC.2",
      "/content/changelog/web/1.0.0-beta.1.md":
        "---\nversion: 1.0.0-beta.1\ndate: 2026-09-01\ntitle: Beta\n---\n\n- Beta",
    });

    expect(result.versions.map((v) => v.version)).toEqual([
      "1.0.0",
      "1.0.0-rc.10",
      "1.0.0-rc.2",
      "1.0.0-rc.1",
      "1.0.0-beta.1",
    ]);
    expect(result.latest?.version).toBe("1.0.0");
  });

  it("falls back to filename when version is missing and handles empty input", () => {
    const result = parseChangelogFiles({
      "/content/changelog/web/2.0.0.md": "## 新增\n\n- 内容",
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

import { describe, expect, it } from "vitest";
import {
  buildChatSections,
  buildCommentChatRows,
  type FlatComment,
} from "./types";

function makeComment(
  id: number,
  date: string,
  patch: Partial<FlatComment> = {},
): FlatComment {
  return {
    id: String(id),
    databaseId: id,
    parentId: null,
    content: `content-${id}`,
    author: {
      node: {
        name: "Alice",
        databaseId: 1,
        avatar: { url: "", size: 48 },
      },
    },
    date,
    ua: { browser: "Chrome 130", os: "macOS", device: "Desktop" },
    commentGeo: { country: "CN", province: "Zhejiang" },
    children: [],
    ...patch,
  };
}

const now = new Date("2026-12-07T12:00:00");

describe("buildChatSections", () => {
  it("groups consecutive comments by author, UA and geo within a day", () => {
    const sections = buildChatSections(
      [
        makeComment(1, "2026-12-07T09:00:00"),
        makeComment(2, "2026-12-07T09:05:00"),
        makeComment(3, "2026-12-07T09:10:00", {
          ua: { browser: "Firefox 132", os: "macOS", device: "Desktop" },
        }),
      ],
      now,
    );

    expect(sections).toHaveLength(1);
    expect(sections[0].dayKey).toBe("2026-12-07");
    expect(sections[0].label).toBe("今天");
    expect(sections[0].groups.map((g) => g.map((c) => c.databaseId))).toEqual([
      [1, 2],
      [3],
    ]);
  });

  it("starts a new section on a new local day", () => {
    const sections = buildChatSections(
      [
        makeComment(1, "2026-12-07T23:50:00"),
        makeComment(2, "2026-12-08T00:10:00"),
      ],
      now,
    );

    expect(sections.map((s) => s.dayKey)).toEqual([
      "2026-12-07",
      "2026-12-08",
    ]);
    expect(sections.map((s) => s.groups.length)).toEqual([1, 1]);
  });
});

describe("buildCommentChatRows", () => {
  it("marks only the first message of a group as avatar/header", () => {
    const sections = buildChatSections(
      [
        makeComment(1, "2026-12-07T09:00:00"),
        makeComment(2, "2026-12-07T09:05:00"),
      ],
      now,
    );
    const rows = buildCommentChatRows(sections);

    expect(rows.map((r) => r.kind)).toEqual(["day", "comment", "comment"]);
    const comments = rows.filter((r) => r.kind === "comment");
    expect(comments[0]).toMatchObject({ showAvatar: true, showHeader: true });
    expect(comments[1]).toMatchObject({ showAvatar: false, showHeader: false });
  });
});

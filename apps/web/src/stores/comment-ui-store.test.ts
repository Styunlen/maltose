import { beforeEach, describe, expect, it } from "vitest";
import {
  cancelCommentEdit,
  closeCommentDiscussion,
  commentDiscussionStore,
  commentEditingStore,
  enterCommentDiscussionLevel,
  isCommentEditing,
  openCommentDiscussion,
  startCommentEdit,
  truncateCommentDiscussionStack,
} from "./comment-ui-store";
import type { FlatComment } from "@/components/comment/types";

function comment(id: number, children: FlatComment[] = []): FlatComment {
  return {
    id: `comment-${id}`,
    databaseId: id,
    parentId: null,
    content: `<p>${id}</p>`,
    author: { node: { name: `user-${id}`, avatar: { url: "" } } },
    date: "2026-09-09T12:00:00",
    dateGmt: "2026-09-09T04:00:00",
    children,
  } as FlatComment;
}

describe("comment UI store", () => {
  beforeEach(() => {
    closeCommentDiscussion();
    cancelCommentEdit();
  });

  it("opens a root discussion and enters/truncates levels", () => {
    const child = comment(2);
    const root = comment(1, [child]);
    const map = new Map([
      [1, root],
      [2, child],
    ]);

    openCommentDiscussion(root, "main", () => map);
    expect(commentDiscussionStore.get()?.surface).toBe("main");
    expect(commentDiscussionStore.get()?.stack).toHaveLength(1);
    expect(
      commentDiscussionStore.get()?.stack[0].children[0].databaseId,
    ).toBe(2);

    enterCommentDiscussionLevel(child);
    expect(commentDiscussionStore.get()?.stack).toHaveLength(2);
    expect(commentDiscussionStore.get()?.stack[1].parent.databaseId).toBe(2);

    truncateCommentDiscussionStack(1);
    expect(commentDiscussionStore.get()?.stack).toHaveLength(1);
  });

  it("enforces one editing target across scopes", () => {
    startCommentEdit("comment-1", "main");
    expect(isCommentEditing("comment-1", "main")).toBe(true);
    expect(isCommentEditing("comment-1", "popup")).toBe(false);
    expect(commentEditingStore.get()?.scope).toBe("main");

    startCommentEdit("comment-1", "popup");
    expect(isCommentEditing("comment-1", "main")).toBe(false);
    expect(isCommentEditing("comment-1", "popup")).toBe(true);

    cancelCommentEdit();
    expect(commentEditingStore.get()).toBeNull();
  });
});

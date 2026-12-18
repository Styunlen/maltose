import { describe, expect, it } from "vitest";
import {
  notificationActionLabel,
  notificationToastTitle,
} from "./notification-copy";

describe("notification copy", () => {
  it("formats reply and post rows for page and inline variants", () => {
    expect(notificationActionLabel({ type: "reply" })).toBe("回复了你的评论");
    expect(notificationActionLabel({ type: "reply" }, "inline")).toBe(
      "回复了你",
    );
    expect(notificationActionLabel({ type: "post" })).toBe("评论了这篇文章");
    expect(notificationActionLabel({ type: "post" }, "inline")).toBe(
      "评论了文章",
    );
  });

  it("formats reaction rows by target comment vs post", () => {
    expect(notificationActionLabel({ type: "reaction", commentId: 42 })).toBe(
      "给你的评论添加了反应",
    );
    expect(
      notificationActionLabel({ type: "reaction", commentId: 42 }, "inline"),
    ).toBe("给你的评论添加了反应");
    expect(notificationActionLabel({ type: "reaction", commentId: 0 })).toBe(
      "给文章添加了反应",
    );
  });

  it("builds toast titles including reaction targets", () => {
    expect(
      notificationToastTitle("张三", { type: "reaction", commentId: 7 }),
    ).toBe("张三 给你的评论添加了反应");
    expect(
      notificationToastTitle("张三", { type: "reaction", commentId: 0 }),
    ).toBe("张三 给文章添加了反应");
    expect(notificationToastTitle("", { type: "reply" })).toBe("有人 回复了你");
  });
});

import { describe, expect, it } from "vitest";
import {
  emojiToReactionKey,
  isReactionKey,
  reactionKeyToEmoji,
} from "./reactions";

describe("reaction shared helpers", () => {
  it("round-trips unicode emoji reaction keys", () => {
    expect(emojiToReactionKey("👍")).toBe("unicode:👍");
    expect(reactionKeyToEmoji("unicode:👍")).toBe("👍");
    expect(reactionKeyToEmoji("unicode:👨‍👩‍👧‍👦")).toBe("👨‍👩‍👧‍👦");
  });

  it("validates unicode and custom reaction keys", () => {
    expect(isReactionKey("unicode:👍")).toBe(true);
    expect(isReactionKey("custom:cat_ok")).toBe(true);
    expect(isReactionKey("custom:Bad!Key")).toBe(false);
    expect(isReactionKey("")).toBe(false);
    expect(isReactionKey(123)).toBe(false);
  });
});

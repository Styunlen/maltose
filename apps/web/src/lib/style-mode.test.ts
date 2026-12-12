import { describe, expect, it } from "vitest";
import { resolveStyleMode } from "./style-mode";

describe("resolveStyleMode", () => {
  it("defaults to wordpressHead", () => {
    const mode = resolveStyleMode(new URL("http://localhost/分页测试"));
    expect(mode.mode).toBe("wordpressHead");
    expect(mode.includeThemeStyles).toBe(false);
  });

  it("accepts the dev assetBridge opt-out", () => {
    const mode = resolveStyleMode(
      new URL("http://localhost/分页测试?styleMode=assetBridge"),
    );
    expect(mode.mode).toBe("assetBridge");
  });

  it("reads includeThemeStyles when explicitly enabled", () => {
    const mode = resolveStyleMode(
      new URL(
        "http://localhost/分页测试?includeThemeStyles=1",
      ),
    );
    expect(mode.includeThemeStyles).toBe(true);
  });

  it("honours the production rollback env", () => {
    const previous = process.env.MALTOSE_STYLE_MODE;
    process.env.MALTOSE_STYLE_MODE = "assetBridge";
    try {
      expect(
        resolveStyleMode(new URL("http://localhost/分页测试")).mode,
      ).toBe("assetBridge");
    } finally {
      if (previous === undefined) delete process.env.MALTOSE_STYLE_MODE;
      else process.env.MALTOSE_STYLE_MODE = previous;
    }
  });
});

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/toast", () => ({
  toast: {
    error: vi.fn(),
    success: vi.fn(),
    info: vi.fn(),
    warning: vi.fn(),
    dismiss: vi.fn(),
  },
}));

import { toast } from "@/lib/toast";
import { setBrowserClientErrorHandler } from "./client";
import {
  fetchReactionFavorites,
  toggleReactionFavorite,
} from "./favorites";

const toastError = vi.mocked(toast.error);

function jsonResponse(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("browser reaction favorites transport", () => {
  beforeEach(() => {
    toastError.mockReset();
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    setBrowserClientErrorHandler(null);
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("treats logged-out GET 401 as silent and falls back to local favorites", async () => {
    const handler = vi.fn();
    setBrowserClientErrorHandler(handler);
    vi.stubGlobal("window", {
      localStorage: {
        getItem: () => null,
        setItem: vi.fn(),
        removeItem: vi.fn(),
      },
      dispatchEvent: vi.fn(),
    });
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => jsonResponse({ error: "请先登录" }, 401)),
    );

    await expect(fetchReactionFavorites()).resolves.toEqual({
      loggedIn: false,
      favorites: [],
    });
    expect(handler).not.toHaveBeenCalled();
    expect(toastError).not.toHaveBeenCalled();
  });

  it("keeps toggle POST 401 silent while preserving status for callers", async () => {
    const handler = vi.fn();
    setBrowserClientErrorHandler(handler);
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => jsonResponse({ error: "请先登录" }, 401)),
    );

    await expect(
      toggleReactionFavorite("unicode:👍", true, true),
    ).rejects.toMatchObject({ kind: "http", status: 401 });
    expect(handler).not.toHaveBeenCalled();
    expect(toastError).not.toHaveBeenCalled();
  });
});

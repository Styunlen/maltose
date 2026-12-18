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
const FAVORITES_STORAGE_KEY = "maltose:reaction-favorites";

function jsonResponse(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function stubWindowWithLocalFavorites(local: string[] | null) {
  const removeItem = vi.fn();
  const setItem = vi.fn();
  const dispatchEvent = vi.fn();
  vi.stubGlobal("window", {
    localStorage: {
      getItem: (key: string) =>
        key === FAVORITES_STORAGE_KEY && local ? JSON.stringify(local) : null,
      setItem,
      removeItem,
    },
    dispatchEvent,
  });
  return { removeItem, setItem, dispatchEvent };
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

  it("does not request favorites for logged-out users and returns local favorites", async () => {
    const handler = vi.fn();
    setBrowserClientErrorHandler(handler);
    stubWindowWithLocalFavorites(["unicode:👍"]);
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    await expect(fetchReactionFavorites(false)).resolves.toEqual({
      loggedIn: false,
      favorites: ["unicode:👍"],
    });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(handler).not.toHaveBeenCalled();
    expect(toastError).not.toHaveBeenCalled();
  });

  it("keeps logged-in GET 401 silent and falls back to local favorites", async () => {
    const handler = vi.fn();
    setBrowserClientErrorHandler(handler);
    stubWindowWithLocalFavorites(["unicode:❤️"]);
    const fetchMock = vi.fn(async () =>
      jsonResponse({ error: "请先登录" }, 401),
    );
    vi.stubGlobal("fetch", fetchMock);

    await expect(fetchReactionFavorites(true)).resolves.toEqual({
      loggedIn: false,
      favorites: ["unicode:❤️"],
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(handler).not.toHaveBeenCalled();
    expect(toastError).not.toHaveBeenCalled();
  });

  it("merges local guest favorites into the account once for logged-in users", async () => {
    const removal = stubWindowWithLocalFavorites(["unicode:❤️"]);
    vi.stubGlobal(
      "CustomEvent",
      class {
        type: string;
        detail: unknown;
        constructor(type: string, init?: { detail?: unknown }) {
          this.type = type;
          this.detail = init?.detail;
        }
      },
    );
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        jsonResponse({ favorites: ["unicode:👍"] }, 200),
      )
      .mockResolvedValueOnce(
        jsonResponse({ favorites: ["unicode:👍", "unicode:❤️"] }, 200),
      );
    vi.stubGlobal("fetch", fetchMock);

    await expect(fetchReactionFavorites(true)).resolves.toEqual({
      loggedIn: true,
      favorites: ["unicode:👍", "unicode:❤️"],
    });

    expect(fetchMock).toHaveBeenCalledTimes(2);
    const [getUrl, getInit] = fetchMock.mock.calls[0] as unknown as [
      string,
      RequestInit,
    ];
    expect(getUrl).toBe("/api/reactions/favorites");
    expect(getInit.method).toBe("GET");
    const [postUrl, postInit] = fetchMock.mock.calls[1] as unknown as [
      string,
      RequestInit,
    ];
    expect(postUrl).toBe("/api/reactions/favorites");
    expect(postInit.method).toBe("POST");
    expect(JSON.parse(String(postInit.body))).toEqual({
      merge: ["unicode:❤️"],
    });
    expect(removal.removeItem).toHaveBeenCalledWith(FAVORITES_STORAGE_KEY);
    expect(removal.dispatchEvent).toHaveBeenCalledTimes(1);
    expect(
      (removal.dispatchEvent.mock.calls[0]?.[0] as { detail?: unknown })?.detail,
    ).toEqual(["unicode:👍", "unicode:❤️"]);
  });

  it("stores guest favorite toggles locally without a network request", async () => {
    const storage = stubWindowWithLocalFavorites(null);
    vi.stubGlobal(
      "CustomEvent",
      class {
        type: string;
        detail: unknown;
        constructor(type: string, init?: { detail?: unknown }) {
          this.type = type;
          this.detail = init?.detail;
        }
      },
    );
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    await expect(
      toggleReactionFavorite("unicode:👍", true, false),
    ).resolves.toEqual(["unicode:👍"]);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(storage.setItem).toHaveBeenCalledWith(
      FAVORITES_STORAGE_KEY,
      JSON.stringify(["unicode:👍"]),
    );
    expect(storage.dispatchEvent).toHaveBeenCalledTimes(1);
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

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
import {
  BrowserClientError,
  browserClient,
  setBrowserClientErrorHandler,
} from "./client";

const toastError = vi.mocked(toast.error);

function jsonResponse(
  body: unknown,
  status = 200,
  headers: Record<string, string> = { "Content-Type": "application/json" },
): Response {
  return new Response(JSON.stringify(body), { status, headers });
}

describe("browserClient request", () => {
  beforeEach(() => {
    toastError.mockReset();
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    setBrowserClientErrorHandler(null);
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("requests JSON and encodes query params filtering null/undefined", async () => {
    const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) =>
      jsonResponse({ ok: true }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const result = await browserClient.request<{ ok: boolean }>("/api/test", {
      query: { a: 1, b: undefined, c: null, d: "x y" },
    });

    expect(result).toEqual({ ok: true });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [
      string,
      RequestInit,
    ];
    expect(url).toBe("/api/test?a=1&d=x+y");
    expect(init.method).toBe("GET");
    expect(init.credentials).toBe("same-origin");
  });

  it("serializes plain object bodies as JSON and passes FormData/string as-is", async () => {
    const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) =>
      jsonResponse({ ok: true }),
    );
    vi.stubGlobal("fetch", fetchMock);

    await browserClient.request("/api/test", {
      method: "POST",
      body: { name: "alice", list: [1, 2] },
    });
    const jsonInit = fetchMock.mock.calls[0]![1] as RequestInit;
    expect(new Headers(jsonInit.headers).get("Content-Type")).toBe(
      "application/json",
    );
    expect(jsonInit.body).toBe('{"name":"alice","list":[1,2]}');

    const form = new FormData();
    form.set("field", "value");
    await browserClient.request("/api/upload", { method: "POST", body: form });
    const formInit = fetchMock.mock.calls[1]![1] as RequestInit;
    expect(new Headers(formInit.headers).has("Content-Type")).toBe(false);
    expect(formInit.body).toBe(form);

    await browserClient.request("/api/text", {
      method: "POST",
      body: "raw-body",
    });
    const textInit = fetchMock.mock.calls[2]![1] as RequestInit;
    expect(textInit.body).toBe("raw-body");
  });

  it("returns undefined for 204 and empty responses, and parses text", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response(null, { status: 204 }))
      .mockResolvedValueOnce(
        new Response("", { status: 200, headers: { "Content-Type": "text/plain" } }),
      )
      .mockResolvedValueOnce(
        new Response("plain text", {
          status: 200,
          headers: { "Content-Type": "text/plain" },
        }),
      );
    vi.stubGlobal("fetch", fetchMock);

    expect(await browserClient.request("/api/empty", { method: "DELETE" })).toBe(
      undefined,
    );
    expect(await browserClient.request("/api/blank")).toBe(undefined);
    expect(await browserClient.request<string>("/api/plain")).toBe("plain text");
  });

  it("normalizes HTTP errors with payload error priority and status fallback", async () => {
    const handler = vi.fn();
    setBrowserClientErrorHandler(handler);

    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValueOnce(
        jsonResponse({ error: "服务器炸了" }, 500),
      ),
    );
    await expect(
      browserClient.request("/api/boom", { method: "POST", operation: "Boom" }),
    ).rejects.toMatchObject({
      name: "BrowserClientError",
      kind: "http",
      status: 500,
      message: "服务器炸了",
      url: "/api/boom",
      operation: "Boom",
    });
    expect(handler).toHaveBeenCalledTimes(1);
    const [context, error] = handler.mock.calls[0]!;
    expect(context).toMatchObject({
      url: "/api/boom",
      method: "POST",
      operation: "Boom",
      status: 500,
      kind: "http",
    });
    expect(error).toBeInstanceOf(BrowserClientError);
    expect(toastError).toHaveBeenCalledTimes(1);
    expect(toastError).toHaveBeenCalledWith("服务器炸了");

    handler.mockClear();
    toastError.mockClear();
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValueOnce(
        jsonResponse({ errors: [{ message: "校验失败" }] }, 400),
      ),
    );
    await expect(browserClient.request("/api/validate")).rejects.toMatchObject({
      kind: "http",
      message: "校验失败",
    });

    handler.mockClear();
    toastError.mockClear();
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValueOnce(jsonResponse({}, 503)),
    );
    await expect(browserClient.request("/api/down")).rejects.toMatchObject({
      kind: "http",
      message: "请求失败 (HTTP 503)",
    });
  });

  it("normalizes network and parse failures", async () => {
    const handler = vi.fn();
    setBrowserClientErrorHandler(handler);

    vi.stubGlobal(
      "fetch",
      vi.fn().mockRejectedValueOnce(new TypeError("Failed to fetch")),
    );
    await expect(browserClient.request("/api/net")).rejects.toMatchObject({
      kind: "network",
      message: "网络异常，请检查网络连接",
    });
    expect(handler).toHaveBeenCalledTimes(1);

    handler.mockClear();
    toastError.mockClear();
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValueOnce(
        new Response("not-json", {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      ),
    );
    await expect(browserClient.request("/api/parse")).rejects.toMatchObject({
      kind: "parse",
      message: "响应解析失败",
    });
    expect(handler).toHaveBeenCalledTimes(1);
    expect(toastError).toHaveBeenCalledTimes(1);
  });

  it("calls the error handler and toast once (not duplicated)", async () => {
    const handler = vi.fn();
    setBrowserClientErrorHandler(handler);
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValueOnce(jsonResponse({ error: "失败" }, 500)),
    );

    await expect(browserClient.request("/api/once")).rejects.toBeInstanceOf(
      BrowserClientError,
    );
    expect(handler).toHaveBeenCalledTimes(1);
    expect(toastError).toHaveBeenCalledTimes(1);
  });

  it("supports timeout and ignores active abort", async () => {
    const handler = vi.fn();
    setBrowserClientErrorHandler(handler);
    vi.stubGlobal(
      "fetch",
      vi.fn(
        (_url: string, init?: RequestInit) =>
          new Promise<Response>((_resolve, reject) => {
            const signal = init?.signal;
            signal?.addEventListener("abort", () => {
              const error = new Error("aborted");
              error.name = "AbortError";
              reject(error);
            });
          }),
      ),
    );

    await expect(
      browserClient.request("/api/slow", { timeoutMs: 10 }),
    ).rejects.toMatchObject({
      kind: "timeout",
      message: "请求超时，请稍后重试",
    });
    expect(handler).toHaveBeenCalledTimes(1);
    expect(handler.mock.calls[0]![0]).toMatchObject({
      url: "/api/slow",
      method: "GET",
      kind: "timeout",
    });
    expect(toastError).toHaveBeenCalledTimes(1);

    handler.mockClear();
    toastError.mockClear();
    const controller = new AbortController();
    const promise = browserClient.request("/api/cancel", {
      signal: controller.signal,
    });
    controller.abort();
    await expect(promise).rejects.toMatchObject({ name: "AbortError" });
    expect(handler).not.toHaveBeenCalled();
    expect(toastError).not.toHaveBeenCalled();

    const alreadyAborted = new AbortController();
    alreadyAborted.abort();
    await expect(
      browserClient.request("/api/cancel2", { signal: alreadyAborted.signal }),
    ).rejects.toMatchObject({ name: "AbortError" });
    expect(handler).not.toHaveBeenCalled();
    expect(toastError).not.toHaveBeenCalled();
  });

  it("honors toastOnError, silent, and silentStatuses", async () => {
    const handler = vi.fn();
    setBrowserClientErrorHandler(handler);

    // toastOnError: false keeps tracking but disables toast.
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValueOnce(jsonResponse({ error: "失败" }, 500)),
    );
    await expect(
      browserClient.request("/api/a", { toastOnError: false }),
    ).rejects.toBeInstanceOf(BrowserClientError);
    expect(handler).toHaveBeenCalledTimes(1);
    expect(toastError).not.toHaveBeenCalled();

    // Custom object copy uses title and falls back description to the message.
    handler.mockClear();
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValueOnce(jsonResponse({ error: "具体错误" }, 500)),
    );
    await expect(
      browserClient.request("/api/b", {
        toastOnError: { title: "保存失败" },
      }),
    ).rejects.toBeInstanceOf(BrowserClientError);
    expect(toastError).toHaveBeenCalledWith("保存失败", "具体错误");

    // String copy.
    handler.mockClear();
    toastError.mockClear();
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValueOnce(jsonResponse({ error: "失败" }, 500)),
    );
    await expect(
      browserClient.request("/api/c", { toastOnError: "操作失败" }),
    ).rejects.toBeInstanceOf(BrowserClientError);
    expect(toastError).toHaveBeenCalledWith("操作失败");

    // silent suppresses both toast and tracking.
    handler.mockClear();
    toastError.mockClear();
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValueOnce(jsonResponse({ error: "请先登录" }, 401)),
    );
    await expect(
      browserClient.request("/api/d", { silent: true }),
    ).rejects.toMatchObject({ status: 401 });
    expect(handler).not.toHaveBeenCalled();
    expect(toastError).not.toHaveBeenCalled();

    // silentStatuses suppresses only the listed status.
    handler.mockClear();
    toastError.mockClear();
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValueOnce(jsonResponse({ error: "请先登录" }, 401)),
    );
    await expect(
      browserClient.request("/api/e", { silentStatuses: [401] }),
    ).rejects.toMatchObject({ status: 401, kind: "http" });
    expect(handler).not.toHaveBeenCalled();
    expect(toastError).not.toHaveBeenCalled();

    handler.mockClear();
    toastError.mockClear();
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValueOnce(jsonResponse({ error: "失败" }, 500)),
    );
    await expect(
      browserClient.request("/api/f", { silentStatuses: [401] }),
    ).rejects.toMatchObject({ status: 500 });
    expect(handler).toHaveBeenCalledTimes(1);
    expect(toastError).toHaveBeenCalledTimes(1);
  });
});

describe("browserClient graphql", () => {
  beforeEach(() => {
    toastError.mockReset();
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    setBrowserClientErrorHandler(null);
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("posts {query, variables} to /api/graphql-proxy and returns data without re-parsing", async () => {
    const fetchMock = vi.fn(async () =>
      jsonResponse({ data: { hello: "world" } }),
    );
    vi.stubGlobal("fetch", fetchMock);
    const handler = vi.fn();
    setBrowserClientErrorHandler(handler);

    const data = await browserClient.graphql<{ hello: string }>(
      "query HelloQuery($id: Int) { hello(id: $id) }",
      { id: 7 },
    );

    expect(data).toEqual({ hello: "world" });
    expect(handler).not.toHaveBeenCalled();
    expect(toastError).not.toHaveBeenCalled();
    const [url, init] = fetchMock.mock.calls[0] as unknown as [
      string,
      RequestInit,
    ];
    expect(url).toBe("/api/graphql-proxy");
    expect(init.method).toBe("POST");
    expect(init.credentials).toBe("same-origin");
    expect(JSON.parse(String(init.body))).toEqual({
      query: "query HelloQuery($id: Int) { hello(id: $id) }",
      variables: { id: 7 },
    });
  });

  it("throws a graphql error with operation name and reports once", async () => {
    const handler = vi.fn();
    setBrowserClientErrorHandler(handler);
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        jsonResponse({
          errors: [{ message: "Not allowed", extensions: { code: "FORBIDDEN" } }],
        }),
      ),
    );

    await expect(
      browserClient.graphql("mutation ToggleThing { toggleThing { ok } }", {}),
    ).rejects.toMatchObject({
      name: "BrowserClientError",
      kind: "graphql",
      message: "Not allowed",
      operation: "ToggleThing",
      code: "FORBIDDEN",
    });
    expect(handler).toHaveBeenCalledTimes(1);
    expect(handler.mock.calls[0]![0]).toMatchObject({
      url: "/api/graphql-proxy",
      method: "POST",
      operation: "ToggleThing",
      kind: "graphql",
    });
    expect(toastError).toHaveBeenCalledTimes(1);
    expect(toastError).toHaveBeenCalledWith("Not allowed");
  });

  it("reports once when the GraphQL proxy returns an HTTP error", async () => {
    const handler = vi.fn();
    setBrowserClientErrorHandler(handler);
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => jsonResponse({ error: "Proxy error" }, 500)),
    );

    await expect(
      browserClient.graphql("query StatusQuery { status }", {}),
    ).rejects.toMatchObject({
      kind: "http",
      status: 500,
      message: "Proxy error",
      operation: "StatusQuery",
    });
    expect(handler).toHaveBeenCalledTimes(1);
    expect(toastError).toHaveBeenCalledTimes(1);
  });
});

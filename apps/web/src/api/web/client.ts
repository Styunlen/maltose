import { toast } from "@/lib/toast";
import { feedback } from "@/lib/i18n/feedback";

/**
 * Browser-side HTTP/GraphQL client for the web app.
 *
 * Top-level module is safe to import from SSR: it only touches `window` /
 * `document` indirectly through the toast manager when a request actually
 * fails in the browser. Real requests are only issued from client code.
 * Server-side data access lives in `@/api/ssr` and must never be imported here.
 */

export type BrowserClientErrorKind =
  | "network"
  | "timeout"
  | "http"
  | "graphql"
  | "parse";

export interface BrowserClientErrorInit {
  kind: BrowserClientErrorKind;
  message: string;
  url: string;
  status?: number;
  code?: string;
  operation?: string;
  payload?: unknown;
  cause?: unknown;
}

export class BrowserClientError extends Error {
  kind: BrowserClientErrorKind;
  status?: number;
  code?: string;
  url: string;
  operation?: string;
  payload?: unknown;

  constructor(init: BrowserClientErrorInit) {
    super(init.message);
    this.name = "BrowserClientError";
    this.kind = init.kind;
    this.status = init.status;
    this.code = init.code;
    this.url = init.url;
    this.operation = init.operation;
    this.payload = init.payload;
    if (init.cause !== undefined) {
      (this as { cause?: unknown }).cause = init.cause;
    }
  }
}

export interface BrowserClientErrorContext {
  url: string;
  method: string;
  operation?: string;
  status?: number;
  kind: BrowserClientErrorKind;
}

export type BrowserClientErrorHandler = (
  context: BrowserClientErrorContext,
  error: BrowserClientError,
) => void;

export type BrowserToastOnError =
  | boolean
  | string
  | { title?: string; description?: string };

export interface BrowserClientRequestOptions {
  method?: string;
  headers?: HeadersInit;
  body?: unknown;
  query?: Record<string, unknown>;
  signal?: AbortSignal;
  timeoutMs?: number;
  credentials?: RequestCredentials;
  cache?: RequestCache;
  keepalive?: boolean;
  /** Suppress both toast and error reporting (expected 401 / probes). */
  silent?: boolean;
  /** Suppress toast/report only for these HTTP statuses (e.g. 401). */
  silentStatuses?: number[];
  /** `false` disables auto toast; string/object overrides the toast copy. */
  toastOnError?: BrowserToastOnError;
  /** Explicit operation name for error context (derived for GraphQL). */
  operation?: string;
}

export type BrowserGraphQLOptions = Omit<
  BrowserClientRequestOptions,
  "method" | "body" | "query"
>;

function defaultBrowserClientErrorHandler(
  context: BrowserClientErrorContext,
  error: BrowserClientError,
): void {
  console.error("[browserClient] request failed", {
    url: context.url,
    method: context.method,
    operation: context.operation,
    status: context.status,
    kind: context.kind,
    message: error.message,
  });
}

let errorHandler: BrowserClientErrorHandler =
  defaultBrowserClientErrorHandler;

/**
 * Install a global tracker hook for failed browser requests. Pass `null` to
 * restore the default structured `console.error` handler.
 */
export function setBrowserClientErrorHandler(
  handler?: BrowserClientErrorHandler | null,
): void {
  errorHandler = handler ?? defaultBrowserClientErrorHandler;
}

const reportedErrors = new WeakSet<object>();

function nonEmptyString(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
}

function errorMessageFromPayload(payload: unknown): string | undefined {
  if (!payload || typeof payload !== "object") return undefined;
  const record = payload as Record<string, unknown>;
  const direct = nonEmptyString(record.error);
  if (direct) return direct;
  if (Array.isArray(record.errors) && record.errors.length > 0) {
    const first = record.errors[0];
    if (first && typeof first === "object") {
      const message = nonEmptyString((first as Record<string, unknown>).message);
      if (message) return message;
    } else {
      const message = nonEmptyString(first);
      if (message) return message;
    }
  }
  return nonEmptyString(record.message);
}

function codeFromPayload(payload: unknown): string | undefined {
  if (!payload || typeof payload !== "object") return undefined;
  const record = payload as Record<string, unknown>;
  const direct = nonEmptyString(record.code);
  if (direct) return direct;
  if (Array.isArray(record.errors) && record.errors.length > 0) {
    const first = record.errors[0];
    if (first && typeof first === "object") {
      const extensions = (first as Record<string, unknown>).extensions;
      if (extensions && typeof extensions === "object") {
        return nonEmptyString((extensions as Record<string, unknown>).code);
      }
    }
  }
  return undefined;
}

function showErrorToast(
  error: BrowserClientError,
  toastOnError: BrowserToastOnError | undefined,
): void {
  if (toastOnError === false) return;
  if (typeof toastOnError === "string") {
    const message = toastOnError.trim();
    if (message) {
      toast.error(message);
      return;
    }
  }
  if (toastOnError && typeof toastOnError === "object") {
    const customTitle = toastOnError.title?.trim();
    const title = customTitle || error.message;
    const description =
      toastOnError.description?.trim() ||
      (customTitle && customTitle !== error.message ? error.message : undefined);
    toast.error(title, description);
    return;
  }
  toast.error(error.message);
}

function reportFailure(
  error: BrowserClientError,
  context: BrowserClientErrorContext,
  options: BrowserClientRequestOptions,
): void {
  if (options.silent) return;
  if (
    error.status !== undefined &&
    options.silentStatuses?.includes(error.status)
  ) {
    return;
  }
  if (reportedErrors.has(error)) return;
  reportedErrors.add(error);

  try {
    errorHandler(context, error);
  } catch {
    // A tracker failure must never mask the original request error.
  }
  showErrorToast(error, options.toastOnError);
}

function withQuery(url: string, query?: Record<string, unknown>): string {
  if (!query) return url;
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value === null || value === undefined) continue;
    if (Array.isArray(value)) {
      for (const item of value) {
        if (item === null || item === undefined) continue;
        params.append(key, String(item));
      }
    } else {
      params.set(key, String(value));
    }
  }
  const qs = params.toString();
  if (!qs) return url;
  return `${url}${url.includes("?") ? "&" : "?"}${qs}`;
}

function serializeBody(body: unknown): {
  body: BodyInit | undefined;
  json: boolean;
} {
  if (body === undefined || body === null) return { body: undefined, json: false };
  if (typeof body === "string") return { body, json: false };
  if (typeof FormData !== "undefined" && body instanceof FormData) {
    return { body, json: false };
  }
  if (typeof URLSearchParams !== "undefined" && body instanceof URLSearchParams) {
    return { body, json: false };
  }
  if (typeof Blob !== "undefined" && body instanceof Blob) {
    return { body, json: false };
  }
  if (
    typeof ArrayBuffer !== "undefined" &&
    (body instanceof ArrayBuffer || ArrayBuffer.isView(body))
  ) {
    return { body: body as unknown as BodyInit, json: false };
  }
  if (typeof ReadableStream !== "undefined" && body instanceof ReadableStream) {
    return { body: body as unknown as BodyInit, json: false };
  }
  if (typeof body === "object") {
    return { body: JSON.stringify(body), json: true };
  }
  return { body: String(body), json: false };
}

function createAbortError(): Error {
  const error = new Error("The operation was aborted.");
  error.name = "AbortError";
  return error;
}

function isAbortError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    (error as { name?: unknown }).name === "AbortError"
  );
}

function createRequestSignal(
  timeoutMs: number | undefined,
  external: AbortSignal | undefined,
): {
  signal?: AbortSignal;
  timedOut: () => boolean;
  cleanup: () => void;
} {
  const useTimeout = typeof timeoutMs === "number" && timeoutMs > 0;
  if (!useTimeout && !external) {
    return { signal: undefined, timedOut: () => false, cleanup: () => {} };
  }

  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let didTimeout = false;

  const onExternalAbort = () => {
    if (!controller.signal.aborted) controller.abort();
  };
  if (external) {
    if (external.aborted) controller.abort();
    else external.addEventListener("abort", onExternalAbort, { once: true });
  }
  if (useTimeout) {
    timer = setTimeout(() => {
      didTimeout = true;
      if (!controller.signal.aborted) controller.abort();
    }, timeoutMs);
  }

  return {
    signal: controller.signal,
    timedOut: () => didTimeout,
    cleanup: () => {
      if (timer !== undefined) clearTimeout(timer);
      external?.removeEventListener("abort", onExternalAbort);
    },
  };
}

interface GraphQLErrorLike {
  message?: unknown;
  extensions?: { code?: unknown } | null;
}

interface GraphQLResponse<T> {
  data?: T;
  errors?: GraphQLErrorLike[];
}

export function extractOperationName(query: string): string | undefined {
  const match = /(?:query|mutation|subscription)\s+([A-Za-z_][A-Za-z0-9_]*)/.exec(
    query || "",
  );
  return match?.[1];
}

async function requestImpl<T>(
  url: string,
  options: BrowserClientRequestOptions = {},
): Promise<T> {
  const method = (options.method || "GET").toUpperCase();
  const finalUrl = withQuery(url, options.query);
  const operation = options.operation;

  if (options.signal?.aborted) {
    throw createAbortError();
  }

  const headers = new Headers(options.headers);
  const serialized = serializeBody(options.body);
  if (serialized.json && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  const controllerInfo = createRequestSignal(options.timeoutMs, options.signal);
  const init: RequestInit = {
    method,
    headers,
    credentials: options.credentials ?? "same-origin",
  };
  if (serialized.body !== undefined) init.body = serialized.body;
  if (controllerInfo.signal) init.signal = controllerInfo.signal;
  if (options.cache !== undefined) init.cache = options.cache;
  if (options.keepalive !== undefined) init.keepalive = options.keepalive;

  const contextBase = { url: finalUrl, method, operation };
  const failTimeout = (cause?: unknown): never => {
    const error = new BrowserClientError({
      kind: "timeout",
      message: feedback("timeout"),
      url: finalUrl,
      operation,
      cause,
    });
    reportFailure(
      error,
      { ...contextBase, kind: "timeout" },
      options,
    );
    throw error;
  };

  try {
    let res: Response;
    try {
      res = await fetch(finalUrl, init);
    } catch (err) {
      if (controllerInfo.timedOut()) return failTimeout(err);
      if (options.signal?.aborted || isAbortError(err)) {
        throw options.signal?.aborted ? createAbortError() : err;
      }
      const error = new BrowserClientError({
        kind: "network",
        message: feedback("network"),
        url: finalUrl,
        operation,
        cause: err,
      });
      reportFailure(error, { ...contextBase, kind: "network" }, options);
      throw error;
    }

    const contentType = res.headers?.get?.("content-type") || "";
    const looksJson = /json/i.test(contentType);
    let payload: unknown;
    let parseFailed = false;
    let rawText: string | undefined;

    if (res.status === 204 || res.status === 205) {
      payload = undefined;
    } else {
      try {
        if (typeof res.text === "function") {
          rawText = await res.text();
        }
      } catch (err) {
        if (controllerInfo.timedOut()) return failTimeout(err);
        if (options.signal?.aborted || isAbortError(err)) {
          throw options.signal?.aborted ? createAbortError() : err;
        }
        rawText = undefined;
      }

      if (rawText === undefined) {
        // Minimal Response mocks may only expose `json()`.
        if (typeof res.json === "function") {
          try {
            payload = await res.json();
          } catch {
            if (res.ok) parseFailed = true;
          }
        }
      } else if (rawText.trim() === "") {
        payload = undefined;
      } else if (looksJson) {
        try {
          payload = JSON.parse(rawText);
        } catch {
          if (res.ok) parseFailed = true;
          else payload = rawText;
        }
      } else {
        try {
          payload = JSON.parse(rawText);
        } catch {
          payload = rawText;
        }
      }
    }

    if (!res.ok) {
      const message =
        errorMessageFromPayload(payload) ?? feedback("request", { status: res.status });
      const error = new BrowserClientError({
        kind: "http",
        message,
        url: finalUrl,
        status: res.status,
        code: codeFromPayload(payload),
        operation,
        payload,
      });
      reportFailure(
        error,
        { ...contextBase, status: res.status, kind: "http" },
        options,
      );
      throw error;
    }

    if (parseFailed) {
      const error = new BrowserClientError({
        kind: "parse",
        message: feedback("parse"),
        url: finalUrl,
        status: res.status,
        operation,
        payload: rawText,
      });
      reportFailure(
        error,
        { ...contextBase, status: res.status, kind: "parse" },
        options,
      );
      throw error;
    }

    return payload as T;
  } finally {
    controllerInfo.cleanup();
  }
}

const GRAPHQL_PROXY_URL = "/api/graphql-proxy";

async function graphqlImpl<T>(
  query: string,
  variables: Record<string, unknown> = {},
  options: BrowserGraphQLOptions = {},
): Promise<T> {
  const operation = options.operation ?? extractOperationName(query);
  const payload = await requestImpl<GraphQLResponse<T> | undefined>(
    GRAPHQL_PROXY_URL,
    {
      ...options,
      method: "POST",
      body: { query, variables },
      operation,
    },
  );

  if (payload && Array.isArray(payload.errors) && payload.errors.length > 0) {
    const first = payload.errors[0];
    const message = nonEmptyString(first?.message) ?? feedback("graphql");
    const error = new BrowserClientError({
      kind: "graphql",
      message,
      url: GRAPHQL_PROXY_URL,
      status: 200,
      code: nonEmptyString(first?.extensions?.code),
      operation,
      payload,
    });
    reportFailure(
      error,
      { url: GRAPHQL_PROXY_URL, method: "POST", operation, status: 200, kind: "graphql" },
      { ...options, operation },
    );
    throw error;
  }

  return payload?.data as T;
}

export const browserClient = {
  request: requestImpl,
  graphql: graphqlImpl,
};

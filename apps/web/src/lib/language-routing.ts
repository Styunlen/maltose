import { isUiLang, type UiLang } from "@maltose/shared";

// .html is significant: both individual posts and moments use this suffix.
export function isLanguagePage(path: string): boolean {
  return !/^\/(?:\/|@|api(?:\/|$)|_astro(?:\/|$)|_image(?:\/|$)|_server-islands(?:\/|$)|wp-admin(?:\/|$)|wp-json(?:\/|$)|wp-content(?:\/|$)|auth\/callback(?:\/|$))/i.test(path)
    && !/\.(?!html?$)[a-z0-9_-]+$/i.test(path);
}

export function resolveLanguage(url: URL, cookie: unknown, method: string) {
  const page = (method === "GET" || method === "HEAD") && isLanguagePage(url.pathname);
  const explicit = page ? url.searchParams.get("lang") : null;
  const lang: UiLang = isUiLang(explicit) ? explicit : page && cookie === "en" ? "en" : "zh";
  const redirect = lang === "en" && !isUiLang(explicit);
  return {
    page,
    lang,
    redirect,
    remember: method === "GET" && isUiLang(explicit) && explicit !== cookie,
    privateResponse: lang === "en" || isUiLang(explicit),
  };
}

export function languageUrl(current: URL, lang: UiLang): URL {
  const url = new URL(current);
  if (lang === "en") url.searchParams.set("lang", lang);
  else url.searchParams.delete("lang");
  return url;
}

/** Only decorate same-site page links, never opaque tokens, API or media URLs. */
export function pageHref(href: string, lang: UiLang, origin: string): string {
  if (lang !== "en" || !href || !/^(?:\/(?!\/)|https?:\/\/)/i.test(href)) return href;
  let url: URL;
  try {
    url = new URL(href, origin);
  } catch {
    return href;
  }
  if (url.origin !== origin || !isLanguagePage(url.pathname) || url.searchParams.has("lang")) return href;
  const hash = href.indexOf("#");
  const page = hash === -1 ? href : href.slice(0, hash);
  return `${page}${page.includes("?") ? "&" : "?"}lang=en${hash === -1 ? "" : href.slice(hash)}`;
}

export function privateLanguageResponse(response: Response): Response {
  const headers = new Headers(response.headers);
  headers.set("Cache-Control", "private, no-store");
  const vary = headers.get("Vary")?.split(",").map((value) => value.trim().toLowerCase());
  if (!vary?.includes("*") && !vary?.includes("cookie")) headers.append("Vary", "Cookie");
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

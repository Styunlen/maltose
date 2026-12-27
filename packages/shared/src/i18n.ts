export type UiLang = "zh" | "en";
export type Messages = Readonly<Record<string, readonly [zh: string, en: string]>>;
export type TranslationVars = Readonly<Record<string, string | number>>;

/** Bind keys at definition time, but resolve the language at render time. */
export function createI18n<const M extends Messages>(
  messages: M,
  getLang: () => UiLang = () => "zh",
) {
  return (key: keyof M & string, vars?: TranslationVars, lang = getLang()): string => {
    const pair = messages[key];
    const text = (lang === "en" && pair?.[1]) || pair?.[0] || key;
    if (!vars) return text;
    return text.replace(/\{(\w+)\}/g, (token, name: string) =>
      Object.prototype.hasOwnProperty.call(vars, name) ? String(vars[name]) : token,
    );
  };
}

export const LANGUAGE_COOKIE = "maltose_lang";
export const LANGUAGE_MAX_AGE = 365 * 24 * 60 * 60;

export function isUiLang(value: unknown): value is UiLang {
  return value === "zh" || value === "en";
}

export function readLanguageCookie(cookies: string): UiLang | undefined {
  const value = cookies.split(";").map((part) => part.trim())
    .find((part) => part.startsWith(`${LANGUAGE_COOKIE}=`))
    ?.slice(LANGUAGE_COOKIE.length + 1);
  return isUiLang(value) ? value : undefined;
}

/** No Domain attribute: the staging site must not change production preferences. */
export function languageCookie(lang: UiLang, secure: boolean): string {
  return `${LANGUAGE_COOKIE}=${lang}; Path=/; Max-Age=${LANGUAGE_MAX_AGE}; SameSite=Lax${secure ? "; Secure" : ""}`;
}

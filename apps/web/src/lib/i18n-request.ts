import { AsyncLocalStorage } from "node:async_hooks";
import type { UiLang } from "@maltose/shared";

/** Shared by Astro and its independently rendered React islands, never by visitors. */
export const languageRequest = new AsyncLocalStorage<{ lang: UiLang; origin: string }>();

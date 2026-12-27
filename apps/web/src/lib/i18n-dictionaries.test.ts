import { describe, expect, it, vi } from "vitest";
import type { Messages, UiLang } from "@maltose/shared";

// Collect the actual dictionaries passed to the runtime. Feature modules can
// keep the source data private and export only their typed translate function.
const catalogs = vi.hoisted(() => new Set<Messages>());
vi.mock("@maltose/shared", async (load) => {
  const shared = await load<typeof import("@maltose/shared")>();
  return {
    ...shared,
    createI18n: (messages: Messages, getLang?: () => UiLang) => {
      catalogs.add(messages);
      return shared.createI18n(messages, getLang);
    },
  };
});

const dictionaries = import.meta.glob([
  "./i18n.ts",
  "./i18n/**/*.ts",
  "!./i18n/**/*.test.ts",
  "../../../admin/src/lib/*i18n*.ts",
  "../../../admin/src/lib/i18n/**/*.ts",
  "!../../../admin/src/lib/*.test.ts",
  "!../../../admin/src/lib/i18n/**/*.test.ts",
]);

function fields(text: string) {
  return [...text.matchAll(/\{(\w+)\}/g)].map((match) => match[1]).sort();
}

describe("Maltose UI dictionaries", () => {
  it("pairs Chinese and English values with the same replacement fields", async () => {
    for (const load of Object.values(dictionaries)) await load();
    const errors: string[] = [];
    const keys = new Set<string>();
    for (const catalog of catalogs) {
      for (const [key, pair] of Object.entries(catalog)) {
        keys.add(key);
        if (pair.length !== 2 || pair.some((text) => !text.trim())) {
          errors.push(`${key}: missing translation`);
        } else if (fields(pair[0]).join() !== fields(pair[1]).join()) {
          errors.push(`${key}: ${fields(pair[0])} → ${fields(pair[1])}`);
        }
      }
    }
    expect(keys.has("common.close")).toBe(true);
    expect(keys.has("nav.general")).toBe(true);
    expect(errors).toEqual([]);
  });
});

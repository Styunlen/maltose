import {
  type DecorationConfig,
  type DecorationField,
  type DecorationManifest,
  type DecorationPackConfig,
  type DecorationPackManifest,
  type DecorationSettings,
  type StoredDecorationConfig,
} from "./types";
import manifestJson from "./packs.json";

export const DECORATION_MANIFEST = manifestJson as DecorationManifest;

export function listDecorationPacks(
  manifest: DecorationManifest = DECORATION_MANIFEST,
): DecorationPackManifest[] {
  return manifest.packs;
}

export function findDecorationPack(
  id: string,
  manifest: DecorationManifest = DECORATION_MANIFEST,
): DecorationPackManifest | null {
  return manifest.packs.find((pack) => pack.id === id) ?? null;
}

export function defaultSettingsForPack(
  pack: DecorationPackManifest,
): DecorationSettings {
  const settings: DecorationSettings = {};
  for (const field of pack.fields) {
    settings[field.key] = field.default;
  }
  return settings;
}

export function normalizeSettingValue(
  field: DecorationField,
  raw: unknown,
  strict = false,
): { value: boolean | string | number; error?: string } {
  switch (field.type) {
    case "toggle":
      if (typeof raw === "boolean") return { value: raw };
      if (!strict && raw === 1) return { value: true };
      if (!strict && raw === 0) return { value: false };
      if (!strict && raw === undefined) return { value: field.default };
      return { value: field.default, error: `${field.label}必须是开关值` };
    case "select":
      if (typeof raw === "string" && field.options.some((o) => o.value === raw)) {
        return { value: raw };
      }
      if (!strict && raw === undefined) return { value: field.default };
      return { value: field.default, error: `${field.label}选项无效` };
    case "range": {
      const rawNumber = typeof raw === "number" ? raw : Number(raw);
      if (!Number.isFinite(rawNumber)) {
        if (!strict && raw === undefined) return { value: field.default };
        return { value: field.default, error: `${field.label}必须是数字` };
      }
      const rounded = Math.round(rawNumber);
      if (rounded < field.min || rounded > field.max) {
        return {
          value: field.default,
          error: `${field.label}必须在 ${field.min}–${field.max} 之间`,
        };
      }
      return { value: rounded };
    }
  }
}

export function normalizePackSettings(
  pack: DecorationPackManifest,
  raw: unknown,
  strict = false,
): { settings: DecorationSettings; errors: string[] } {
  const source =
    raw && typeof raw === "object" && !Array.isArray(raw)
      ? (raw as Record<string, unknown>)
      : {};
  const settings: DecorationSettings = {};
  const errors: string[] = [];
  for (const field of pack.fields) {
    const result = normalizeSettingValue(field, source[field.key], strict);
    settings[field.key] = result.value;
    if (result.error) errors.push(result.error);
  }
  return { settings, errors };
}

export function defaultPackConfig(pack: DecorationPackManifest): DecorationPackConfig {
  return {
    id: pack.id,
    autoEnabled: false,
    settings: defaultSettingsForPack(pack),
    rules: [],
  };
}

export function defaultDecorationConfig(
  manifest: DecorationManifest = DECORATION_MANIFEST,
): DecorationConfig {
  return {
    schemaVersion: 1,
    mode: "off",
    manualPackId: null,
    manualSince: null,
    packs: manifest.packs.map(defaultPackConfig),
  };
}

export function defaultStoredDecorationConfig(
  manifest: DecorationManifest = DECORATION_MANIFEST,
): StoredDecorationConfig {
  return {
    ...defaultDecorationConfig(manifest),
    revision: 0,
    updatedAt: 0,
  };
}

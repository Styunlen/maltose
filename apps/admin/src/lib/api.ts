// Typed bridge between the admin app and the WP REST controller
// (wordpress-theme/includes/class-rest-controller.php, ADR-0044).
import type {
  DecorationConfig,
  DecorationEnvironment,
  DecorationManifest,
  DecorationTimezone,
} from "@maltose/core/decorations";
import { translateAdmin } from "./i18n";

export interface MaltoseSettings {
  secret_key: string;
  sign_expire: number;
  debug_mode: 0 | 1;
  preview_enabled: 0 | 1;
  preview_delay: number;
  preview_excerpt_len: number;
  preview_wpm: number;
  preview_cache_ttl: number;
  preview_recent: number;
  site_birthday: string;
  social_links: SocialLink[];
  owner_user_ids: number[];
  friends_page_url: string;
  about_page_url: string;
  nav_menu: string;
  nav_menus: { id: number; name: string }[];
  html_cache_mode: "swr" | "no-cache";
  html_cache_max_age: number;
  html_cache_swr: number;
  comment_history_public: 0 | 1;
  comment_group_title: string;
  comment_group_join_copy: string;
  comment_group_join_label: string;
  thread_comments_depth: number;
  comment_group_title_presets: string[];
}

export interface SocialLink {
  key?: string;
  label: string;
  url: string;
  iconType: "url" | "iconify";
  icon: string;
}

export interface WpUser {
  id: number;
  name: string;
}

export interface CustomizationSettings {
  head_html: string;
  footer_copyright: string;
  footer_start_year: string;
  footer_html: string;
  can_unfiltered_html: boolean;
  customize_url: string;
}

export interface DecorationAdminPayload {
  ok?: boolean;
  unchanged?: boolean;
  environment: DecorationEnvironment;
  config: DecorationConfig & { revision?: number; updatedAt?: number };
  revision: number;
  updatedAt: number;
  timezone: DecorationTimezone;
  serverNow: number;
  fingerprint: string;
  previewUrls: Record<DecorationEnvironment, string>;
  manifest: DecorationManifest;
}

export interface DecorationPreviewResult {
  ok: boolean;
  token: string;
  env: DecorationEnvironment;
  expiresAt: number;
}

export interface AdminBootConfig {
  restUrl: string;
  nonce: string;
  userName: string;
}

declare global {
  interface Window {
    MaltoseAdminConfig: AdminBootConfig;
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${window.MaltoseAdminConfig.restUrl}${path}`, {
    credentials: "same-origin",
    ...init,
    headers: {
      "Content-Type": "application/json",
      "X-WP-Nonce": window.MaltoseAdminConfig.nonce,
      ...(init?.headers || {}),
    },
  });
  if (res.status === 403) {
    throw new Error(translateAdmin("error.sessionExpired"));
  }
  if (!res.ok) {
    let message = `${translateAdmin("error.requestFailed")} (HTTP ${res.status})`;
    try {
      const body = (await res.json()) as { message?: string };
      if (body.message) message = body.message;
    } catch {
      // keep the fallback message
    }
    throw new Error(message);
  }
  return (await res.json()) as T;
}


export type HeadOwner = "plugin" | "astro";
export type ContentFilterStatus = "supported" | "planned" | "unsupported" | "ignored" | "stale";

export interface DocumentPolicy {
  head: {
    default: HeadOwner;
    overrides: Record<string, HeadOwner>;
  };
  contentFilters: {
    documentLevel: Record<
      string,
      { status: ContentFilterStatus; component?: string; issue?: string }
    >;
  };
  cache: { ttl: number };
  repoUrl: string;
}

export interface ContentFilterItem {
  id: string;
  callback: string;
  source: {
    type: "core" | "theme" | "plugin" | "unknown";
    slug?: string;
    name?: string;
    version?: string;
  };
  priority: number;
  acceptedArgs: number;
  classification: "per_block" | "document_level" | "ignored";
  status: ContentFilterStatus;
  component: string | null;
  issue: string | null;
}

export interface DocumentPolicyPayload {
  versions: {
    wp: string;
    theme: { name: string; version: string };
    plugins: { file: string; name: string; version: string }[];
    pluginsHash: string;
    cacheVersion: string;
    policyVersion: number;
    saltSource: string;
  };
  policy: DocumentPolicy;
  contentFilters: ContentFilterItem[];
  cache: { ttl: number; policyVersion: number };
}

export interface ReactionLegacyPreview {
  applied: boolean;
  table_ready: boolean;
  comments: { objects: number; total_weight: number };
  moments: { objects: number; total_weight: number };
  total_weight: number;
}

export const adminApi = {
  getSettings: () =>
    request<{ options: MaltoseSettings; users: WpUser[] }>("/settings"),
  saveSettings: (options: Partial<MaltoseSettings>) =>
    request<{ options: MaltoseSettings }>("/settings", {
      method: "PUT",
      body: JSON.stringify(options),
    }),
  getDecorations: (env: DecorationEnvironment) =>
    request<DecorationAdminPayload>(`/decorations/${env}`),
  saveDecorations: (env: DecorationEnvironment, config: DecorationConfig) =>
    request<DecorationAdminPayload>(`/decorations/${env}`, {
      method: "PUT",
      body: JSON.stringify({ config }),
    }),
  saveDecorationPreview: (
    env: DecorationEnvironment,
    token: string,
    config: DecorationConfig,
  ) =>
    request<DecorationPreviewResult>("/decorations/preview", {
      method: "POST",
      body: JSON.stringify({ env, token, config }),
    }),
  deleteDecorationPreview: (token: string) =>
    request<{ ok: boolean }>("/decorations/preview", {
      method: "DELETE",
      body: JSON.stringify({ token }),
    }),
  getCustomization: () => request<CustomizationSettings>("/customization"),
  saveCustomization: (
    payload: Partial<
      Pick<
        CustomizationSettings,
        "head_html" | "footer_copyright" | "footer_start_year" | "footer_html"
      >
    >,
  ) =>
    request<CustomizationSettings>("/customization", {
      method: "PUT",
      body: JSON.stringify(payload),
    }),
  listAnnouncements: () =>
    request<{ items: AnnouncementItem[] }>("/announcements"),
  createAnnouncement: (payload: AnnouncementPayload) =>
    request<AnnouncementItem>("/announcements", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  updateAnnouncement: (id: number, payload: AnnouncementPayload) =>
    request<AnnouncementItem>(`/announcements/${id}`, {
      method: "PUT",
      body: JSON.stringify(payload),
    }),
  deleteAnnouncement: (id: number) =>
    request<{ deleted: boolean; id: number }>(`/announcements/${id}`, {
      method: "DELETE",
    }),
  dataOverview: () =>
    request<{
      items: DataItem[];
      preview: DataPreviewRow[];
      otpUsers: OtpUser[];
      exportables: ExportableItem[];
    }>("/data/overview"),
  dataExport: (categories?: string[]) => {
    const params = new URLSearchParams();
    categories?.forEach((key) => params.append("categories[]", key));
    const query = params.toString();
    return request<ExportBundle>(`/data/export${query ? `?${query}` : ""}`);
  },
  dataImport: (payload: unknown, mode: "restore" | "migrate") =>
    request<{ report: unknown }>("/data/import", {
      method: "POST",
      body: JSON.stringify({ payload, mode }),
    }),
  dataCleanup: (categories?: string[]) =>
    request<{ deleted: Record<string, number> }>("/data/cleanup", {
      method: "POST",
      body: JSON.stringify({ categories: categories ?? null }),
    }),
  dataMigrateClientIds: () =>
    request<{ total: number; updated: number }>("/data/migrate-clientids", {
      method: "POST",
    }),
  uninstallOverview: () =>
    request<{
      items: DataItem[];
      preview: DataPreviewRow[];
      otpUsers: OtpUser[];
    }>("/uninstall"),
  runUninstall: (
    mode: "export_clean" | "export_keep" | "clean" | "keep",
    categories?: string[],
  ) =>
    request<{
      mode: string;
      deleted: Record<string, number>;
      export: ExportBundle | null;
    }>("/uninstall", {
      method: "POST",
      body: JSON.stringify({ mode, categories: categories ?? null }),
    }),
  orphanComments: () => request<{ items: OrphanCommentItem[] }>("/orphans"),
  testCommentsStatus: () => request<TestCommentStatus>("/test-comments"),
  testCommentsGenerate: (payload: {
    count: number;
    nested: boolean;
    depth: number;
    /** Batched generation: top-level offset for this request. */
    offset?: number;
    /** Batched generation: top-level comments created in this request. */
    batch?: number;
    /** Last batch: touch the deep tail so it stays the newest comment. */
    final?: boolean;
    latestReplyId?: number;
  }) =>
    request<TestCommentResult>("/test-comments/generate", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  testCommentsCleanup: (options?: { deletePage?: boolean }) =>
    request<TestCommentCleanup>("/test-comments/cleanup", {
      method: "POST",
      body: JSON.stringify({ deletePage: options?.deletePage === true }),
    }),
  migrationsStatus: () => request<MigrationStatus>("/migrations"),
  migrationsRun: (key: string) =>
    request<MigrationResult>("/migrations/run", {
      method: "POST",
      body: JSON.stringify({ key }),
    }),
  documentPolicy: () => request<DocumentPolicyPayload>("/document-policy"),
  saveDocumentPolicy: (policy: DocumentPolicy) =>
    request<DocumentPolicyPayload>("/document-policy", {
      method: "POST",
      body: JSON.stringify({ policy }),
    }),
  rescanDocumentPolicy: () =>
    request<DocumentPolicyPayload>("/document-policy/rescan", { method: "POST" }),
  purgeDocumentCache: () =>
    request<DocumentPolicyPayload>("/document-policy/purge-cache", {
      method: "POST",
    }),
  reactionLegacyPreview: () =>
    request<ReactionLegacyPreview>("/reactions/legacy-preview"),
  reactionLegacyMigrate: () =>
    request<{
      applied: boolean;
      already: boolean;
      result: unknown;
      preview: ReactionLegacyPreview;
    }>("/reactions/legacy-migrate", { method: "POST" }),
  listReactionPacks: () =>
    request<{ packs: ReactionEmojiPack[] }>("/reaction-packs"),
  createReactionPack: (payload: ReactionPackPayload) =>
    request<{ pack: ReactionEmojiPack }>("/reaction-packs", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  updateReactionPack: (id: number, payload: Partial<ReactionPackPayload>) =>
    request<{ pack: ReactionEmojiPack }>(`/reaction-packs/${id}`, {
      method: "PUT",
      body: JSON.stringify(payload),
    }),
  deleteReactionPack: (id: number) =>
    request<{ ok: boolean }>(`/reaction-packs/${id}`, { method: "DELETE" }),
  createReactionEmoji: (packId: number, payload: ReactionEmojiPayload) =>
    request<{ emoji: ReactionPackEmoji }>(`/reaction-packs/${packId}/emojis`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  updateReactionEmoji: (
    id: number,
    payload: Partial<ReactionEmojiPayload>,
  ) =>
    request<{ emoji: ReactionPackEmoji }>(`/reaction-emojis/${id}`, {
      method: "PUT",
      body: JSON.stringify(payload),
    }),
  deleteReactionEmoji: (id: number) =>
    request<{ ok: boolean }>(`/reaction-emojis/${id}`, { method: "DELETE" }),
};

export interface ReactionPackEmoji {
  id: number;
  packId: number;
  packName: string;
  key: string;
  emojiKey: string;
  name: string;
  keywords: string;
  attachmentId: number;
  url: string;
  originalUrl: string;
  enabled: boolean;
  sortOrder: number;
}

export interface ReactionEmojiPack {
  id: number;
  name: string;
  enabled: boolean;
  sortOrder: number;
  pickerScale?: number;
  pickerSizePx?: number | null;
  emojis: ReactionPackEmoji[];
}

export interface ReactionPackPayload {
  name?: string;
  enabled?: boolean;
  sortOrder?: number;
  pickerScale?: number;
  pickerSizePx?: number | null;
}

export interface ReactionEmojiPayload {
  name?: string;
  keywords?: string;
  attachmentId?: number;
  customId?: string;
  enabled?: boolean;
  sortOrder?: number;
  packId?: number;
}

export interface AnnouncementItem {
  id: number;
  date: string;
  modified: string;
  content: string;
  sticky: boolean;
  status: "publish" | "draft";
}

export interface AnnouncementPayload {
  content: string;
  sticky: boolean;
  status: "publish" | "draft";
}

export interface DataPreviewRow {
  key: string;
  label: string;
  cleanup: "clean" | "ask" | "keep";
  count: number;
}

export interface ExportableItem {
  key: string;
  label: string;
  medium: string;
}

export interface DataItem {
  key: string;
  label: string;
  medium: string;
  cleanup: "clean" | "ask" | "keep";
  exportable: boolean;
  count: number;
}

export interface OtpUser {
  id: number;
  login: string;
  email: string;
  created: string;
}

export interface ExportBundle {
  filename: string;
  payload: unknown;
}

export interface OrphanCommentItem {
  commentId: number;
  author: string;
  authorEmail: string;
  clientId: string;
  snippet: string;
  content: string;
  date: string;
  link: string;
}

export interface TestCommentStatus {
  pageId: number;
  pageUrl: string | null;
  hasPage: boolean;
  commentCount: number;
}

export interface TestCommentResult {
  pageId: number;
  /** Top-level comments created. */
  created: number;
  /** All nested replies (chains + sibling + latest). */
  nested: number;
  latestReplyTarget: number;
  /** Deepest comment level (top-level comment = 1). */
  maxDepth: number;
  /** Deep tail returned by the batch containing comment #5. */
  latestReplyId?: number;
}

export interface TestCommentCleanup {
  comments: number;
  page: boolean;
}

export interface MigrationItem {
  key: string;
  label: string;
  version: number;
  description: string;
  applied: boolean;
  appliedAt: string | null;
  ok: boolean | null;
  result: unknown;
}

export interface MigrationStatus {
  schemaVersion: number;
  items: MigrationItem[];
}

export interface MigrationResult {
  key: string;
  label: string;
  applied: boolean;
  already: boolean;
  appliedAt: string | null;
  ok: boolean | null;
  result: unknown;
}

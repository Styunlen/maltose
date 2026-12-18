import { browserClient } from "@/api/web/client";

export interface PreviewConfigResponse {
  enabled?: boolean;
  delay?: number;
  excerptLen?: number;
  wpm?: number;
  cacheTtl?: number;
  recent?: number;
}

export interface PreviewResponse {
  title?: string;
  uri?: string;
  excerpt?: string;
  words?: number;
  readingMinutes?: number;
  recent?: Array<{ title: string; uri: string }>;
  [key: string]: unknown;
}

/** Link-hover enhancement probe; failures fall back to defaults silently. */
export async function fetchPreviewConfig(): Promise<PreviewConfigResponse | null> {
  try {
    return await browserClient.request<PreviewConfigResponse>(
      "/api/preview-config",
      { silent: true },
    );
  } catch {
    return null;
  }
}

export async function fetchPreview(uri: string): Promise<PreviewResponse> {
  return browserClient.request<PreviewResponse>("/api/preview", {
    query: { uri },
    silent: true,
  });
}

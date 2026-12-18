import { browserClient } from "@/api/web/client";

export interface HomeSidebarResponse {
  posts?: any[];
  tags?: any[];
  categories?: any[];
  comments?: any[];
  archivePosts?: any[];
  totalPosts?: number;
  totalComments?: number;
  partial?: boolean;
  error?: string;
}

/** Full homepage sidebar upgrade; background request keeps failures quiet. */
export async function fetchHomeSidebar(): Promise<HomeSidebarResponse | null> {
  try {
    return await browserClient.request<HomeSidebarResponse>(
      "/api/home-sidebar",
      { toastOnError: false },
    );
  } catch {
    return null;
  }
}

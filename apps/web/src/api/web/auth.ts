import { browserClient, type BrowserClientRequestOptions } from "@/api/web/client";

export interface AuthUser {
  sub: string;
  email?: string;
  name?: string;
  preferred_username?: string;
}

export interface AuthMeResponse {
  authenticated?: boolean;
  user?: AuthUser | null;
  authError?: string;
  authHint?: string;
}

export interface OtpSendResponse {
  ok?: boolean;
  expiresIn?: number;
  error?: string;
  retryAfter?: number;
}

export interface OtpVerifyResponse {
  ok?: boolean;
  needsProfile?: boolean;
  user?: unknown;
  error?: string;
}

export interface PasswordLoginResponse {
  ok?: boolean;
  user?: unknown;
  error?: string;
}

export interface UserProfileUser {
  databaseId?: number;
  username?: string;
  name?: string;
  url?: string;
  description?: string;
  maltoseLastLogin?: string;
}

export interface UserProfileResponse {
  ok?: boolean;
  user?: UserProfileUser;
  error?: string;
}

export interface WpStatusResponse {
  connected?: boolean;
  expired?: boolean;
  canRefresh?: boolean;
  userName?: string;
}

export interface UserCommentsParams {
  after?: string;
  search?: string;
  dateFrom?: string;
  dateTo?: string;
  first?: number;
}

export interface UserCommentNode {
  id: string;
  databaseId: number;
  content: string;
  date: string;
  dateGmt?: string | null;
  status: string;
  commentedOn?: {
    node?: { databaseId?: number; title?: string; uri?: string };
  };
}

export interface UserCommentsResponse {
  user: { id: number; name: string; email: string };
  comments: UserCommentNode[];
  hasNextPage: boolean;
  endCursor: string | null;
  error?: string;
}

const AUTH_BASE = "/api/auth";

export function authLoginUrl(redirect: string): string {
  return `${AUTH_BASE}/login?redirect=${encodeURIComponent(redirect)}`;
}

export function authRegisterUrl(redirect: string): string {
  return `${AUTH_BASE}/register?redirect=${encodeURIComponent(redirect)}`;
}

export function authLogoutUrl(): string {
  return `${AUTH_BASE}/logout`;
}

export function authWpInitUrl(returnTo: string): string {
  return `${AUTH_BASE}/wp-init?returnTo=${encodeURIComponent(returnTo)}`;
}

/** Session probe used on every page; expected unauthenticated/401 states stay silent. */
export async function fetchAuthMe(
  options: BrowserClientRequestOptions = {},
): Promise<AuthMeResponse> {
  return browserClient.request<AuthMeResponse>(`${AUTH_BASE}/me`, {
    silent: true,
    ...options,
  });
}

export async function sendEmailOtp(email: string) {
  return browserClient.request<OtpSendResponse>(`${AUTH_BASE}/otp-send`, {
    method: "POST",
    body: { email },
    toastOnError: false,
  });
}

export async function verifyEmailOtp(email: string, code: string) {
  return browserClient.request<OtpVerifyResponse>(`${AUTH_BASE}/otp-verify`, {
    method: "POST",
    body: { email, code },
    toastOnError: false,
  });
}

export async function loginWithPassword(username: string, password: string) {
  return browserClient.request<PasswordLoginResponse>(`${AUTH_BASE}/password`, {
    method: "POST",
    body: { username, password },
    toastOnError: false,
  });
}

export async function fetchWpStatus(): Promise<WpStatusResponse> {
  return browserClient.request<WpStatusResponse>(`${AUTH_BASE}/wp-status`, {
    silent: true,
  });
}

export async function fetchUserProfile(): Promise<UserProfileResponse> {
  return browserClient.request<UserProfileResponse>("/api/user/profile", {
    silent: true,
  });
}

export async function saveUserProfile(input: {
  username?: string;
  displayName: string;
  websiteUrl?: string | null;
  description?: string | null;
}): Promise<UserProfileResponse> {
  return browserClient.request<UserProfileResponse>("/api/user/profile", {
    method: "POST",
    body: input,
    toastOnError: false,
  });
}

export async function fetchUserComments(
  params: UserCommentsParams = {},
): Promise<UserCommentsResponse> {
  return browserClient.request<UserCommentsResponse>("/api/user/comments", {
    query: {
      first: params.first ?? 100,
      after: params.after,
      search: params.search,
      dateFrom: params.dateFrom,
      dateTo: params.dateTo,
    },
    toastOnError: false,
  });
}

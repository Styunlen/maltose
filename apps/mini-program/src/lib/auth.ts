import { graphqlRequest } from "./graphql";

const STORAGE_KEY = "maltose.auth.v1";

export interface AuthUser {
  databaseId: number;
  name: string;
  email: string;
}

export interface AuthSession {
  authToken: string;
  refreshToken?: string;
  user?: AuthUser;
}

interface SendOtpResult {
  sendEmailOtp: { sent: boolean; expiresIn?: number; error?: string } | null;
}

interface VerifyOtpResult {
  verifyEmailOtp: {
    authToken?: string | null;
    refreshToken?: string | null;
    user?: AuthUser | null;
    needsProfile?: boolean;
    error?: string;
    debugError?: string;
  } | null;
}

interface RefreshResult {
  refreshToken?: { authToken?: string | null } | null;
}

export function loadAuth(): AuthSession | null {
  try {
    const raw = uni.getStorageSync(STORAGE_KEY);
    if (!raw) return null;
    return typeof raw === "string" ? (JSON.parse(raw) as AuthSession) : (raw as AuthSession);
  } catch {
    return null;
  }
}

export function saveAuth(session: AuthSession): void {
  uni.setStorageSync(STORAGE_KEY, JSON.stringify(session));
}

export function clearAuth(): void {
  uni.removeStorageSync(STORAGE_KEY);
}

export function authHeader(): Record<string, string> {
  const session = loadAuth();
  return session?.authToken ? { Authorization: `Bearer ${session.authToken}` } : {};
}

export async function sendOtp(email: string): Promise<{ expiresIn?: number }> {
  const data = await graphqlRequest<SendOtpResult>(
    `mutation SendEmailOtp($email: String!) {
      sendEmailOtp(input: { email: $email }) {
        sent
        expiresIn
        error
      }
    }`,
    { email: email.trim().toLowerCase() },
  );
  const result = data.sendEmailOtp;
  if (!result?.sent) {
    throw new Error(result?.error || "验证码发送失败");
  }
  return { expiresIn: result.expiresIn };
}

export async function verifyOtp(email: string, code: string): Promise<AuthSession> {
  const data = await graphqlRequest<VerifyOtpResult>(
    `mutation VerifyEmailOtp($email: String!, $code: String!) {
      verifyEmailOtp(input: { email: $email, code: $code }) {
        authToken
        refreshToken
        user { databaseId name email }
        needsProfile
        error
        debugError
      }
    }`,
    { email: email.trim().toLowerCase(), code: code.trim() },
  );
  const result = data.verifyEmailOtp;
  if (!result?.authToken || result.error) {
    const diagnostic = result?.debugError ? ` [${result.debugError}]` : "";
    throw new Error(`${result?.error || "验证失败，请重试"}${diagnostic}`);
  }
  const session: AuthSession = {
    authToken: result.authToken,
    refreshToken: result.refreshToken || undefined,
    user: result.user || undefined,
  };
  saveAuth(session);
  return session;
}

export async function refreshAuth(): Promise<AuthSession | null> {
  const current = loadAuth();
  if (!current?.refreshToken) return null;

  const data = await graphqlRequest<RefreshResult>(
    `mutation RefreshAuthToken($input: RefreshTokenInput!) {
      refreshToken(input: $input) { authToken }
    }`,
    { input: { refreshToken: current.refreshToken } },
  );
  const token = data.refreshToken?.authToken;
  if (!token) {
    clearAuth();
    return null;
  }
  const next: AuthSession = { ...current, authToken: token };
  saveAuth(next);
  return next;
}

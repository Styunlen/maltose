import { createHash, randomBytes } from "node:crypto";

export const VISITOR_COOKIE = "maltose_vid";

export function generateVisitorToken(): string {
  return randomBytes(32).toString("base64url");
}

/** Stable privacy-preserving actor key for a visitor cookie value. */
export function visitorActorFromToken(token: string): string {
  return `v:${createHash("sha256").update(token).digest("hex")}`;
}

export const VISITOR_COOKIE_OPTIONS = {
  path: "/",
  httpOnly: true,
  sameSite: "lax" as const,
  maxAge: 60 * 60 * 24 * 365,
  secure: import.meta.env.PROD,
};

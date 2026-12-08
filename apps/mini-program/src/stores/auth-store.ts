import { atom } from "nanostores";
import { loadAuth, type AuthSession } from "@/lib/auth";

export const authStore = atom<AuthSession | null>(loadAuth());

export function setAuthStore(session: AuthSession): void {
  authStore.set(session);
}

export function clearAuthStore(): void {
  authStore.set(null);
}

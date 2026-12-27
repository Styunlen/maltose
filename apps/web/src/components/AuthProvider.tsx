"use client";

import * as React from "react";
import {
  authLogoutUrl,
  authRegisterUrl,
  fetchAuthMe,
} from "@/api/web/auth";
import { localizedHref } from "@/lib/i18n";

interface AuthUser {
  sub: string;
  email?: string;
  name?: string;
  preferred_username?: string;
}

interface AuthState {
  user: AuthUser | null;
  loading: boolean;
}

interface AuthContextValue extends AuthState {
  login: (redirectTo?: string) => void;
  register: (redirectTo?: string) => void;
  logout: () => void;
}

const AuthContext = React.createContext<AuthContextValue | null>(null);

export function useAuth(): AuthContextValue {
  const ctx = React.useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return ctx;
}

export default function AuthProvider({
  children,
  initialUser = null,
}: {
  children: React.ReactNode;
  initialUser?: AuthUser | null;
}) {
  const [{ user, loading }, setState] = React.useState<AuthState>({
    // Prefill from SSR session so the first client render matches the
    // server HTML (avoids hydration mismatch where SSR shows the loading
    // skeleton but the client immediately swaps to login/user info).
    user: initialUser,
    loading: false,
  });

  React.useEffect(() => {
    fetchAuthMe()
      .then((data) => {
        setState({
          user: data?.authenticated ? data.user ?? null : null,
          loading: false,
        });
        // Ghost-login guard (ADR-0012 fix): /api/auth/me now clears the
        // session and returns authError when WP credentials are gone. Surface
        // the re-login toast immediately (SPA path — no page navigation).
        if (!data?.authenticated && data?.authError) {
          window.dispatchEvent(
            new CustomEvent("maltose:auth-error", {
              detail: { error: data.authError, hint: data.authHint || "" },
            }),
          );
        }
      })
      .catch(() => {
        setState({ user: null, loading: false });
      });
  }, []);

  const login = React.useCallback((redirectTo?: string) => {
    const target = redirectTo || window.location.pathname + window.location.search;
    window.location.href = localizedHref(`/login?redirect=${encodeURIComponent(target)}`);
  }, []);

  const register = React.useCallback((redirectTo?: string) => {
    const target = redirectTo || window.location.pathname + window.location.search;
    window.location.href = authRegisterUrl(target);
  }, []);

  const logout = React.useCallback(() => {
    setState({ user: null, loading: false });
    window.location.href = authLogoutUrl();
  }, []);

  return (
    <AuthContext.Provider value={{ user, loading, login, register, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

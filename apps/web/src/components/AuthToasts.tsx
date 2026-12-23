"use client";

import * as React from "react";
import { toast } from "@/lib/toast";
import { messages as t } from "@/lib/i18n/account";

/**
 * Replaces the old custom AuthErrorToast with the shared animate-ui toast.
 * Reads the server redirect params and the SPA ghost-login event.
 */
export default function AuthToasts() {
  React.useEffect(() => {
    const show = (error: string, hint?: string) => {
      toast.error(error, hint || undefined, { timeout: 8000 });
    };

    const params = new URLSearchParams(window.location.search);
    const authError = params.get("auth_error");
    const authHint = params.get("auth_hint");
    if (authError) {
      show(
        decodeURIComponent(authError),
        authHint ? decodeURIComponent(authHint) : "",
      );
      const url = new URL(window.location.href);
      url.searchParams.delete("auth_error");
      url.searchParams.delete("auth_hint");
      window.history.replaceState({}, "", url.toString());
    }

    const onAuthError = (event: Event) => {
      const detail = (event as CustomEvent).detail as {
        error?: string;
        hint?: string;
      };
      show(detail.error || t("account.sessionExpired"), detail.hint);
    };
    window.addEventListener("maltose:auth-error", onAuthError);
    return () => window.removeEventListener("maltose:auth-error", onAuthError);
  }, []);

  return null;
}

"use client";

import * as React from "react";
import { useEffect, useState } from "react";
import {
  authLoginUrl,
  loginWithPassword,
  sendEmailOtp,
  verifyEmailOtp,
} from "@/api/web/auth";
import { messages as t } from "@/lib/i18n/account";
import { localizedHref } from "@/lib/i18n";

type LoginMode = "otp" | "password";

export interface LoginFormProps {
  redirect: string;
  /**
   * `page`（默认）：完整登录页（标题 / 邮箱 OTP / 账号密码 / Authentik）。
   * `inline`：只保留邮箱 OTP 的紧凑内嵌表单，隐藏页面标题、账号密码与
   * Authentik 主入口，仅留一行小字次入口。
   */
  variant?: "page" | "inline";
  /** 验证成功回调（inline 用）；`needsProfile` 表示是否需要先完善资料。 */
  onSuccess?: (needsProfile: boolean) => void;
}

/**
 * Login page body with three methods:
 *  - Email OTP (magic code) — primary
 *  - Username + password — wp-graphql-headless-login PASSWORD provider
 *  - Authentik — third-party OIDC button (navigates away)
 *
 * After any successful login the page redirects to `redirect` (default "/").
 */
export default function LoginForm({
  redirect,
  variant = "page",
  onSuccess,
}: LoginFormProps) {
  const [mode, setMode] = useState<LoginMode>("otp");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [step, setStep] = useState<"email" | "code">("email");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [sending, setSending] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [loggingIn, setLoggingIn] = useState(false);
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");
  const [countdown, setCountdown] = useState(0);

  // Surface redirect errors from /api/auth/*; those routes now return to
  // /login with auth_error/auth_hint instead of dropping the user on "/".
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const authError = params.get("auth_error");
    if (!authError) return;
    const hint = params.get("auth_hint");
    setError(hint ? `${authError}：${hint}` : authError);
    params.delete("auth_error");
    params.delete("auth_hint");
    const qs = params.toString();
    window.history.replaceState(
      {},
      "",
      `${window.location.pathname}${qs ? `?${qs}` : ""}`,
    );
  }, []);

  const finish = (path: string) => {
    window.location.href = localizedHref(path);
  };

  const sendCode = async () => {
    setError("");
    setInfo("");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setError(t("account.invalidEmail"));
      return;
    }
    setSending(true);
    try {
      const data = await sendEmailOtp(email);
      setStep("code");
      // 倒计时 = 重发冷却（后端 RESEND_MIN_INTERVAL=60s），而非验证码有效期。
      setInfo(
        t("account.codeSent", { minutes: Math.round((data.expiresIn || 600) / 60) }),
      );
      setCountdown(60);
      const timer = setInterval(() => {
        setCountdown((c) => {
          if (c <= 1) {
            clearInterval(timer);
            return 0;
          }
          return c - 1;
        });
      }, 1000);
    } catch (err) {
      setError(
        err instanceof Error && err.message ? err.message : t("account.sendCodeFailed"),
      );
    } finally {
      setSending(false);
    }
  };

  const verifyCode = async () => {
    setError("");
    setInfo("");
    setVerifying(true);
    try {
      const data = await verifyEmailOtp(email, code);
      // inline 内嵌时不跳页，把 needsProfile 交给调用方处理。
      if (variant === "inline" && onSuccess) {
        onSuccess(data.needsProfile);
        return;
      }
      // OTP login must complete the profile first; carry the redirect so the
      // profile page can send the user back (no longer dropped to "/").
      finish(
        data.needsProfile
          ? localizedHref(`/user/profile?redirect=${encodeURIComponent(redirect)}`)
          : redirect,
      );
    } catch (err) {
      setError(err instanceof Error && err.message ? err.message : t("account.verifyFailed"));
    } finally {
      setVerifying(false);
    }
  };

  const passwordLogin = async () => {
    setError("");
    setInfo("");
    if (!username || !password) {
      setError(t("account.enterCredentials"));
      return;
    }
    setLoggingIn(true);
    try {
      await loginWithPassword(username, password);
      finish(redirect);
    } catch (err) {
      setError(err instanceof Error && err.message ? err.message : t("account.loginFailed"));
    } finally {
      setLoggingIn(false);
    }
  };

  return (
    <div
      style={{
        maxWidth: variant === "inline" ? undefined : 400,
        width: "100%",
        margin: variant === "inline" ? "0" : "3rem auto 0",
        padding: variant === "inline" ? "1rem" : "1.5rem",
        background: "var(--card)",
        border: "1px solid var(--border)",
        borderRadius: "var(--radius)",
        boxSizing: "border-box",
      }}
    >
      {variant === "page" && (
        <h2
          style={{
            fontSize: "1.25rem",
            fontWeight: 800,
            marginBottom: "1rem",
            color: "var(--foreground)",
          }}
        >
          {t("account.login")}
        </h2>
      )}

      {/* Mode switch */}
      {variant === "page" && (
        <div style={{ display: "flex", gap: "0.4rem", marginBottom: "1.25rem" }}>
          <button
            type="button"
            onClick={() => {
              setMode("otp");
              setError("");
              setInfo("");
            }}
            style={{
              flex: 1,
              padding: "0.45rem",
              fontSize: "0.85rem",
              fontWeight: 700,
              borderRadius: "var(--radius)",
              cursor: "pointer",
              border:
                mode === "otp"
                  ? "2px solid var(--primary)"
                  : "1px solid var(--border)",
              background:
                mode === "otp"
                  ? "color-mix(in oklch, var(--primary) 10%, transparent)"
                  : "transparent",
              color:
                mode === "otp" ? "var(--primary)" : "var(--muted-foreground)",
            }}
          >
            {t("account.loginEmail")}
          </button>
          <button
            type="button"
            onClick={() => {
              setMode("password");
              setError("");
              setInfo("");
            }}
            style={{
              flex: 1,
              padding: "0.45rem",
              fontSize: "0.85rem",
              fontWeight: 700,
              borderRadius: "var(--radius)",
              cursor: "pointer",
              border:
                mode === "password"
                  ? "2px solid var(--primary)"
                  : "1px solid var(--border)",
              background:
                mode === "password"
                  ? "color-mix(in oklch, var(--primary) 10%, transparent)"
                  : "transparent",
              color:
                mode === "password"
                  ? "var(--primary)"
                  : "var(--muted-foreground)",
            }}
          >
            {t("account.loginPassword")}
          </button>
        </div>
      )}

      {error && (
        <p
          style={{
            color: "var(--destructive)",
            fontSize: "0.8rem",
            fontWeight: 600,
            marginBottom: "0.75rem",
          }}
        >
          {error}
        </p>
      )}
      {info && (
        <p
          style={{
            color: "var(--primary)",
            fontSize: "0.8rem",
            fontWeight: 600,
            marginBottom: "0.75rem",
          }}
        >
          {info}
        </p>
      )}

      {mode === "otp" ? (
        step === "email" ? (
          <div
            style={{ display: "flex", flexDirection: "column", gap: "0.6rem" }}
          >
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder={t("account.email")}
              style={{
                padding: "0.55rem 0.8rem",
                fontSize: "0.9rem",
                borderRadius: "var(--radius)",
                border: "1px solid var(--border)",
                background: "var(--background)",
                color: "var(--foreground)",
              }}
            />
            <button
              type="button"
              onClick={sendCode}
              disabled={sending}
              style={{
                padding: "0.55rem",
                fontSize: "0.9rem",
                fontWeight: 700,
                color: "#000",
                background: "var(--primary)",
                borderRadius: "var(--radius)",
                border: "none",
                cursor: sending ? "not-allowed" : "pointer",
                opacity: sending ? 0.6 : 1,
              }}
            >
              {sending ? t("account.sending") : t("account.sendCode")}
            </button>
          </div>
        ) : (
          <div
            style={{ display: "flex", flexDirection: "column", gap: "0.6rem" }}
          >
            <input
              type="text"
              value={code}
              onChange={(e) =>
                setCode(e.target.value.replace(/\D/g, "").slice(0, 6))
              }
              placeholder={t("account.code")}
              inputMode="numeric"
              maxLength={6}
              style={{
                padding: "0.55rem 0.8rem",
                fontSize: "0.9rem",
                letterSpacing: "0.3em",
                textAlign: "center",
                borderRadius: "var(--radius)",
                border: "1px solid var(--border)",
                background: "var(--background)",
                color: "var(--foreground)",
              }}
            />
            <button
              type="button"
              onClick={verifyCode}
              disabled={verifying || code.length !== 6}
              style={{
                padding: "0.55rem",
                fontSize: "0.9rem",
                fontWeight: 700,
                color: "#000",
                background: "var(--primary)",
                borderRadius: "var(--radius)",
                border: "none",
                cursor:
                  verifying || code.length !== 6 ? "not-allowed" : "pointer",
                opacity: verifying || code.length !== 6 ? 0.6 : 1,
              }}
            >
              {verifying ? t("account.verifying") : t("account.verifyLogin")}
            </button>
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                fontSize: "0.8rem",
              }}
            >
              <button
                type="button"
                onClick={() => {
                  setStep("email");
                  setCode("");
                  setError("");
                }}
                style={{
                  background: "none",
                  border: "none",
                  color: "var(--muted-foreground)",
                  cursor: "pointer",
                  textDecoration: "underline",
                }}
              >
                {t("account.changeEmail")}
              </button>
              {countdown > 0 ? (
                <span style={{ color: "var(--muted-foreground)" }}>
                  {t("account.resendAfter", { seconds: countdown })}
                </span>
              ) : (
                <button
                  type="button"
                  onClick={sendCode}
                  style={{
                    background: "none",
                    border: "none",
                    color: "var(--primary)",
                    cursor: "pointer",
                    textDecoration: "underline",
                  }}
                >
                  {t("account.resend")}
                </button>
              )}
            </div>
          </div>
        )
      ) : (
        <div
          style={{ display: "flex", flexDirection: "column", gap: "0.6rem" }}
        >
          <input
            type="text"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            placeholder={t("account.username")}
            autoComplete="username"
            style={{
              padding: "0.55rem 0.8rem",
              fontSize: "0.9rem",
              borderRadius: "var(--radius)",
              border: "1px solid var(--border)",
              background: "var(--background)",
              color: "var(--foreground)",
            }}
          />
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder={t("account.password")}
            autoComplete="current-password"
            onKeyDown={(e) => {
              if (e.key === "Enter") passwordLogin();
            }}
            style={{
              padding: "0.55rem 0.8rem",
              fontSize: "0.9rem",
              borderRadius: "var(--radius)",
              border: "1px solid var(--border)",
              background: "var(--background)",
              color: "var(--foreground)",
            }}
          />
          <button
            type="button"
            onClick={passwordLogin}
            disabled={loggingIn}
            style={{
              padding: "0.55rem",
              fontSize: "0.9rem",
              fontWeight: 700,
              color: "#000",
              background: "var(--primary)",
              borderRadius: "var(--radius)",
              border: "none",
              cursor: loggingIn ? "not-allowed" : "pointer",
              opacity: loggingIn ? 0.6 : 1,
            }}
          >
            {loggingIn ? t("account.loggingIn") : t("account.login")}
          </button>
        </div>
      )}

      {/* Third-party separator (page only) */}
      {variant === "page" && (
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: "0.6rem",
            margin: "1.5rem 0 1rem",
            color: "var(--muted-foreground)",
            fontSize: "0.75rem",
          }}
        >
          <span style={{ flex: 1, height: "1px", background: "var(--border)" }} />
          {t("account.or")}
          <span style={{ flex: 1, height: "1px", background: "var(--border)" }} />
        </div>
      )}

      {variant === "page" ? (
        <button
          type="button"
          onClick={() => {
            window.location.href = authLoginUrl(redirect);
          }}
          style={{
            width: "100%",
            padding: "0.55rem",
            fontSize: "0.85rem",
            fontWeight: 700,
            borderRadius: "var(--radius)",
            cursor: "pointer",
            border: "1px solid var(--border)",
            background: "transparent",
            color: "var(--foreground)",
          }}
        >
          {t("account.authentik")}
        </button>
      ) : (
        /* inline：保留一行小字次入口，指向完整登录页 */
        <p
          style={{
            margin: "0.25rem 0 0",
            textAlign: "center",
            fontSize: "0.75rem",
            color: "var(--muted-foreground)",
          }}
        >
          {t("account.existingAccount")}{" "}
          <a
            href={localizedHref(`/login?redirect=${encodeURIComponent(redirect)}`)}
            style={{ color: "var(--primary)", fontWeight: 600 }}
          >
            {t("account.passwordOrAuthentik")}
          </a>
        </p>
      )}
    </div>
  );
}

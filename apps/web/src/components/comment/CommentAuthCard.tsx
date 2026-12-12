"use client";

import * as React from "react";
import { useEffect, useRef, useState } from "react";
import ProfileForm from "@/components/ProfileForm";

/* ─── 未登录加入卡（群聊 OTP 加入）───────────────────────────────────────
 * 评论区底部「未登录」三态里的 OTP 加入卡：当场用邮箱验证码加入群聊，不跳页。
 * 复用 /api/auth/otp-send 与 /api/auth/otp-verify；验证通过后若 needsProfile，
 * 同卡内嵌 ProfileForm 补充资料，随后（或「稍后完善」）刷新回 #comments-section。
 */
export interface CommentAuthCardProps {
  /** 站长的群聊标题（用于 aria/文案，可选）。 */
  title?: string;
  /** 副句，默认「用邮箱验证码加入，和大家一起吐槽这篇」。 */
  joinCopy?: string;
  /** 加入按钮文案，默认「加入群聊」。 */
  joinLabel?: string;
  /** 加入成功后（无需补资料 / 资料已保存 / 稍后完善）回调。 */
  onJoined?: () => void;
  /** 点击次入口“已有账号”前回调（用于记住当前评论表面）。 */
  onLogin?: () => void;
  /** 紧凑变体：用于段落面板/回复弹窗。 */
  compact?: boolean;
}

export default function CommentAuthCard({
  title,
  joinCopy = "用邮箱验证码加入，和大家一起吐槽这篇",
  joinLabel = "加入群聊",
  onJoined,
  onLogin,
  compact = false,
}: CommentAuthCardProps) {
  const [step, setStep] = useState<"email" | "code" | "profile">("email");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [sending, setSending] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");
  const [countdown, setCountdown] = useState(0);
  const [loginHref, setLoginHref] = useState("/login");
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    // 次入口：已有账号走 /login，带回当前页 + 评论区锚点。
    setLoginHref(
      `/login?redirect=${encodeURIComponent(
        `${window.location.pathname}${window.location.search}#comments-section`,
      )}`,
    );
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, []);

  const ariaLabel = title?.trim()
    ? `加入《${title.trim()}》的群聊`
    : "加入群聊";

  const goToComments = () => {
    if (onJoined) {
      onJoined();
      return;
    }
    // 默认：写入 hash 后强制 reload，让 SSR 重新读取 cookie 里的登录态；
    // 仅改 hash 不会重新刷 SSR，评论区会仍停留在加入卡。
    const target = `${window.location.pathname}${window.location.search}#comments-section`;
    if (window.location.hash !== "#comments-section") {
      window.history.replaceState(null, "", target);
    }
    window.location.reload();
  };

  const sendCode = async () => {
    setError("");
    setInfo("");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setError("请输入正确的邮箱地址");
      return;
    }
    setSending(true);
    try {
      const res = await fetch("/api/auth/otp-send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "验证码发送失败");
        return;
      }
      setStep("code");
      setInfo(
        `验证码已发送，请查收邮件（${Math.round((data.expiresIn || 600) / 60)} 分钟内有效）`,
      );
      setCountdown(60);
      if (timerRef.current) clearInterval(timerRef.current);
      timerRef.current = setInterval(() => {
        setCountdown((c) => {
          if (c <= 1) {
            if (timerRef.current) clearInterval(timerRef.current);
            return 0;
          }
          return c - 1;
        });
      }, 1000);
    } catch {
      setError("网络异常，请稍后重试");
    } finally {
      setSending(false);
    }
  };

  const verifyCode = async () => {
    setError("");
    setInfo("");
    setVerifying(true);
    try {
      const res = await fetch("/api/auth/otp-verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, code }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "验证失败");
        return;
      }
      if (data.needsProfile) {
        setStep("profile");
      } else {
        goToComments();
      }
    } catch {
      setError("网络异常，请稍后重试");
    } finally {
      setVerifying(false);
    }
  };

  const inputStyle: React.CSSProperties = {
    padding: "0.55rem 0.8rem",
    fontSize: "0.9rem",
    borderRadius: "var(--radius)",
    border: "1px solid var(--border)",
    background: "var(--background)",
    color: "var(--foreground)",
    boxSizing: "border-box",
    width: "100%",
  };

  const primaryStyle: React.CSSProperties = {
    padding: "0.55rem",
    fontSize: "0.9rem",
    fontWeight: 700,
    color: "var(--primary-foreground)",
    background: "var(--primary)",
    borderRadius: "var(--radius)",
    border: "none",
    cursor: "pointer",
    width: "100%",
  };

  const linkStyle: React.CSSProperties = {
    background: "none",
    border: "none",
    color: "var(--primary)",
    cursor: "pointer",
    textDecoration: "underline",
    fontSize: "0.75rem",
    padding: 0,
  };

  return (
    <div
      role="group"
      aria-label={ariaLabel}
      style={{
        width: "100%",
        boxSizing: "border-box",
        padding: compact ? "0.85rem 0.9rem" : "1.15rem 1.1rem",
        background: "color-mix(in oklch, var(--card) 82%, transparent)",
        backdropFilter: "blur(14px)",
        WebkitBackdropFilter: "blur(14px)",
        border: "1px solid var(--border)",
        borderRadius: "var(--radius)",
        display: "flex",
        flexDirection: "column",
        gap: compact ? "0.5rem" : "0.7rem",
      }}
    >
      {step !== "profile" && (
        <div>
          <p
            style={{
              margin: 0,
              fontSize: "1.05rem",
              fontWeight: 800,
              color: "var(--foreground)",
            }}
          >
            不进来吐槽两句？
          </p>
          <p
            style={{
              margin: "0.2rem 0 0",
              fontSize: "0.8rem",
              color: "var(--muted-foreground)",
            }}
          >
            {joinCopy}
          </p>
        </div>
      )}

      {error && (
        <p
          style={{
            margin: 0,
            color: "var(--destructive)",
            fontSize: "0.78rem",
            fontWeight: 600,
          }}
        >
          {error}
        </p>
      )}
      {info && (
        <p
          style={{
            margin: 0,
            color: "var(--primary)",
            fontSize: "0.78rem",
            fontWeight: 600,
          }}
        >
          {info}
        </p>
      )}

      {step === "email" && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            sendCode();
          }}
          style={{ display: "flex", flexDirection: "column", gap: "0.5rem" }}
        >
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="邮箱地址"
            autoComplete="email"
            style={inputStyle}
          />
          <button
            type="submit"
            disabled={sending}
            style={{
              ...primaryStyle,
              cursor: sending ? "not-allowed" : "pointer",
              opacity: sending ? 0.6 : 1,
            }}
          >
            {sending ? "发送中…" : "发送验证码"}
          </button>
        </form>
      )}

      {step === "code" && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            verifyCode();
          }}
          style={{ display: "flex", flexDirection: "column", gap: "0.5rem" }}
        >
          <input
            type="text"
            value={code}
            onChange={(e) =>
              setCode(e.target.value.replace(/\D/g, "").slice(0, 6))
            }
            placeholder="6 位验证码"
            inputMode="numeric"
            maxLength={6}
            autoComplete="one-time-code"
            style={{
              ...inputStyle,
              letterSpacing: "0.3em",
              textAlign: "center",
            }}
          />
          <button
            type="submit"
            disabled={verifying || code.length !== 6}
            style={{
              ...primaryStyle,
              cursor:
                verifying || code.length !== 6 ? "not-allowed" : "pointer",
              opacity: verifying || code.length !== 6 ? 0.6 : 1,
            }}
          >
            {verifying ? "验证中…" : joinLabel}
          </button>
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              fontSize: "0.75rem",
              gap: "0.5rem",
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
                ...linkStyle,
                color: "var(--muted-foreground)",
                textDecoration: "underline",
              }}
            >
              更换邮箱
            </button>
            {countdown > 0 ? (
              <span style={{ color: "var(--muted-foreground)" }}>
                {countdown}s 后重新发送
              </span>
            ) : (
              <button type="button" onClick={sendCode} style={linkStyle}>
                重新发送
              </button>
            )}
          </div>
        </form>
      )}

      {step === "profile" && (
        <div style={{ display: "flex", flexDirection: "column", gap: "0.5rem" }}>
          <ProfileForm compact onSaved={goToComments} />
          <button
            type="button"
            onClick={goToComments}
            style={{
              background: "none",
              border: "1px solid var(--border)",
              color: "var(--foreground)",
              borderRadius: "var(--radius)",
              padding: "0.5rem",
              fontSize: "0.82rem",
              fontWeight: 600,
              cursor: "pointer",
            }}
          >
            稍后完善，直接加入
          </button>
        </div>
      )}

      {step !== "profile" && (
        <p
          style={{
            margin: 0,
            fontSize: "0.72rem",
            color: "var(--muted-foreground)",
            textAlign: "center",
          }}
        >
          已有账号？{" "}
          <a
            href={loginHref}
            onClick={onLogin}
            style={{ color: "var(--primary)", fontWeight: 600 }}
          >
            账号密码 / Authentik 登录
          </a>
        </p>
      )}
    </div>
  );
}

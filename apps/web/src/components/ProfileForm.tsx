"use client";

import * as React from "react";
import { useState, useEffect } from "react";
import { decodeHtmlEntities } from "@maltose/core/site-config";
import {
  fetchAuthMe,
  fetchUserProfile,
  saveUserProfile,
} from "@/api/web/auth";
import { getLang } from "@/lib/i18n";
import { messages as t } from "@/lib/i18n/account";
import { localizedHref } from "@/lib/i18n";

export interface ProfileFormProps {
  /** 保存成功后回调（内嵌场景用，替代页面跳转）。 */
  onSaved?: () => void;
  /** 保存成功后的跳转目标；仅在未提供 `onSaved` 时使用，默认 "/"。 */
  redirect?: string;
  /** 内嵌紧凑模式：更紧凑的间距/字段，登录账号字段默认收起。 */
  compact?: boolean;
}

/**
 * Profile completion form (ADR-0030 / ADR-0031).
 * Shows after Email OTP login (or from the user menu) to set display name,
 * website URL and description on the WordPress user.
 */
export default function ProfileForm({
  onSaved,
  redirect,
  compact = false,
}: ProfileFormProps) {
  const [username, setUsername] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [websiteUrl, setWebsiteUrl] = useState("");
  const [description, setDescription] = useState("");
  const [lastLogin, setLastLogin] = useState("");
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  // 登录账号（用户名）字段：非 compact 恒显示；compact 默认收起、可展开。
  const [showUsername, setShowUsername] = useState(!compact);

  // Prefill from WP viewer (username / display name / last login) + session
  // name fallback, so the form shows the current account state.
  useEffect(() => {
    (async () => {
      try {
        const [me, profile] = await Promise.all([
          fetchAuthMe().catch(() => null),
          fetchUserProfile().catch(() => null),
        ]);
        if (profile?.ok && profile.user) {
          setUsername(profile.user.username || "");
          setDisplayName(profile.user.name || "");
          setWebsiteUrl(profile.user.url || "");
          setDescription(decodeHtmlEntities(profile.user.description || ""));
          if (profile.user.maltoseLastLogin) {
            setLastLogin(
              new Date(profile.user.maltoseLastLogin).toLocaleString(
                getLang() === "en" ? "en-US" : "zh-CN",
              ),
            );
          }
        } else if (me?.user) {
          setDisplayName(me.user.name || me.user.preferred_username || "");
        }
      } catch {}
      setLoading(false);
    })();
  }, []);

  const save = async () => {
    setError("");
    setSaved(false);
    if (!displayName.trim()) {
      setError(t("account.displayNameRequired"));
      return;
    }
    setSaving(true);
    try {
      // Persist via the WP updateUser mutation through the proxy (ADR-0030).
      await saveUserProfile({
        username: username.trim() || undefined,
        displayName: displayName.trim(),
        websiteUrl: websiteUrl.trim() || null,
        description: description.trim() || null,
      });
      setSaved(true);
      setTimeout(() => {
        if (onSaved) {
          onSaved();
        } else {
          window.location.href = localizedHref(redirect || "/");
        }
      }, 1200);
    } catch (err) {
      setError(err instanceof Error && err.message ? err.message : t("account.saveFailed"));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      style={{
        maxWidth: compact ? undefined : 480,
        width: "100%",
        margin: compact ? "0" : "3rem auto 0",
        padding: compact ? "0.75rem" : "1.5rem",
        background: compact ? "transparent" : "var(--card)",
        border: compact ? "none" : "1px solid var(--border)",
        borderRadius: "var(--radius)",
        boxSizing: "border-box",
      }}
    >
      <h2
        style={{
          fontSize: compact ? "1rem" : "1.25rem",
          fontWeight: 800,
          marginBottom: "0.25rem",
          color: "var(--foreground)",
        }}
      >
        {t("account.completeProfile")}
      </h2>
      <p style={{ fontSize: "0.8rem", color: "var(--muted-foreground)", marginBottom: compact ? "0.75rem" : "1.25rem" }}>
        {t("account.profileIntro")}
      </p>

      {error && (
        <p style={{ color: "var(--destructive)", fontSize: "0.8rem", fontWeight: 600, marginBottom: "0.75rem" }}>
          {error}
        </p>
      )}
      {saved && (
        <p style={{ color: "var(--primary)", fontSize: "0.8rem", fontWeight: 600, marginBottom: "0.75rem" }}>
          {onSaved ? t("account.saveSuccess") : t("account.saveRedirecting")}
        </p>
      )}

      {loading ? (
        <p style={{ fontSize: "0.85rem", color: "var(--muted-foreground)" }}>{t("account.loading")}</p>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: compact ? "0.5rem" : "0.75rem" }}>
          {compact && (
            <button
              type="button"
              onClick={() => setShowUsername((v) => !v)}
              style={{
                alignSelf: "flex-start",
                background: "none",
                border: "none",
                color: "var(--muted-foreground)",
                fontSize: "0.75rem",
                cursor: "pointer",
                textDecoration: "underline",
                padding: 0,
              }}
            >
              {showUsername ? t("account.collapseUsername") : t("account.advancedUsername")}
            </button>
          )}
          {(!compact || showUsername) && (
            <label style={{ display: "flex", flexDirection: "column", gap: "0.25rem", fontSize: "0.8rem", fontWeight: 600 }}>
              {t("account.loginAccount")}
              <input
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder={t("account.usernameRules")}
                autoCapitalize="none"
                style={{
                  padding: "0.55rem 0.8rem",
                  fontSize: "0.9rem",
                  borderRadius: "var(--radius)",
                  border: "1px solid var(--border)",
                  background: "var(--background)",
                  color: "var(--foreground)",
                }}
              />
              <span style={{ fontSize: "0.7rem", fontWeight: 400, color: "var(--muted-foreground)" }}>
                {t("account.usernameNextLogin")}
              </span>
            </label>
          )}
          {!compact && lastLogin && (
            <p style={{ fontSize: "0.75rem", color: "var(--muted-foreground)", margin: 0 }}>
              {t("account.lastLogin", { date: lastLogin })}
            </p>
          )}
          <label style={{ display: "flex", flexDirection: "column", gap: "0.25rem", fontSize: "0.8rem", fontWeight: 600 }}>
            {t("account.displayName")}
            <input
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder={t("account.displayNamePlaceholder")}
              style={{
                padding: "0.55rem 0.8rem",
                fontSize: "0.9rem",
                borderRadius: "var(--radius)",
                border: "1px solid var(--border)",
                background: "var(--background)",
                color: "var(--foreground)",
              }}
            />
          </label>
          <label style={{ display: "flex", flexDirection: "column", gap: "0.25rem", fontSize: "0.8rem", fontWeight: 600 }}>
            {t("account.website")}
            <input
              value={websiteUrl}
              onChange={(e) => setWebsiteUrl(e.target.value)}
              placeholder={t("account.websitePlaceholder")}
              type="url"
              style={{
                padding: "0.55rem 0.8rem",
                fontSize: "0.9rem",
                borderRadius: "var(--radius)",
                border: "1px solid var(--border)",
                background: "var(--background)",
                color: "var(--foreground)",
              }}
            />
          </label>
          <label style={{ display: "flex", flexDirection: "column", gap: "0.25rem", fontSize: "0.8rem", fontWeight: 600 }}>
            {t("account.bio")}
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder={t("account.bioPlaceholder")}
              rows={3}
              style={{
                padding: "0.55rem 0.8rem",
                fontSize: "0.9rem",
                borderRadius: "var(--radius)",
                border: "1px solid var(--border)",
                background: "var(--background)",
                color: "var(--foreground)",
                resize: "vertical",
              }}
            />
          </label>
          <button
            type="button"
            onClick={save}
            disabled={saving}
            style={{
              padding: "0.6rem",
              fontSize: "0.9rem",
              fontWeight: 700,
              color: "#000",
              background: "var(--primary)",
              borderRadius: "var(--radius)",
              border: "none",
              cursor: saving ? "not-allowed" : "pointer",
              opacity: saving ? 0.6 : 1,
              marginTop: "0.5rem",
            }}
          >
            {saving ? t("account.saving") : t("account.save")}
          </button>
        </div>
      )}
    </div>
  );
}

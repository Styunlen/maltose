"use client";

import * as React from "react";
import {
  BellRing,
  Clock,
  FolderTree,
  Inbox,
  Info,
  Link2,
  LogOut,
  MessageSquare,
  Rss,
  Settings2,
  Tag,
  UserRound,
} from "lucide-react";
import { cn } from "@/lib/utils";
import {
  getUnreadCount,
  refreshUnreadCount,
  subscribeUnreadCount,
} from "@/lib/notification-state";
import { authLogoutUrl, fetchAuthMe } from "@/api/web/auth";
import { localizedHref } from "@/lib/i18n";
import { messages as t } from "@/lib/i18n/account";

/**
 * "我的" tab (ADR-0045). Rendered as its own island outside LayoutShell's
 * AuthProvider tree, so it fetches /api/auth/me itself (single source of truth
 * for the logged-in state, incl. the ghost-login guard) instead of consuming
 * the React context. Login goes through the existing /login?redirect= flow;
 * logout through /api/auth/logout.
 */
interface AuthUser {
  sub: string;
  email?: string;
  name?: string;
  preferred_username?: string;
}

const DEFAULT_FRIENDS_URL = "/warp-gate";
const DEFAULT_ABOUT_URL = "/me-comments";

type MenuEntry = {
  key: string;
  note: string;
  href?: string;
  icon: React.ComponentType<{ className?: string }>;
  action?: "settings";
  accent?: boolean;
};

function menuEntries(friendsUrl: string, aboutUrl: string): MenuEntry[] {
  return [
    { key: t("account.timeline"), note: t("account.timelineNote"), href: localizedHref("/timeline"), icon: Clock },
    { key: t("account.categories"), note: t("account.categoriesNote"), href: localizedHref("/categories"), icon: FolderTree },
    { key: t("account.tags"), note: t("account.tagsNote"), href: localizedHref("/tags"), icon: Tag },
    { key: t("account.friends"), note: t("account.friendsNote"), href: localizedHref(friendsUrl), icon: Link2 },
    { key: t("account.about"), note: t("account.aboutNote"), href: localizedHref(aboutUrl), icon: Info },
    { key: t("account.settings"), note: t("account.settingsNote"), icon: Settings2, action: "settings" },
    { key: t("account.rss"), note: t("account.rssNote"), href: localizedHref("/rss.xml"), icon: Rss, accent: true },
  ];
}

function displayName(user: AuthUser): string {
  return user.preferred_username || user.name || user.email || t("account.loggedInUser");
}

function userInitial(user: AuthUser): string {
  return displayName(user).trim().charAt(0).toUpperCase() || "U";
}

function Row({
  icon: Icon,
  label,
  note,
  href,
  onClick,
  danger,
  accent,
  badge,
  last,
}: {
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  note?: string;
  href?: string;
  onClick?: () => void;
  danger?: boolean;
  accent?: boolean;
  badge?: number;
  last?: boolean;
}) {
  const cls = cn(
    "flex min-h-12 w-full items-center gap-3 px-4 py-3 text-left transition-colors active:bg-primary/[0.07]",
    !last && "border-b border-border/35",
  );
  const inner = (
    <>
      <span
        className={cn(
          "flex size-8 shrink-0 items-center justify-center rounded-lg",
          danger
            ? "bg-destructive/10 text-destructive"
            : accent
              ? "bg-primary/12 text-primary"
              : "bg-muted text-foreground/70",
        )}
      >
        <Icon className="size-4" />
      </span>
      <span className="min-w-0 flex-1">
        <span
          className={cn(
            "flex items-center gap-2 text-sm font-semibold",
            danger ? "text-destructive" : "text-foreground",
          )}
        >
          {label}
          {badge ? (
            <span className="flex h-4 min-w-4 items-center justify-center rounded-full bg-destructive px-1 text-[10px] font-bold leading-none text-destructive-foreground">
              {badge > 99 ? "99+" : badge}
            </span>
          ) : null}
        </span>
        {note && (
          <span className="mt-0.5 block truncate text-[0.7rem] text-muted-foreground">
            {note}
          </span>
        )}
      </span>
    </>
  );

  if (href) {
    return (
      <a href={href} className={cls}>
        {inner}
      </a>
    );
  }
  return (
    <button type="button" onClick={onClick} className={cls}>
      {inner}
    </button>
  );
}

export default function MePage({
  siteName = "Blog",
  slogan = "",
  avatarUrl = "",
  stats = { posts: 0, categories: 0, since: "" },
  friendsUrl = DEFAULT_FRIENDS_URL,
  aboutUrl = DEFAULT_ABOUT_URL,
}: {
  siteName?: string;
  slogan?: string;
  avatarUrl?: string;
  stats?: { posts: number; categories: number; since: string };
  friendsUrl?: string;
  aboutUrl?: string;
}) {
  const [user, setUser] = React.useState<AuthUser | null>(null);
  const [loading, setLoading] = React.useState(true);
  const unread = React.useSyncExternalStore(
    subscribeUnreadCount,
    getUnreadCount,
    () => 0,
  );

  React.useEffect(() => {
    let cancelled = false;
    fetchAuthMe()
      .then((data) => {
        if (cancelled) return;
        setUser(data?.authenticated ? data.user ?? null : null);
        setLoading(false);
      })
      .catch(() => {
        if (cancelled) return;
        setUser(null);
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const openSettings = () => {
    window.dispatchEvent(new CustomEvent("maltose:open-settings"));
  };

  React.useEffect(() => {
    if (!user) return;
    void refreshUnreadCount();
    const onFocus = () => void refreshUnreadCount();
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [user]);

  const login = () => {
    window.location.href = localizedHref(`/login?redirect=${encodeURIComponent("/me")}`);
  };

  const statItems = [
    { value: stats.posts, label: t("account.posts") },
    { value: stats.categories, label: t("account.categories") },
    { value: stats.since || "—", label: t("account.since") },
  ];

  return (
    <div className="mx-auto w-full max-w-xl">
      <div className="mb-4 hidden font-display text-2xl font-bold tracking-tight text-foreground md:block">
        {t("account.my")}
      </div>

      {/* ── Auth card ─────────────────────────────────────────────── */}
      {loading ? (
        <div className="mb-4 h-[7.5rem] animate-pulse rounded-2xl border border-border/40 bg-muted/40" />
      ) : user ? (
        <div className="mb-4 overflow-hidden rounded-2xl border border-border/50 bg-card/60">
          <div className="flex items-center gap-3 px-4 pt-4 pb-3">
            <span className="flex size-12 shrink-0 items-center justify-center overflow-hidden rounded-full bg-gradient-to-br from-primary to-mint-600 text-lg font-bold text-primary-foreground">
              {userInitial(user)}
            </span>
            <div className="min-w-0">
              <div className="truncate font-display text-base font-bold">
                {displayName(user)}
              </div>
              <div className="mt-0.5 truncate text-[0.7rem] text-muted-foreground">
                {user.email || t("account.loggedIn")} · {t("account.loggedIn")}
              </div>
            </div>
          </div>
          <div className="border-t border-border/35">
            <Row
              icon={Inbox}
              label={t("account.notificationCenter")}
              note={t("account.notificationNote")}
              href={localizedHref("/me/notifications")}
              badge={unread}
            />
            <Row
              icon={BellRing}
              label={t("account.notificationSettings")}
              note={t("account.notificationSettingsNote")}
              href={localizedHref("/me/notification-settings")}
            />
            <Row
              icon={MessageSquare}
              label={t("account.myComments")}
              note={t("account.myCommentsNote")}
              href={localizedHref("/user/comments")}
            />
            <Row
              icon={UserRound}
              label={t("account.profile")}
              note={t("account.profileNote")}
              href={localizedHref("/user/profile")}
            />
            <Row
              icon={LogOut}
              label={t("account.logout")}
              href={authLogoutUrl()}
              danger
              last
            />
          </div>
        </div>
      ) : (
        <div className="mb-4 rounded-2xl border border-border/50 bg-card/60 p-4">
          <div className="flex items-center gap-3">
            <span className="flex size-12 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground">
              <UserRound className="size-6" />
            </span>
            <div className="min-w-0">
              <div className="font-display text-base font-bold">{t("account.notSignedIn")}</div>
              <div className="mt-0.5 text-[0.7rem] leading-relaxed text-muted-foreground">
                {t("account.signInForFeatures")}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={login}
            className="mt-4 flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-primary text-sm font-bold text-primary-foreground transition-transform active:scale-[0.99]"
          >
            <UserRound className="size-4" />
            {t("account.signInRegister")}
          </button>
        </div>
      )}

      {/* ── Site card ─────────────────────────────────────────────── */}
      <div className="mb-4 rounded-2xl border border-border/50 bg-card/60 p-4">
        <div className="flex items-center gap-3">
          {avatarUrl ? (
            <img
              src={avatarUrl}
              alt={siteName}
              className="size-12 shrink-0 rounded-full object-cover"
              loading="lazy"
              referrerPolicy="no-referrer"
            />
          ) : (
            <span className="flex size-12 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-primary to-mint-600 text-lg font-bold text-primary-foreground">
              {siteName.charAt(0)}
            </span>
          )}
          <div className="min-w-0">
            <div className="truncate font-display text-base font-bold">
              {siteName}
            </div>
            {slogan && (
              <div className="mt-0.5 break-words text-[0.7rem] leading-relaxed text-muted-foreground">
                {slogan}
              </div>
            )}
          </div>
        </div>
        <div className="mt-4 grid grid-cols-3 gap-2 border-t border-border/35 pt-3">
          {statItems.map((item) => (
            <div key={item.label} className="text-center">
              <div className="font-display text-lg font-bold text-foreground">
                {item.value}
              </div>
              <div className="mt-0.5 text-[0.65rem] uppercase tracking-[0.14em] text-muted-foreground">
                {item.label}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* ── Menu entries ──────────────────────────────────────────── */}
      <div className="mb-2 px-1 text-[0.65rem] font-bold uppercase tracking-[0.22em] text-muted-foreground">
        {t("account.menu")}
      </div>
      <div className="overflow-hidden rounded-2xl border border-border/50 bg-card/60">
        {menuEntries(friendsUrl, aboutUrl).map((entry, index, list) => (
          <Row
            key={entry.key}
            icon={entry.icon}
            label={entry.key}
            note={entry.note}
            href={entry.href}
            accent={entry.accent}
            onClick={entry.action === "settings" ? openSettings : undefined}
            last={index === list.length - 1}
          />
        ))}
      </div>

      <p className="mt-6 pb-2 text-center text-[0.65rem] leading-relaxed text-muted-foreground/70">
        {siteName} · {t("account.mobileWebApp")}
      </p>
    </div>
  );
}

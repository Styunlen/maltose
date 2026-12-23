"use client";

import * as React from "react";
import {
  ArrowLeft,
  BellRing,
  Inbox,
  Loader2,
  Mail,
  MessageSquareReply,
  MailX,
  SmilePlus,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { toast } from "@/lib/toast";
import { BrowserClientError } from "@/api/web/client";
import {
  fetchNotificationPreferences,
  fetchNotificationSettings,
  saveNotificationPreferences,
  saveNotificationSubscription,
} from "@/api/web/notifications";
import { localizedHref } from "@/lib/i18n";
import { messages as t } from "@/lib/i18n/account";
import type {
  NotificationPreferences,
  NotificationSubscription,
} from "@/lib/notifications";

function Toggle({
  checked,
  disabled,
  label,
  onChange,
}: {
  checked: boolean;
  disabled?: boolean;
  label: string;
  onChange: () => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={onChange}
      className={cn(
        "group inline-flex h-6 w-10 shrink-0 items-center rounded-full border border-border p-0.5 outline-none transition-[background-color,border-color,box-shadow] duration-200 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:opacity-50",
        checked ? "bg-primary" : "bg-secondary",
      )}
    >
      <span
        className={cn(
          "size-5 rounded-full bg-background shadow-sm transition-transform duration-200",
          checked ? "translate-x-4" : "translate-x-0",
        )}
      />
    </button>
  );
}

export default function NotificationSettings() {
  const [items, setItems] = React.useState<NotificationSubscription[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState("");
  const [saving, setSaving] = React.useState<number | null>(null);
  const [prefs, setPrefs] = React.useState<NotificationPreferences>({
    reactionInSite: true,
    reactionEmail: false,
  });
  const [prefsLoading, setPrefsLoading] = React.useState(true);
  const [prefsError, setPrefsError] = React.useState("");
  const [savingPref, setSavingPref] =
    React.useState<keyof NotificationPreferences | null>(null);

  React.useEffect(() => {
    let cancelled = false;
    fetchNotificationSettings()
      .then((data) => {
        if (cancelled) return;
        setItems(Array.isArray(data?.subscriptions) ? data.subscriptions : []);
      })
      .catch((err) => {
        if (!cancelled) {
          setError(
            err instanceof Error && err.message ? err.message : t("account.readSubscriptionsFailed"),
          );
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  React.useEffect(() => {
    let cancelled = false;
    fetchNotificationPreferences()
      .then((data) => {
        if (cancelled) return;
        if (data?.preferences) setPrefs(data.preferences);
      })
      .catch((err) => {
        if (!cancelled) {
          setPrefsError(
            err instanceof Error && err.message
              ? err.message
              : t("account.readInteractionPreferencesFailed"),
          );
        }
      })
      .finally(() => {
        if (!cancelled) setPrefsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const updatePreference = async (
    field: keyof NotificationPreferences,
    value: boolean,
  ) => {
    setPrefsError("");
    setSavingPref(field);
    const previous = prefs;
    setPrefs((current) => ({ ...current, [field]: value }));
    try {
      const data = await saveNotificationPreferences({ [field]: value });
      if (!data?.preferences) {
        throw new Error(data?.error || t("account.saveFailed"));
      }
      setPrefs(data.preferences);
      toast.success(t("account.interactionSettingsSaved"));
    } catch (err) {
      setPrefs(previous);
      if (!(err instanceof BrowserClientError)) {
        toast.error(t("account.saveFailedTitle"), err instanceof Error ? err.message : undefined);
      }
    } finally {
      setSavingPref(null);
    }
  };

  const update = async (
    item: NotificationSubscription,
    fields: { emailReply?: boolean; emailPost?: boolean },
  ) => {
    setSaving(item.postId);
    const previous = item;
    setItems((list) =>
      list.map((entry) =>
        entry.postId === item.postId ? { ...entry, ...fields } : entry,
      ),
    );
    try {
      const data = await saveNotificationSubscription({
        postId: item.postId,
        ...fields,
      });
      if (!data?.subscription) {
        throw new Error(data?.error || t("account.saveFailed"));
      }
      setItems((list) =>
        list.map((entry) =>
          entry.postId === item.postId ? data.subscription! : entry,
        ),
      );
      toast.success(t("account.emailSettingsSaved"));
    } catch (err) {
      setItems((list) =>
        list.map((entry) => (entry.postId === item.postId ? previous : entry)),
      );
      if (!(err instanceof BrowserClientError)) {
        toast.error(t("account.saveFailedTitle"), err instanceof Error ? err.message : undefined);
      }
    } finally {
      setSaving(null);
    }
  };

  return (
    <div className="mx-auto w-full max-w-2xl pb-16">
      <div className="mb-4 flex items-center gap-2">
        <a
          href={localizedHref("/me")}
          aria-label={t("account.backToMe")}
          className="hidden size-8 items-center justify-center rounded-xl text-muted-foreground transition-colors hover:bg-muted hover:text-foreground md:flex"
        >
          <ArrowLeft className="size-4" />
        </a>
        <h1 className="font-display text-xl font-bold">{t("account.notificationSettings")}</h1>
        <a
          href={localizedHref("/me/notifications")}
          className="ml-auto flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-xs font-semibold text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
        >
          <Inbox className="size-3.5" />
          {t("account.notificationCenter")}
        </a>
      </div>

      <div className="mb-4 rounded-2xl border border-border/50 bg-card/60 p-4">
        <div className="flex items-start gap-3">
          <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary/12 text-primary">
            <BellRing className="size-4" />
          </span>
          <div className="min-w-0 text-xs leading-6 text-muted-foreground">
            {t("account.manageEmailIntro")}
          </div>
        </div>
      </div>

      <div className="mb-4 rounded-2xl border border-border/50 bg-card/60 p-4">
        <div className="mb-3 flex items-start gap-3">
          <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary/12 text-primary">
            <SmilePlus className="size-4" />
          </span>
          <div className="min-w-0">
            <div className="text-sm font-semibold">{t("account.interactionNotifications")}</div>
            <div className="mt-0.5 text-xs leading-6 text-muted-foreground">
              {t("account.interactionIntro")}
            </div>
          </div>
        </div>
        {prefsLoading ? (
          <div className="flex items-center gap-2 py-2 text-xs text-muted-foreground">
            <Loader2 className="size-3.5 animate-spin" /> {t("account.loading")}
          </div>
        ) : (
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-3 rounded-xl bg-muted/40 p-3">
              <div className="flex min-w-0 items-center gap-2">
                <BellRing className="size-4 shrink-0 text-muted-foreground" />
                <div className="min-w-0">
                  <div className="text-xs font-semibold">{t("account.inSiteNotifications")}</div>
                  <div className="text-[0.65rem] text-muted-foreground">
                    {t("account.inSiteNotificationDetail")}
                  </div>
                </div>
              </div>
              <Toggle
                checked={prefs.reactionInSite}
                disabled={savingPref !== null}
                label={t("account.interactionInSiteLabel")}
                onChange={() =>
                  void updatePreference("reactionInSite", !prefs.reactionInSite)
                }
              />
            </div>
            <div className="flex items-center justify-between gap-3 rounded-xl bg-muted/40 p-3">
              <div className="flex min-w-0 items-center gap-2">
                <Mail className="size-4 shrink-0 text-muted-foreground" />
                <div className="min-w-0">
                  <div className="text-xs font-semibold">{t("account.emailNotifications")}</div>
                  <div className="text-[0.65rem] text-muted-foreground">
                    {t("account.emailNotificationDetail")}
                  </div>
                </div>
              </div>
              <Toggle
                checked={prefs.reactionEmail}
                disabled={savingPref !== null}
                label={t("account.interactionEmailLabel")}
                onChange={() =>
                  void updatePreference("reactionEmail", !prefs.reactionEmail)
                }
              />
            </div>
          </div>
        )}
        {prefsError && (
          <div className="mt-2 text-xs text-destructive">{prefsError}</div>
        )}
      </div>

      {error && (
        <div className="mb-3 rounded-xl border border-destructive/30 bg-destructive/[0.06] px-3 py-2 text-xs text-destructive">
          {error}
        </div>
      )}

      {loading ? (
        <div className="flex items-center justify-center gap-2 py-16 text-xs text-muted-foreground">
          <Loader2 className="size-4 animate-spin" /> {t("account.loading")}
        </div>
      ) : items.length === 0 ? (
        <div className="flex flex-col items-center gap-2 rounded-2xl border border-border/50 bg-card/60 py-16 text-center text-xs text-muted-foreground">
          <MailX className="size-6" />
          {t("account.noSubscriptions")}
          <span className="mt-1 text-[0.65rem] text-muted-foreground/70">
            {t("account.autoSubscribeIntro")}
          </span>
        </div>
      ) : (
        <ul className="space-y-3">
          {items.map((item) => {
            const busy = saving === item.postId;
            return (
              <li
                key={item.postId}
                className="rounded-2xl border border-border/50 bg-card/60 p-4"
              >
                <div className="flex items-start gap-2">
                  <a
                    href={localizedHref(item.postUrl)}
                    className="min-w-0 flex-1 truncate text-sm font-semibold transition-colors hover:text-primary"
                  >
                    {item.postTitle}
                  </a>
                  {busy && (
                    <Loader2 className="mt-0.5 size-3.5 animate-spin text-muted-foreground" />
                  )}
                </div>
                <div className="mt-3 space-y-2 border-t border-border/35 pt-3">
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-2">
                      <MessageSquareReply className="size-4 shrink-0 text-muted-foreground" />
                      <div className="min-w-0">
                        <div className="text-xs font-semibold">
                          {t("account.emailOnReply")}
                        </div>
                        <div className="text-[0.65rem] text-muted-foreground">
                          {t("account.replyEmailDetail")}
                        </div>
                      </div>
                    </div>
                    <Toggle
                      checked={item.emailReply}
                      disabled={busy}
                      label={`${item.postTitle}: ${t("account.replyEmailLabel")}`}
                      onChange={() =>
                        void update(item, { emailReply: !item.emailReply })
                      }
                    />
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-2">
                      <Mail className="size-4 shrink-0 text-muted-foreground" />
                      <div className="min-w-0">
                        <div className="text-xs font-semibold">
                          {t("account.emailOnNewComment")}
                        </div>
                        <div className="text-[0.65rem] text-muted-foreground">
                          {t("account.newCommentsEmailDetail")}
                        </div>
                      </div>
                    </div>
                    <Toggle
                      checked={item.emailPost}
                      disabled={busy}
                      label={`${item.postTitle}: ${t("account.newCommentsEmailLabel")}`}
                      onChange={() =>
                        void update(item, { emailPost: !item.emailPost })
                      }
                    />
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

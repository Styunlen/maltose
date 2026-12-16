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
    fetch("/api/notifications/settings", { cache: "no-store" })
      .then(async (res) => {
        const data = await res.json();
        if (cancelled) return;
        if (!res.ok) {
          setError(data?.error || "读取订阅失败");
          return;
        }
        setItems(Array.isArray(data?.subscriptions) ? data.subscriptions : []);
      })
      .catch(() => {
        if (!cancelled) setError("网络异常，请稍后重试");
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
    fetch("/api/notifications/preferences", { cache: "no-store" })
      .then(async (res) => {
        const data = await res.json();
        if (cancelled) return;
        if (!res.ok) {
          setPrefsError(data?.error || "读取互动通知偏好失败");
          return;
        }
        if (data?.preferences) setPrefs(data.preferences);
      })
      .catch(() => {
        if (!cancelled) setPrefsError("网络异常，请稍后重试");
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
      const res = await fetch("/api/notifications/preferences", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ [field]: value }),
      });
      const data = await res.json();
      if (!res.ok || !data?.preferences) {
        throw new Error(data?.error || "保存失败");
      }
      setPrefs(data.preferences);
      toast.success("互动通知设置已保存");
    } catch (err) {
      setPrefs(previous);
      toast.error("保存失败", err instanceof Error ? err.message : undefined);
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
      const res = await fetch("/api/notifications/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ postId: item.postId, ...fields }),
      });
      const data = await res.json();
      if (!res.ok || !data?.subscription) {
        throw new Error(data?.error || "保存失败");
      }
      setItems((list) =>
        list.map((entry) =>
          entry.postId === item.postId ? data.subscription : entry,
        ),
      );
      toast.success("邮件通知设置已保存");
    } catch (err) {
      setItems((list) =>
        list.map((entry) => (entry.postId === item.postId ? previous : entry)),
      );
      toast.error("保存失败", err instanceof Error ? err.message : undefined);
    } finally {
      setSaving(null);
    }
  };

  return (
    <div className="mx-auto w-full max-w-2xl pb-16">
      <div className="mb-4 flex items-center gap-2">
        <a
          href="/me"
          aria-label="返回我的"
          className="hidden size-8 items-center justify-center rounded-xl text-muted-foreground transition-colors hover:bg-muted hover:text-foreground md:flex"
        >
          <ArrowLeft className="size-4" />
        </a>
        <h1 className="font-display text-xl font-bold">通知设置</h1>
        <a
          href="/me/notifications"
          className="ml-auto flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-xs font-semibold text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
        >
          <Inbox className="size-3.5" />
          消息中心
        </a>
      </div>

      <div className="mb-4 rounded-2xl border border-border/50 bg-card/60 p-4">
        <div className="flex items-start gap-3">
          <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary/12 text-primary">
            <BellRing className="size-4" />
          </span>
          <div className="min-w-0 text-xs leading-6 text-muted-foreground">
            站内消息会一直保留，不受这里的开关影响。关闭邮件后仍可在消息中心查看；
            随时可以在这里或邮件底部重新打开。
          </div>
        </div>
      </div>

      <div className="mb-4 rounded-2xl border border-border/50 bg-card/60 p-4">
        <div className="mb-3 flex items-start gap-3">
          <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary/12 text-primary">
            <SmilePlus className="size-4" />
          </span>
          <div className="min-w-0">
            <div className="text-sm font-semibold">互动通知</div>
            <div className="mt-0.5 text-xs leading-6 text-muted-foreground">
              有人给文章、评论或说说添加 reaction 时通知你。
            </div>
          </div>
        </div>
        {prefsLoading ? (
          <div className="flex items-center gap-2 py-2 text-xs text-muted-foreground">
            <Loader2 className="size-3.5 animate-spin" /> 加载中…
          </div>
        ) : (
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-3 rounded-xl bg-muted/40 p-3">
              <div className="flex min-w-0 items-center gap-2">
                <BellRing className="size-4 shrink-0 text-muted-foreground" />
                <div className="min-w-0">
                  <div className="text-xs font-semibold">站内通知</div>
                  <div className="text-[0.65rem] text-muted-foreground">
                    有人给我的内容添加反应时发送站内消息
                  </div>
                </div>
              </div>
              <Toggle
                checked={prefs.reactionInSite}
                disabled={savingPref !== null}
                label="互动站内通知"
                onChange={() =>
                  void updatePreference("reactionInSite", !prefs.reactionInSite)
                }
              />
            </div>
            <div className="flex items-center justify-between gap-3 rounded-xl bg-muted/40 p-3">
              <div className="flex min-w-0 items-center gap-2">
                <Mail className="size-4 shrink-0 text-muted-foreground" />
                <div className="min-w-0">
                  <div className="text-xs font-semibold">邮件通知</div>
                  <div className="text-[0.65rem] text-muted-foreground">
                    5 分钟内的多条互动会合并成一封邮件，可随时退订
                  </div>
                </div>
              </div>
              <Toggle
                checked={prefs.reactionEmail}
                disabled={savingPref !== null}
                label="互动邮件通知"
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
          <Loader2 className="size-4 animate-spin" /> 加载中…
        </div>
      ) : items.length === 0 ? (
        <div className="flex flex-col items-center gap-2 rounded-2xl border border-border/50 bg-card/60 py-16 text-center text-xs text-muted-foreground">
          <MailX className="size-6" />
          还没有订阅任何文章
          <span className="mt-1 text-[0.65rem] text-muted-foreground/70">
            在文章下发表评论后会自动订阅这篇文章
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
                    href={item.postUrl}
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
                          有人回复我时发邮件
                        </div>
                        <div className="text-[0.65rem] text-muted-foreground">
                          你在该文章的评论被回复时发送
                        </div>
                      </div>
                    </div>
                    <Toggle
                      checked={item.emailReply}
                      disabled={busy}
                      label={`${item.postTitle}：回复邮件`}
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
                          这篇文章有新评论时发邮件
                        </div>
                        <div className="text-[0.65rem] text-muted-foreground">
                          同一篇文章 5 分钟内的多条评论会合并成一封
                        </div>
                      </div>
                    </div>
                    <Toggle
                      checked={item.emailPost}
                      disabled={busy}
                      label={`${item.postTitle}：新评论邮件`}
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

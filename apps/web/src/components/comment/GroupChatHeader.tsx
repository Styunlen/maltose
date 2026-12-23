"use client";

import * as React from "react";
import { t } from "@/lib/i18n/discussion";
import MemberPanel, {
  MemberAvatar,
  type GroupMember,
  type CommentViewer,
} from "./MemberPanel";

/**
 * Group-chat header (ADR-0051). Renders the site-configured room title, the
 * `N 位成员 · M 条消息` subtitle and a stack of the most recent commenters'
 * avatars (5 + overflow, self pinned first when the viewer has commented).
 * Clicking the stack opens the member panel. Empty/closed states degrade to
 * counts only (the closed notice is shown here, matching the spec's "header
 * stays, composer shows the closed message" split — the composer itself is
 * owned by the main session).
 */
export interface GroupChatHeaderProps {
  /** Site-configured group title (defaults to `群聊` upstream). */
  title: string;
  memberCount: number;
  messageCount: number;
  members: GroupMember[];
  viewerHasCommented: boolean;
  viewer?: CommentViewer | null;
  /** `"open"` / `"closed"` / `"comments"` / custom. */
  commentStatus?: string;
  siteOwnerUserIds?: number[];
  onJoin?: () => void;
}

function isViewerMember(member: GroupMember, viewer?: CommentViewer | null) {
  if (!viewer) return false;
  if (viewer.databaseId != null && member.databaseId != null) {
    return member.databaseId === viewer.databaseId;
  }
  if (viewer.name != null) return member.name === viewer.name;
  return false;
}

export default function GroupChatHeader({
  title,
  memberCount,
  messageCount,
  members,
  viewerHasCommented,
  viewer,
  commentStatus = "open",
  siteOwnerUserIds,
  onJoin,
}: GroupChatHeaderProps) {
  const [open, setOpen] = React.useState(false);

  const self = viewerHasCommented && viewer ? viewer : null;
  const others = members.filter((m) => !isViewerMember(m, viewer));
  const shownOthers = others.slice(0, self ? 4 : 5);
  const shownCount = (self ? 1 : 0) + shownOthers.length;
  const extra = memberCount - shownCount;

  const closed = commentStatus !== "open";

  return (
    <div className="relative">
      <header className="flex items-center justify-between gap-4 border-b border-border pb-3.5">
        <div className="flex flex-col gap-0.5">
          <span className="text-lg font-extrabold tracking-tight">{title}</span>
          <span className="text-xs text-muted-foreground">
            <b className="font-bold text-foreground">{memberCount}</b> {t(memberCount === 1 ? "memberSuffixOne" : "memberSuffixMany")} ·{" "}
            <b className="font-bold text-foreground">{messageCount}</b> {t(messageCount === 1 ? "messageOne" : "messageMany", { count: messageCount })}
            {closed && <span className="ml-2">{t("groupClosed")}</span>}
          </span>
        </div>

        {members.length > 0 && (
          <button
            type="button"
            className="group flex items-center gap-2"
            onClick={() => setOpen(true)}
            aria-haspopup="dialog"
            aria-expanded={open}
            aria-label={t("viewMembers")}
            title={t("viewMember")}
          >
            <span className="flex -space-x-2">
              {self && (
                <MemberAvatar
                  name={self.name ?? t("me")}
                  avatarUrl={self.avatarUrl}
                  size={28}
                  className="border-2 border-card ring-1 ring-border"
                />
              )}
              {shownOthers.map((m, index) => (
                <MemberAvatar
                  key={`${m.databaseId ?? "guest"}:${m.name}:${m.lastActiveAt}:${index}`}
                  name={m.name}
                  avatarUrl={m.avatarUrl}
                  size={28}
                  className="border-2 border-card ring-1 ring-border"
                />
              ))}
              {extra > 0 && (
                <span className="flex size-7 items-center justify-center rounded-full border-2 border-card bg-muted text-[0.62rem] font-semibold text-muted-foreground">
                  +{extra}
                </span>
              )}
            </span>
            <span className="text-[0.72rem] text-muted-foreground transition-colors group-hover:text-primary">
              {t("viewMember")}
            </span>
          </button>
        )}
      </header>

      <MemberPanel
        open={open}
        onClose={() => setOpen(false)}
        members={members}
        viewerHasCommented={viewerHasCommented}
        viewer={viewer}
        siteOwnerUserIds={siteOwnerUserIds}
        onJoin={onJoin}
      />
    </div>
  );
}

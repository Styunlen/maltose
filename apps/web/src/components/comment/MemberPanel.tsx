"use client";

import * as React from "react";
import { t } from "@/lib/i18n/discussion";
import { cn } from "@/lib/utils";

/**
 * Group-chat member panel (ADR-0051). A "member" is a distinct commenter —
 * never a fake online presence. The panel only shows who has spoken here
 * (name / avatar / message count / last activity / 博主 / 我). No online
 * status, no levels.
 *
 * Desktop renders an anchored 300px popover; mobile renders a bottom sheet.
 * This period only displays members ("只看 TA" is intentionally out of scope).
 */

export interface GroupMember {
  databaseId?: number | null;
  name: string;
  avatarUrl?: string | null;
  messageCount: number;
  /** Pre-formatted relative label, e.g. `刚刚` / `2 小时前`. */
  lastActiveAt: string;
}

export interface CommentViewer {
  databaseId?: number | null;
  name?: string | null;
  email?: string | null;
  avatarUrl?: string | null;
}

export interface MemberPanelProps {
  members: GroupMember[];
  viewerHasCommented: boolean;
  viewer?: CommentViewer | null;
  siteOwnerUserIds?: number[];
  onJoin?: () => void;
  open: boolean;
  onClose: () => void;
}

const AVATAR_PALETTE = [
  "#ffb4a2",
  "#a5c8ff",
  "#ffd6a5",
  "#b8f2d0",
  "#f6c8e8",
  "#ffd6e0",
  "#c8e6ff",
  "#d6e8b8",
  "#f9d29d",
  "#c9b6ff",
];

/** Deterministic pastel fallback color for a member avatar. */
export function avatarColorFor(name: string): string {
  let hash = 0;
  for (let i = 0; i < name.length; i++) {
    hash = (hash * 31 + name.charCodeAt(i)) >>> 0;
  }
  return AVATAR_PALETTE[hash % AVATAR_PALETTE.length];
}

export function MemberAvatar({
  name,
  avatarUrl,
  size = 32,
  className,
}: {
  name: string;
  avatarUrl?: string | null;
  size?: number;
  className?: string;
}) {
  const style = { width: size, height: size, fontSize: Math.max(9, size * 0.4) };
  if (avatarUrl) {
    return (
      <img
        src={avatarUrl}
        alt={name}
        loading="lazy"
        decoding="async"
        className={cn("shrink-0 rounded-full object-cover", className)}
        style={style}
      />
    );
  }
  return (
    <span
      className={cn(
        "flex shrink-0 items-center justify-center rounded-full font-bold text-black",
        className,
      )}
      style={{ ...style, backgroundColor: avatarColorFor(name) }}
      aria-hidden="true"
    >
      {name.charAt(0).toUpperCase()}
    </span>
  );
}

function isViewerMember(member: GroupMember, viewer?: CommentViewer | null) {
  if (!viewer) return false;
  if (viewer.databaseId != null && member.databaseId != null) {
    return member.databaseId === viewer.databaseId;
  }
  if (viewer.name != null) return member.name === viewer.name;
  return false;
}

function isOwnerMember(
  member: GroupMember,
  siteOwnerUserIds?: number[],
): boolean {
  return (
    member.databaseId != null &&
    (siteOwnerUserIds ?? []).includes(member.databaseId)
  );
}

function MemberRow({
  member,
  isViewer,
  isOwner,
}: {
  member: GroupMember;
  isViewer: boolean;
  isOwner: boolean;
}) {
  return (
    <li
      className={cn(
        "flex items-center gap-2.5 rounded-lg px-2.5 py-2 hover:bg-muted",
        isViewer && "bg-primary/10",
      )}
    >
      <MemberAvatar
        name={member.name}
        avatarUrl={member.avatarUrl}
        size={34}
      />
      <span className="flex min-w-0 items-center gap-1.5 text-[0.82rem] font-semibold">
        <span className="truncate">{member.name}</span>
        {isOwner && (
          <span className="shrink-0 rounded-full bg-mint-100 px-1.5 py-px text-[0.62rem] font-semibold leading-4 text-mint-700">
            {t("authorBlogOwner")}
          </span>
        )}
        {isViewer && (
          <span className="shrink-0 rounded-full bg-primary/15 px-1.5 py-px text-[0.62rem] font-semibold leading-4 text-primary">
            {t("me")}
          </span>
        )}
      </span>
      <span className="ml-auto shrink-0 whitespace-nowrap text-[0.72rem] text-muted-foreground">
        {t(member.messageCount === 1 ? "messageOne" : "messageMany", { count: member.messageCount })} · {member.lastActiveAt}
      </span>
    </li>
  );
}

function MemberPanelBody({
  members,
  viewerHasCommented,
  viewer,
  siteOwnerUserIds,
  onJoin,
  onClose,
  closeRef,
}: {
  members: GroupMember[];
  viewerHasCommented: boolean;
  viewer?: CommentViewer | null;
  siteOwnerUserIds?: number[];
  onJoin?: () => void;
  onClose: () => void;
  closeRef?: React.Ref<HTMLButtonElement>;
}) {
  const joinLabel = viewer ? t("joinAsViewer") : t("loginToJoin");
  return (
    <>
      <div className="flex shrink-0 items-center gap-2 border-b border-border px-4 py-3">
        <span className="text-sm font-bold">{t("groupMembers")}</span>
        <span className="text-xs text-muted-foreground">
          {t(members.length === 1 ? "memberCountOne" : "memberCountMany", { count: members.length })}
        </span>
        <button
          ref={closeRef}
          type="button"
          onClick={onClose}
          aria-label={t("close")}
          className="ml-auto flex size-7 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-primary/10 hover:text-primary"
        >
          ✕
        </button>
      </div>

      {!viewerHasCommented && (
        <div className="mx-3 my-2 shrink-0 rounded-lg border border-primary/30 bg-primary/10 px-2.5 py-2 text-xs text-foreground">
          {t("notJoined")}
          {onJoin && (
            <>
              {" "}
              <button
                type="button"
                onClick={onJoin}
                className="font-bold text-primary hover:underline"
              >
                {joinLabel}
              </button>
            </>
          )}
        </div>
      )}

      <ul
        data-lenis-prevent
        className="min-h-0 flex-1 touch-pan-y overflow-y-auto overscroll-contain p-2"
      >
        {members.map((m, index) => (
          <MemberRow
            key={`${m.databaseId ?? "guest"}:${m.name}:${m.lastActiveAt}:${index}`}
            member={m}
            isViewer={isViewerMember(m, viewer)}
            isOwner={isOwnerMember(m, siteOwnerUserIds)}
          />
        ))}
      </ul>
    </>
  );
}

export default function MemberPanel({
  members,
  viewerHasCommented,
  viewer,
  siteOwnerUserIds,
  onJoin,
  open,
  onClose,
}: MemberPanelProps) {
  const desktopCloseRef = React.useRef<HTMLButtonElement>(null);
  const mobileCloseRef = React.useRef<HTMLButtonElement>(null);

  React.useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKeyDown);
    // Move focus into the visible dialog (desktop popover vs mobile sheet).
    const isMobile = window.matchMedia("(max-width: 767px)").matches;
    (isMobile ? mobileCloseRef : desktopCloseRef).current?.focus();
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const shared = { members, viewerHasCommented, viewer, siteOwnerUserIds, onJoin };

  return (
    <>
      {/* Desktop: anchored popover (300px). The header renders us inside a
          `relative` container, so `absolute right-0 top-full` anchors below
          the avatar strip. */}
      <div
        role="dialog"
        aria-label={t("groupMembers")}
        className="absolute right-0 top-full z-50 mt-2 hidden w-[300px] max-h-[60vh] flex-col overflow-hidden rounded-2xl border border-border bg-background/95 shadow-xl backdrop-blur-lg md:flex"
      >
        <MemberPanelBody
          {...shared}
          onClose={onClose}
          closeRef={desktopCloseRef}
        />
      </div>

      {/* Mobile: bottom sheet. */}
      <div
        role="dialog"
        aria-modal="true"
        aria-label={t("groupMembers")}
        className="fixed inset-0 z-50 md:hidden"
      >
        <div
          className="absolute inset-0 bg-black/50 backdrop-blur-[2px]"
          onClick={onClose}
          aria-hidden="true"
        />
        <div className="absolute inset-x-0 bottom-0 flex max-h-[78dvh] flex-col rounded-t-3xl border-t border-border bg-background pb-[env(safe-area-inset-bottom,0px)] shadow-[0_-20px_60px_rgba(0,0,0,0.3)]">
          <div className="mx-auto mt-2 h-1 w-10 rounded-full bg-border" />
          <MemberPanelBody
            {...shared}
            onClose={onClose}
            closeRef={mobileCloseRef}
          />
        </div>
      </div>
    </>
  );
}

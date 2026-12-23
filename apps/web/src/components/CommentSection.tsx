"use client";

import * as React from "react";
import { commentDateValue } from "@maltose/core/time";
import { formatCommentTime } from "@/lib/relative-time";
import ConfirmDialog from "@/components/ConfirmDialog";
import ErrorBoundary from "@/components/ErrorBoundary";
import { CommentTooltipProvider } from "@/components/comment/CommentTooltipProvider";
import { CommentReactionSummaryProvider } from "@/components/comment/comment-reaction-context";
import type { ReactionSummary } from "@/api/shared/reactions";
import GroupChatHeader from "@/components/comment/GroupChatHeader";
import CommentComposerGate from "@/components/comment/CommentComposerGate";
import { VirtualCommentList } from "@/components/comment/VirtualCommentList";
import { StaticCommentList } from "@/components/comment/StaticCommentList";
import type { GroupMember } from "@/components/comment/MemberPanel";
import {
  useCommentEditing,
  startCommentEdit,
  cancelCommentEdit,
  type EditScope,
} from "@/stores/comment-ui-store";
import {
  applyAuthoritativeCounts,
  applyFetchedCounts,
  buildCommentMap,
  countMapsFromRows,
  type CommentCountMaps,
  type FlatComment,
} from "@maltose/core/comment";
import { CommentUiProvider } from "@/components/comment/CommentUiContext";
import { ReplyPopupModal } from "@/components/comment/ReplyPopupModal";
import {
  COMMENT_BY_ID_QUERY,
  COMMENT_CHILDREN_QUERY,
  LATEST_COMMENTS_QUERY,
  NEWER_COMMENTS_QUERY,
  OLDER_COMMENTS_QUERY,
  mergeCommentLists,
  normalizeCommentNodes,
} from "@/components/comment/comment-fetch";
import {
  deleteComment,
  rebindComment,
  requestCommentGraphQL,
} from "@/api/web/comments";
import { loadCommentSubtree } from "@/components/comment/comment-subtree";
import {
  hydratePageComments,
  refreshPageComments,
} from "@/stores/page-data-store";
import {
  closeCommentDiscussion,
  commentDiscussionStore,
  openCommentDiscussion,
  refreshCommentDiscussion,
} from "@/stores/comment-ui-store";
// Client-side markdown rendering for dynamic comment refresh
import { marked } from "marked";
import DOMPurify from "dompurify";
import { ChevronDown, Pencil, Undo2 } from "lucide-react";
import { scrollToElement, scrollToY } from "@/lib/scroll";
import { subscribePostEvents } from "@/lib/post-events";
import { applyReactionEvent } from "@/stores/reaction-store";
import { t as dt } from "@/lib/i18n/discussion";
import {
  clearCommentReturn,
  getCommentReturn,
  useCommentReturn,
} from "@/lib/comment-return";
import {
  clearCommentAuthReturn,
  peekCommentAuthReturn,
} from "@/lib/comment-auth-return";

/** Mobile-only preference: docked composer collapsed into the 写评论 button. */
const COMPOSER_COLLAPSED_KEY = "maltose-composer-collapsed";

interface Props {
  comments: any[];
  commentCount: number;
  commentStatus: string;
  postUri?: string;
  postDatabaseId?: number;
  user?: {
    sub: string;
    email?: string;
    name?: string;
    preferred_username?: string;
  } | null;
  currentUserId?: number | null;
  /** Blogger WP user ids (comma-separated env); any match gets the 博主 badge. */
  siteOwnerUserIds?: number[];
  /** All block clientIds in the article (ADR-0036 P3 orphan detection). */
  blockClientIds?: string[];
  /** Site-level default for comment edit-history visibility. */
  historyPublicDefault?: boolean;
  /** Latest-window Relay pageInfo for the bidirectional comment list. */
  commentsPageInfo?: {
    hasNextPage?: boolean;
    hasPreviousPage?: boolean;
    startCursor?: string | null;
    endCursor?: string | null;
  } | null;
  /** 站长配置的群聊标题；默认「群聊」。 */
  groupTitle?: string;
  /** OTP 加入卡副句；默认见 CommentAuthCard。 */
  groupJoinCopy?: string;
  /** 「加入群聊」按钮文案；默认见 CommentAuthCard。 */
  groupJoinLabel?: string;
  /** WP 侧群聊聚合；缺失时从当前评论窗口推导。 */
  groupMeta?: {
    memberCount?: number;
    messageCount?: number;
    members?: GroupMember[];
    viewerHasCommented?: boolean;
  } | null;
  /** Direct reply counts keyed by parent comment id (independent of window). */
  commentReplyCounts?: Map<number, number> | null;
  /** Descendant counts (subtree) keyed by comment id. */
  commentSubtreeCounts?: Map<number, number> | null;
  /** Public SSR reaction summaries for initially rendered comments. */
  initialReactionSummaries?: Record<number, ReactionSummary> | null;
}

/* ─── Main Component ─── */
export default function CommentSection({
  comments: rawComments,
  commentCount,
  commentStatus,
  postUri,
  postDatabaseId,
  user,
  currentUserId,
  siteOwnerUserIds,
  blockClientIds,
  historyPublicDefault = false,
  commentsPageInfo,
  groupTitle: groupTitleProp,
  groupJoinCopy,
  groupJoinLabel,
  groupMeta,
  commentReplyCounts,
  commentSubtreeCounts,
  initialReactionSummaries,
}: Props) {
  const scrollRef = React.useRef<HTMLDivElement>(null);
  // The virtualizer must mount with a real scroll element: TanStack only reads
  // `getScrollElement` once on mount, and the ref is attached after render.
  const [scrollElement, setScrollElement] = React.useState<HTMLDivElement | null>(
    null,
  );
  const setScrollNode = React.useCallback((node: HTMLDivElement | null) => {
    scrollRef.current = node;
    setScrollElement(node);
  }, []);
  const [showReturn, setShowReturn] = React.useState(false);
  const [pendingNewComments, setPendingNewComments] = React.useState(0);
  const atBottomRef = React.useRef(true);
  const scrollAfterRefreshRef = React.useRef(false);
  const ownCommentIdsRef = React.useRef<Set<number>>(new Set());
  const scrollAnimationRef = React.useRef<number | null>(null);
  const returningRef = React.useRef(false);
  const sectionRef = React.useRef<HTMLElement>(null);
  const dockRef = React.useRef<HTMLDivElement>(null);
  const composerFabRef = React.useRef<HTMLButtonElement>(null);
  const [composerDocked, setComposerDocked] = React.useState(false);
  // Mobile composer collapse (ADR-0055): persisted so a reader who tucked the
  // dock away does not get it back on reload. Desktop ignores the preference.
  const [composerCollapsed, setComposerCollapsed] = React.useState(false);
  const composerCollapsedRef = React.useRef(false);
  const [isMobileViewport, setIsMobileViewport] = React.useState(false);
  const focusAfterToggleRef = React.useRef<"fab" | "composer" | null>(null);

  // The collapse affordance only exists in the mobile dock layout (<768px), so
  // track that breakpoint here instead of relying on CSS alone (the button is
  // also the only way back, so it must never render on desktop).
  React.useEffect(() => {
    const mql = window.matchMedia("(max-width: 767px)");
    const sync = () => setIsMobileViewport(mql.matches);
    sync();
    mql.addEventListener("change", sync);
    return () => mql.removeEventListener("change", sync);
  }, []);

  // Restore the mobile preference after mount (SSR has no localStorage, and a
  // lazy initialiser would desync hydration).
  React.useEffect(() => {
    try {
      setComposerCollapsed(
        window.localStorage.getItem(COMPOSER_COLLAPSED_KEY) === "1",
      );
    } catch {
      // Private mode / storage disabled: keep the dock expanded.
    }
  }, []);

  const mobileComposerCollapsed = isMobileViewport && composerCollapsed;

  React.useEffect(() => {
    composerCollapsedRef.current = composerCollapsed;
  }, [composerCollapsed]);

  const setCollapsedPreference = React.useCallback(
    (collapsed: boolean) => {
      // Only queue a focus move for a real toggle; repeated calls (e.g. a reply
      // tap while already expanded) must not steal focus later.
      if (composerCollapsedRef.current !== collapsed) {
        focusAfterToggleRef.current = collapsed ? "fab" : "composer";
      }
      composerCollapsedRef.current = collapsed;
      setComposerCollapsed(collapsed);
      try {
        if (collapsed) {
          window.localStorage.setItem(COMPOSER_COLLAPSED_KEY, "1");
        } else {
          window.localStorage.removeItem(COMPOSER_COLLAPSED_KEY);
        }
      } catch {
        // Storage unavailable: the in-session state still applies.
      }
    },
    [],
  );

  // Move focus along with the toggle: collapsing lands on the 写评论 button,
  // expanding lands in the editor so the keyboard can come straight up.
  React.useLayoutEffect(() => {
    const target = focusAfterToggleRef.current;
    if (!target) return;
    focusAfterToggleRef.current = null;
    if (target === "fab") {
      composerFabRef.current?.focus();
      return;
    }
    const dock = dockRef.current;
    const input =
      dock?.querySelector<HTMLElement>(".cm-content") ??
      dock?.querySelector<HTMLElement>(
        "input, textarea, [contenteditable='true']",
      );
    input?.focus();
  }, [composerCollapsed]);

  const returnState = useCommentReturn();
  const [parentId, setParentId] = React.useState<number | null>(null);
  const [replyingTo, setReplyingTo] = React.useState<string | null>(null);
  // 待确认的编辑切换目标（当前有编辑态时点其他评论的编辑按钮 → 弹确认）
  const [pendingEdit, setPendingEdit] = React.useState<{
    id: string;
    scope: EditScope;
  } | null>(null);
  const { editingId } = useCommentEditing();
  const [localComments, setLocalComments] = React.useState(rawComments);
  const [countMaps, setCountMaps] = React.useState<CommentCountMaps>(() => ({
    direct: commentReplyCounts ?? new Map<number, number>(),
    subtree: commentSubtreeCounts ?? new Map<number, number>(),
  }));
  const [liveGroupMeta, setLiveGroupMeta] = React.useState<any>(
    groupMeta ?? null,
  );
  const groupMetaView = liveGroupMeta ?? groupMeta ?? null;
  React.useEffect(() => {
    hydratePageComments({ comments: rawComments, groupMeta });
  }, []);
  // Live comment count, adjusted on add/delete so the badge matches the list.
  const [liveCount, setLiveCount] = React.useState(commentCount);
  const [deleteTarget, setDeleteTarget] = React.useState<string | null>(null);
  // ADR-0036 P3: comment currently being re-bound to a new paragraph.
  const [rebinding, setRebinding] = React.useState<FlatComment | null>(null);
  // ── Bidirectional cursor pagination (ADR-0051) ─────────────────────────
  const initialPageInfo = commentsPageInfo ?? null;
  const [hasOlder, setHasOlder] = React.useState(
    Boolean(initialPageInfo?.hasNextPage),
  );
  const [hasNewer, setHasNewer] = React.useState(
    Boolean(initialPageInfo?.hasPreviousPage),
  );
  const [olderCursor, setOlderCursor] = React.useState<string | null>(
    initialPageInfo?.endCursor ?? null,
  );
  const [newerCursor, setNewerCursor] = React.useState<string | null>(() => {
    const ids = (rawComments as any[])
      .map((c) => c?.databaseId)
      .filter((id): id is number => typeof id === "number");
    return ids.length
      ? btoa(`arrayconnection:${Math.max(...ids)}`)
      : null;
  });
  const [loadingOlder, setLoadingOlder] = React.useState(false);
  const [loadingNewer, setLoadingNewer] = React.useState(false);
  const [errorOlder, setErrorOlder] = React.useState(false);
  const [errorNewer, setErrorNewer] = React.useState(false);
  const [highlightedId, setHighlightedId] = React.useState<number | null>(null);
  const initialCommentsRef = React.useRef(rawComments);
  const prependAnchorRef = React.useRef<{
    height: number;
    top: number;
    atBottom: boolean;
  } | null>(null);
  const jumpRef = React.useRef<(databaseId: number) => void>(() => {});

  // ADR-0036 P3: enter "pick a paragraph" mode — every commentable block gets
  // a temporary .block-rebind-target highlight; clicking one re-anchors the
  // orphan comment and clears the mode.
  const startRebind = React.useCallback((comment: FlatComment) => {
    setRebinding(comment);
    document.querySelectorAll("[data-block-id]").forEach((el) => {
      el.classList.add("block-rebind-target");
    });
  }, []);

  const cancelRebind = React.useCallback(() => {
    setRebinding(null);
    document.querySelectorAll(".block-rebind-target").forEach((el) => {
      el.classList.remove("block-rebind-target");
    });
  }, []);

  React.useEffect(() => {
    if (!rebinding) return;
    const onClick = (e: MouseEvent) => {
      const host = (e.target as HTMLElement).closest("[data-block-id]");
      if (!host) return;
      const clientId = (host as HTMLElement).dataset.blockId;
      if (!clientId) return;
      const snippet = (host.textContent ?? "")
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, 80);
      e.preventDefault();
      void rebindComment({
        commentDatabaseId: rebinding.databaseId,
        clientId,
        snippet,
      })
        .then((d) => {
          if (d.success) {
            setRebinding(null);
            document.querySelectorAll(".block-rebind-target").forEach((el) => {
              el.classList.remove("block-rebind-target");
            });
            window.dispatchEvent(new CustomEvent("maltose:comment-posted"));
          } else {
            console.error("Rebind failed:", d.error);
          }
        })
        .catch((err) => console.error("Rebind error:", err));
    };
    document.addEventListener("click", onClick);
    return () => document.removeEventListener("click", onClick);
  }, [rebinding]);

  // Client-side markdown renderer (mirrors server-side renderCommentMd)
  const renderMd = React.useCallback((md: string) => {
    const raw = md
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/<\/p>\s*<p>/gi, "\n\n")
      .replace(/<\/?p>/gi, "")
      .replace(/&gt;/g, ">")
      .replace(/&lt;/g, "<")
      .replace(/&amp;/g, "&")
      .replace(/&quot;/g, '"')
      .replace(/&#0?39;/g, "'")
      .replace(/&nbsp;/g, " ")
      .trim();
    return DOMPurify.sanitize(marked.parse(raw, { async: false }) as string, {
      ALLOWED_TAGS: [
        "p",
        "br",
        "b",
        "i",
        "em",
        "strong",
        "u",
        "s",
        "del",
        "ins",
        "a",
        "img",
        "code",
        "pre",
        "blockquote",
        "hr",
        "ul",
        "ol",
        "li",
        "h1",
        "h2",
        "h3",
        "h4",
        "h5",
        "h6",
        "table",
        "thead",
        "tbody",
        "tr",
        "th",
        "td",
        "span",
        "div",
        "figure",
        "figcaption",
      ],
      ALLOWED_ATTR: [
        "href",
        "src",
        "alt",
        "title",
        "target",
        "rel",
        "class",
        "align",
      ],
      ALLOW_DATA_ATTR: false,
      ADD_ATTR: ["target"],
    });
  }, []);

  // ── Bidirectional comment pagination (ADR-0051) ────────────────────────
  const localCommentsRef = React.useRef(localComments);
  React.useEffect(() => {
    localCommentsRef.current = localComments;
  }, [localComments]);

  const [focusRequest, setFocusRequest] = React.useState<{
    databaseId: number;
    token: number;
  } | null>(null);
  const [latestToken, setLatestToken] = React.useState(0);

  const withReplyCounts = React.useCallback(
    (nodes: any[]) => applyFetchedCounts(nodes || [], countMaps),
    [countMaps],
  );

  const applyLatestPage = React.useCallback((page: any) => {
    const nodes = withReplyCounts(normalizeCommentNodes(page.nodes, renderMd));
    setLocalComments(nodes);
    const ids = nodes
      .map((c: any) => c?.databaseId)
      .filter((id: unknown): id is number => typeof id === "number");
    setOlderCursor(page.pageInfo?.endCursor ?? null);
    setNewerCursor(
      ids.length ? btoa(`arrayconnection:${Math.max(...ids)}`) : null,
    );
    setHasOlder(Boolean(page.pageInfo?.hasNextPage));
    setHasNewer(false);
  }, [renderMd, withReplyCounts]);

  const loadOlder = React.useCallback(async () => {
    if (!postUri || !hasOlder || loadingOlder) return;
    setLoadingOlder(true);
    setErrorOlder(false);
    const el = scrollRef.current;
    if (el) {
      prependAnchorRef.current = {
        height: el.scrollHeight,
        top: el.scrollTop,
        atBottom: el.scrollHeight - el.scrollTop - el.clientHeight < 64,
      };
    }
    try {
      const data = await requestCommentGraphQL(OLDER_COMMENTS_QUERY, {
        uri: postUri,
        after: olderCursor,
      });
      const page = data?.nodeByUri?.comments;
      if (!page) throw new Error(dt("commentLoadFailed"));
      const nodes = withReplyCounts(
        normalizeCommentNodes(page.nodes, renderMd),
      );
      setLocalComments((prev) => mergeCommentLists(prev, nodes));
      setOlderCursor(page.pageInfo?.endCursor ?? null);
      setHasOlder(Boolean(page.pageInfo?.hasNextPage));
    } catch (err) {
      console.error("Older comments failed:", err);
      prependAnchorRef.current = null;
      setErrorOlder(true);
    } finally {
      setLoadingOlder(false);
    }
  }, [postUri, hasOlder, loadingOlder, olderCursor, renderMd, withReplyCounts]);

  const loadNewer = React.useCallback(async () => {
    if (!postUri || !hasNewer || loadingNewer || !newerCursor) return;
    setLoadingNewer(true);
    setErrorNewer(false);
    try {
      const data = await requestCommentGraphQL(NEWER_COMMENTS_QUERY, {
        uri: postUri,
        before: newerCursor,
      });
      const page = data?.nodeByUri?.comments;
      if (!page) throw new Error(dt("commentLoadFailed"));
      const nodes = withReplyCounts(
        normalizeCommentNodes(page.nodes, renderMd),
      );
      setLocalComments((prev) => mergeCommentLists(prev, nodes));
      setNewerCursor(page.pageInfo?.endCursor ?? null);
      setHasNewer(Boolean(page.pageInfo?.hasNextPage));
    } catch (err) {
      console.error("Newer comments failed:", err);
      setErrorNewer(true);
    } finally {
      setLoadingNewer(false);
    }
  }, [postUri, hasNewer, loadingNewer, newerCursor, renderMd, withReplyCounts]);

  const retryOlder = React.useCallback(() => {
    setErrorOlder(false);
    void loadOlder();
  }, [loadOlder]);

  const retryNewer = React.useCallback(() => {
    setErrorNewer(false);
    void loadNewer();
  }, [loadNewer]);

  const highlightComment = React.useCallback((databaseId: number) => {
    setHighlightedId(databaseId);
    window.setTimeout(() => {
      setHighlightedId((current) => (current === databaseId ? null : current));
    }, 2400);
  }, []);

  /**
   * Load a cursor window centred on one comment (~50 older + ~50 newer + the
   * target). Used by deep links and the parent/root menu actions so we never
   * page through the whole discussion to reach an off-window message.
   */
  const fetchCommentWindow = React.useCallback(
    async (databaseId: number) => {
      if (!postUri) throw new Error(dt("missingPostUrl"));
      const cursor = btoa(`arrayconnection:${databaseId}`);
      const [olderData, newerData, targetData] = await Promise.all([
        requestCommentGraphQL(OLDER_COMMENTS_QUERY, {
          uri: postUri,
          after: cursor,
        }),
        requestCommentGraphQL(NEWER_COMMENTS_QUERY, {
          uri: postUri,
          before: cursor,
        }),
        requestCommentGraphQL(COMMENT_BY_ID_QUERY, { id: databaseId }),
      ]);
      const olderPage = olderData?.nodeByUri?.comments;
      const newerPage = newerData?.nodeByUri?.comments;
      const target = targetData?.comment;
      const merged = new Map<number, any>();
      for (const node of [
        ...(olderPage?.nodes ?? []),
        ...(newerPage?.nodes ?? []),
        ...(target ? [target] : []),
      ]) {
        if (node?.databaseId != null) merged.set(node.databaseId, node);
      }
      if (!merged.size) throw new Error(dt("commentNotFound"));
      return {
        nodes: withReplyCounts(
          normalizeCommentNodes([...merged.values()], renderMd),
        ),
        olderCursor: olderPage?.pageInfo?.endCursor ?? cursor,
        newerCursor: newerPage?.pageInfo?.endCursor ?? cursor,
        hasOlder: Boolean(olderPage?.pageInfo?.hasNextPage),
        hasNewer: Boolean(newerPage?.pageInfo?.hasNextPage),
      };
    },
    [postUri, renderMd, withReplyCounts],
  );

  const scrollToCommentRow = React.useCallback((databaseId: number) => {
    setFocusRequest((current) => ({
      databaseId,
      token: (current?.token ?? 0) + 1,
    }));
  }, []);

  /**
   * Jump to any comment: loaded rows scroll + highlight; otherwise replace the
   * list with a window around the target so the message is on screen at once.
   */
  const jumpToComment = React.useCallback(
    async (databaseId: number) => {
      highlightComment(databaseId);
      sectionRef.current?.scrollIntoView({ block: "start", behavior: "smooth" });
      if (localCommentsRef.current.some((c) => c.databaseId === databaseId)) {
        scrollToCommentRow(databaseId);
        return;
      }
      try {
        const win = await fetchCommentWindow(databaseId);
        setLocalComments(win.nodes);
        setOlderCursor(win.olderCursor);
        setNewerCursor(win.newerCursor);
        setHasOlder(win.hasOlder);
        setHasNewer(win.hasNewer);
        setErrorOlder(false);
        setErrorNewer(false);
        scrollToCommentRow(databaseId);
        if (!win.nodes.some((c) => c.databaseId === databaseId)) {
          throw new Error(dt("commentNotFound"));
        }
      } catch (err) {
        console.error("Jump to comment failed:", err);
        setErrorOlder(true);
      }
    },
    [fetchCommentWindow, highlightComment, scrollToCommentRow],
  );

  // Plan A: after the OTP reload, restore the surface that hosted the card.
  // The panel consumes its own target; only main/popup-from-main are handled.
  React.useEffect(() => {
    const target = peekCommentAuthReturn();
    if (!target) return;
    const isMine =
      target.surface === "main" ||
      (target.surface === "popup" && target.originSurface === "main");
    if (!isMine) return;
    clearCommentAuthReturn();
    if (target.parentId != null) {
      setParentId(target.parentId);
      setReplyingTo(target.replyTargetName ?? null);
    }
    sectionRef.current?.scrollIntoView({ block: "start" });
    if (target.surface === "popup" && target.commentId != null) {
      window.setTimeout(() => {
        void openCommentById(target.commentId, target.parentId);
      }, 180);
    }
    // Mount-only restore; openCommentById reads the latest map through refs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  React.useEffect(() => {
    jumpRef.current = (databaseId: number) => void jumpToComment(databaseId);
  }, [jumpToComment]);

  /**
   * Simulated smooth scroll to the bottom: fixed-duration rAF interpolation
   * instead of a native smooth scroll, which can feel endless over thousands
   * of virtual pixels. `from` lets the old-window path start near the bottom.
   */
  const animateScrollToBottom = React.useCallback(
    (duration = 320, from?: number) => {
      const el = scrollRef.current;
      if (!el) return;
      if (scrollAnimationRef.current != null) {
        window.cancelAnimationFrame(scrollAnimationRef.current);
        scrollAnimationRef.current = null;
      }
      if (
        window.matchMedia("(prefers-reduced-motion: reduce)").matches
      ) {
        el.scrollTop = el.scrollHeight;
        return;
      }
      const start = from ?? el.scrollTop;
      el.scrollTop = start;
      const startedAt = performance.now();
      const step = (now: number) => {
        const max = Math.max(0, el.scrollHeight - el.clientHeight);
        const progress = Math.min(1, (now - startedAt) / duration);
        const eased = 1 - Math.pow(1 - progress, 3);
        el.scrollTop = start + (max - start) * eased;
        if (progress < 1) {
          scrollAnimationRef.current = window.requestAnimationFrame(step);
        } else {
          el.scrollTop = max;
          scrollAnimationRef.current = null;
        }
      };
      scrollAnimationRef.current = window.requestAnimationFrame(step);
    },
    [],
  );

  React.useEffect(
    () => () => {
      if (scrollAnimationRef.current != null) {
        window.cancelAnimationFrame(scrollAnimationRef.current);
      }
    },
    [],
  );

  const clearCommentHash = React.useCallback(() => {
    if (/^#(?:chat-)?comment-\d+$/.test(window.location.hash)) {
      window.history.replaceState(
        null,
        "",
        window.location.pathname + window.location.search,
      );
    }
  }, []);

  const resetToLatest = React.useCallback(
    async (options?: { scroll?: boolean }) => {
      clearCommentHash();
      const shouldScroll = options?.scroll !== false;
      setShowReturn(false);
      setHighlightedId(null);
      setErrorOlder(false);
      setErrorNewer(false);
      if (!postUri) {
        if (shouldScroll) setLatestToken((token) => token + 1);
        return;
      }
    try {
      const data = await requestCommentGraphQL(LATEST_COMMENTS_QUERY, {
        uri: postUri,
      });
      const page = data?.nodeByUri?.comments;
      if (!page) throw new Error(dt("commentLoadFailed"));
      applyLatestPage(page);
      if (shouldScroll) setLatestToken((token) => token + 1);
    } catch (err) {
      console.error("Reload latest comments failed:", err);
      if (localCommentsRef.current !== initialCommentsRef.current) {
        setLocalComments(initialCommentsRef.current);
        setOlderCursor(initialPageInfo?.endCursor ?? null);
        setHasOlder(Boolean(initialPageInfo?.hasNextPage));
        setHasNewer(false);
      }
      if (shouldScroll) setLatestToken((token) => token + 1);
      }
    },
    [postUri, applyLatestPage, initialPageInfo, clearCommentHash],
  );

  const handleReturnVisibility = React.useCallback((show: boolean) => {
    atBottomRef.current = !show;
    if (returningRef.current) return;
    setShowReturn(show);
  }, []);

  // Realtime comment/reaction updates for the current article (shared SSE
  // stream with notifications). New comments auto-insert at the bottom; when
  // the reader is scrolled up they accumulate behind a "N 条新评论" pill.
  React.useEffect(() => {
    if (!postDatabaseId) return;
    let pollTimer: number | null = null;

    const stopPolling = () => {
      if (pollTimer !== null) {
        window.clearInterval(pollTimer);
        pollTimer = null;
      }
    };

    const refreshComments = (options?: { scroll?: boolean }) => {
      if (options?.scroll) scrollAfterRefreshRef.current = true;
      window.dispatchEvent(new CustomEvent("maltose:comment-posted"));
    };

    const startPolling = () => {
      if (pollTimer !== null) return;
      pollTimer = window.setInterval(() => {
        if (document.visibilityState === "visible") refreshComments();
      }, 30_000);
    };

    // Remember comments created in this tab so their own SSE event does not
    // bump the "N new comments" pill / trigger a duplicate refresh.
    const onLocalPost = (raw: Event) => {
      const id = Number((raw as CustomEvent).detail?.commentId);
      if (Number.isFinite(id) && id > 0) ownCommentIdsRef.current.add(id);
    };
    window.addEventListener("maltose:comment-posted", onLocalPost);

    const unsubscribe = subscribePostEvents(postDatabaseId, (event) => {
      if (event.event === "comment.created") {
        const commentId = Number(event.data?.commentId);
        if (commentId > 0 && ownCommentIdsRef.current.delete(commentId)) {
          return;
        }
        if (!atBottomRef.current) {
          setPendingNewComments((count) => count + 1);
          return;
        }
        refreshComments({ scroll: true });
        return;
      }
      if (
        event.event === "comment.updated" ||
        event.event === "comment.deleted"
      ) {
        refreshComments();
        return;
      }
      if (event.event === "reaction.changed" && event.data) {
        applyReactionEvent(event.data as Parameters<typeof applyReactionEvent>[0]);
        return;
      }
      if (event.event === "stream.error") {
        startPolling();
        return;
      }
      if (event.event === "stream.open") {
        // Reconnected after a drop: silently catch up. Scroll only if the
        // reader was already pinned to the bottom.
        stopPolling();
        refreshComments({ scroll: atBottomRef.current });
      }
    });

    return () => {
      unsubscribe();
      stopPolling();
      window.removeEventListener("maltose:comment-posted", onLocalPost);
    };
  }, [postDatabaseId]);

  const handleReturnLatest = React.useCallback(async () => {
    returningRef.current = true;
    setShowReturn(false);
    clearCommentHash();
    if (!hasNewer) {
      animateScrollToBottom(320);
      window.setTimeout(() => {
        returningRef.current = false;
      }, 380);
      return;
    }
    // Old cursor window: rebuild the latest page without the instant
    // latestToken jump, then simulate the final approach to the bottom.
    await resetToLatest({ scroll: false });
    window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => {
        const el = scrollRef.current;
        if (!el) return;
        const max = Math.max(0, el.scrollHeight - el.clientHeight);
        const from = Math.max(0, max - 500);
        el.scrollTop = from;
        animateScrollToBottom(280, from);
        window.setTimeout(() => {
          returningRef.current = false;
        }, 340);
      });
    });
  }, [hasNewer, resetToLatest, animateScrollToBottom, clearCommentHash]);

  // #comment-<id> / #chat-comment-<id> permalinks and hash navigation.
  React.useEffect(() => {
    const onHash = () => {
      const match = /^#(?:chat-)?comment-(\d+)$/.exec(window.location.hash);
      if (match) jumpRef.current(Number(match[1]));
    };
    onHash();
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  // ReadingTools "jump to comments" resets to the latest window before scrolling.
  React.useEffect(() => {
    const onLatest = () => void resetToLatest();
    window.addEventListener("maltose:comment-latest", onLatest);
    return () => window.removeEventListener("maltose:comment-latest", onLatest);
  }, [resetToLatest]);

  // Prepending older pages: keep the visible message anchored.
  React.useLayoutEffect(() => {
    const anchor = prependAnchorRef.current;
    if (!anchor) return;
    prependAnchorRef.current = null;
    const el = scrollRef.current;
    if (!el) return;
    const apply = () => {
      // A short initial window auto-fetches older pages while pinned to the
      // bottom; keep the newest message in view instead of anchoring around 0.
      el.scrollTop = anchor.atBottom
        ? el.scrollHeight
        : anchor.top + (el.scrollHeight - anchor.height);
    };
    apply();
    const id = window.requestAnimationFrame(() => {
      apply();
      window.requestAnimationFrame(apply);
    });
    return () => window.cancelAnimationFrame(id);
  }, [localComments]);

  const wpUrl =
    (typeof import.meta !== "undefined" &&
      (import.meta as any).env?.WORDPRESS_API_URL?.replace("/graphql", "")) ||
    "https://styunlen.cn";
  const isOpen = commentStatus === "open";
  const commentMap = React.useMemo(
    () => buildCommentMap(localComments),
    [localComments],
  );
  const commentMapRef = React.useRef(commentMap);
  commentMapRef.current = commentMap;
  const sorted = React.useMemo(
    () =>
      [...localComments]
        .sort((a, b) => commentDateValue(a) - commentDateValue(b))
        .map((c) => commentMap.get(c.databaseId))
        .filter(Boolean) as FlatComment[],
    [localComments, commentMap],
  );

  // ── Group chat (ADR-0051) ─────────────────────────────────────────────
  // WP's `commentGroupMeta` is authoritative when present; otherwise derive
  // members from the loaded window so the header works before the theme
  // fields are deployed.
  const groupTitle = groupTitleProp?.trim() || dt("groupChat");

  const derivedMembers = React.useMemo<GroupMember[]>(() => {
    const byKey = new Map<string, GroupMember & { last: number }>();
    for (const c of localComments) {
      const node = c.author?.node;
      const key = node?.databaseId
        ? `u:${node.databaseId}`
        : node?.email
          ? `e:${node.email}`
          : `n:${node?.name || dt("anonymous")}`;
      const last = commentDateValue(c);
      const relative = formatCommentTime(c).relative;
      const existing = byKey.get(key);
      if (existing) {
        existing.messageCount += 1;
        if (last >= existing.last) {
          existing.last = last;
          existing.lastActiveAt = relative;
        }
      } else {
        byKey.set(key, {
          databaseId: node?.databaseId ?? null,
          name: node?.name || dt("anonymous"),
          avatarUrl: node?.avatar?.url || null,
          messageCount: 1,
          lastActiveAt: relative,
          last,
        });
      }
    }
    return [...byKey.values()]
      .sort((a, b) => b.last - a.last)
      .map(({ last: _last, ...member }) => member);
  }, [localComments]);

  const normalizedGroupMembers = React.useMemo<GroupMember[] | null>(() => {
    const list = groupMetaView?.members;
    if (!list || list.length === 0) return null;
    return list.map((member) => ({
      ...member,
      lastActiveAt: member.lastActiveAt
        ? formatCommentTime(member.lastActiveAt).relative
        : "",
    }));
  }, [groupMetaView?.members]);

  const allMembers = normalizedGroupMembers ?? derivedMembers;

  const derivedViewerHasCommented = React.useMemo(
    () =>
      localComments.some((c) => {
        const node = c.author?.node;
        return (
          (currentUserId != null && node?.databaseId === currentUserId) ||
          (!!user?.email && node?.email === user.email)
        );
      }),
    [localComments, currentUserId, user?.email],
  );

  const viewerMember = React.useMemo(() => {
    if (currentUserId != null) {
      const byId = allMembers.find((m) => m.databaseId === currentUserId);
      if (byId) return byId;
    }
    if (user?.email) {
      const match = localComments.find(
        (c) => c.author?.node?.email === user.email,
      );
      const name = match?.author?.node?.name;
      if (name) return allMembers.find((m) => m.name === name);
    }
    return allMembers.find((m) => m.name === user?.name);
  }, [allMembers, localComments, currentUserId, user?.email, user?.name]);

  const groupHasCommented =
    groupMetaView?.viewerHasCommented ?? derivedViewerHasCommented;
  const [joined, setJoined] = React.useState(groupHasCommented);
  React.useEffect(() => {
    if (groupHasCommented) setJoined(true);
  }, [groupHasCommented]);
  const hasJoined = joined || groupHasCommented;
  const [justJoined, setJustJoined] = React.useState(false);

  const members = allMembers;
  const memberCount = groupMetaView?.memberCount ?? allMembers.length;
  const messageCount = groupMetaView?.messageCount ?? liveCount;
  const viewer = {
    databaseId: currentUserId ?? null,
    name: user?.name || user?.preferred_username || user?.email,
    email: user?.email,
    avatarUrl: viewerMember?.avatarUrl,
  };

  const focusJoin = React.useCallback(() => {
    // The join card lives in the same dock: restore it if it was tucked away.
    // Desktop keeps the stored mobile preference untouched.
    if (isMobileViewport) setCollapsedPreference(false);
    const dock = document.querySelector(".comments-composer-dock");
    if (dock) scrollToElement(dock, { block: "center" });
    window.setTimeout(() => {
      document
        .querySelector<HTMLInputElement>(
          ".comments-composer-dock input[type='email']",
        )
        ?.focus();
    }, 150);
  }, [isMobileViewport, setCollapsedPreference]);


  // Reset the global edit store on unmount so an in-progress edit never
  // leaks into the next page's comment section (see review #9).
  React.useEffect(() => {
    return () => cancelCommentEdit();
  }, []);

  // Mobile dock (ADR-0046): while the comment section is on screen, keep the
  // composer pinned above the Tabbar so a reply is always one tap away.
  React.useEffect(() => {
    const section = sectionRef.current;
    if (!section || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      ([entry]) => setComposerDocked(entry.isIntersecting),
      { rootMargin: "0px 0px -15% 0px", threshold: 0 },
    );
    observer.observe(section);
    return () => observer.disconnect();
  }, []);

  // Publish the docked composer's live height as `--maltose-dock-height` so the
  // mobile reading tools can sit above it instead of being hidden (ADR-0055).
  // The composer changes height (join card / composer / reply banner), so the
  // observer tracks the element box as well as the `is-docked` class toggle.
  React.useEffect(() => {
    const el = dockRef.current;
    if (!el) return;
    const root = document.documentElement;
    const sync = () => {
      if (el.classList.contains("is-docked")) {
        root.style.setProperty("--maltose-dock-height", `${el.offsetHeight}px`);
      } else {
        root.style.removeProperty("--maltose-dock-height");
      }
    };
    sync();
    const resizeObserver =
      "ResizeObserver" in window ? new ResizeObserver(sync) : null;
    resizeObserver?.observe(el);
    const mutationObserver =
      "MutationObserver" in window ? new MutationObserver(sync) : null;
    mutationObserver?.observe(el, {
      attributes: true,
      attributeFilter: ["class"],
    });
    return () => {
      resizeObserver?.disconnect();
      mutationObserver?.disconnect();
      root.style.removeProperty("--maltose-dock-height");
    };
  }, []);

  // Do not leave a store-driven popup behind when ClientRouter swaps pages.
  React.useEffect(() => {
    return () => {
      if (commentDiscussionStore.get()?.surface === "main") {
        closeCommentDiscussion();
      }
    };
  }, []);

  // Keep an open reply modal in sync with local edits/refetches.
  React.useEffect(() => {
    if (commentDiscussionStore.get()?.surface === "main") {
      refreshCommentDiscussion();
    }
  }, [localComments]);

  // Paragraph-comment sync (ADR-0036 P3): a comment posted from the inline
  // paragraph panel dispatches `maltose:comment-posted`. The shared page-data
  // store fetches once; both comment surfaces apply the same result.
  React.useEffect(() => {
    if (!postUri) return;
    const onPosted = async () => {
      try {
        const result = await refreshPageComments(postUri);
        const maps = countMapsFromRows(result.counts);
        setCountMaps(maps);
        setLocalComments((prev) =>
          applyAuthoritativeCounts(
            mergeCommentLists(
              prev,
              normalizeCommentNodes(result.nodes, renderMd),
            ),
            maps,
          ),
        );
        discussionExtraRef.current = applyAuthoritativeCounts(
          discussionExtraRef.current,
          maps,
        );
        childrenPageRef.current.clear();
        subtreeCompleteRef.current.clear();
        if (result.groupMeta) setLiveGroupMeta(result.groupMeta);
        if (scrollAfterRefreshRef.current) {
          scrollAfterRefreshRef.current = false;
          window.requestAnimationFrame(() => {
            window.requestAnimationFrame(() => animateScrollToBottom(280));
          });
        }
      } catch {
        scrollAfterRefreshRef.current = false;
        // Keep the previous list; the next post/delete retries.
      }
    };
    window.addEventListener("maltose:comment-posted", onPosted);
    return () => window.removeEventListener("maltose:comment-posted", onPosted);
  }, [postUri, renderMd, animateScrollToBottom]);

  // 请求进入编辑态。若已有其他评论处于编辑态（不同 id/scope），先弹确认
  // 丢弃草稿再切换，避免未保存的编辑被静默丢弃。
  const onEditRequest = React.useCallback(
    (id: string, nextScope: EditScope) => {
      if (editingId && editingId !== id) {
        setPendingEdit({ id, scope: nextScope });
        return;
      }
      startCommentEdit(id, nextScope);
      // 编辑框渲染在气泡下方，若不在可视区则平滑滚动到编辑框
      setTimeout(() => {
        const c = scrollRef.current;
        if (!c) return;
        const box = document.querySelector(".inline-edit-box");
        if (!box) return;
        const containerRect = c.getBoundingClientRect();
        const boxRect = box.getBoundingClientRect();
        const visible =
          boxRect.top >= containerRect.top &&
          boxRect.bottom <= containerRect.bottom;
        if (!visible) {
          box.scrollIntoView({ behavior: "smooth", block: "center" });
        }
      }, 150);
    },
    [editingId],
  );

  const startReply = React.useCallback(
    (id, n) => {
      setParentId(id);
      setReplyingTo(n);
      // Replying needs the editor visible: bring the dock back if collapsed.
      // Desktop keeps the stored mobile preference untouched.
      if (isMobileViewport) setCollapsedPreference(false);
      // Scroll to editor
      setTimeout(() => {
        const editor = document.querySelector(".markdown-editor-wrapper");
        if (editor) scrollToElement(editor, { block: "center" });
      }, 100);
    },
    [isMobileViewport, setCollapsedPreference],
  );

  const scrollTo = React.useCallback((id: string) => {
    const c = scrollRef.current;
    if (!c) return;
    const t = document.getElementById(id);
    if (!t) return;

    const containerRect = c.getBoundingClientRect();
    const viewportHeight = window.innerHeight;

    // 判断容器是否在视口中可见
    const isContainerInViewport =
      containerRect.bottom < viewportHeight && containerRect.top > 140; // container margin + header height

    if (!isContainerInViewport) {
      // 容器不在视口中 → 滚动整个页面让目标居中
      scrollToElement(t, { block: "center" });
    } else {
      // 容器已在视口中 → 只滚动容器让目标居中
      const targetRect = t.getBoundingClientRect();
      const relativeTop = targetRect.top - containerRect.top;
      const centerOffset =
        c.scrollTop +
        relativeTop -
        containerRect.height / 2 +
        targetRect.height / 2;
      c.scrollTo({ top: centerOffset, behavior: "smooth" });
    }

    t.classList.add("chat-highlight");
    setTimeout(() => t.classList.remove("chat-highlight"), 2000);
  }, []);

  const scrollToBlock = React.useCallback((clientId: string) => {
    const el = document.querySelector<HTMLElement>(
      `[data-block-id="${clientId}"]`,
    );
    if (!el) return;
    scrollToElement(el, { block: "center" });
    el.classList.add("block-ref-highlight");
    setTimeout(() => el.classList.remove("block-ref-highlight"), 2000);
  }, []);

  const discussionExtraRef = React.useRef<any[]>([]);
  // One page cursor per parent: popup "加载更多回复" continues from here.
  const childrenPageRef = React.useRef<
    Map<number, { cursor: string | null; hasMore: boolean; loaded: boolean }>
  >(new Map());
  const childrenLoadingRef = React.useRef<Set<number>>(new Set());
  const buildDiscussionMap = React.useCallback(
    () =>
      buildCommentMap(
        mergeCommentLists(localCommentsRef.current, discussionExtraRef.current),
      ),
    [],
  );

  /** Load one comment's direct replies only (never the whole descendant tree). */
  const fetchDirectChildren = React.useCallback(
    async (commentId: number, nextPage = false): Promise<void> => {
      if (!postUri || childrenLoadingRef.current.has(commentId)) return;
      const paging = childrenPageRef.current.get(commentId);
      if (paging?.loaded && (!nextPage || !paging.hasMore)) return;
      const current = buildDiscussionMap().get(commentId);
      const expected = current?.replyCount ?? 0;
      if (!paging) {
        if (expected === 0) {
          childrenPageRef.current.set(commentId, {
            cursor: null,
            hasMore: false,
            loaded: true,
          });
          return;
        }
        if (current && current.children.length >= expected) {
          childrenPageRef.current.set(commentId, {
            cursor: null,
            hasMore: false,
            loaded: true,
          });
          return;
        }
      }
      childrenLoadingRef.current.add(commentId);
      try {
        const data = await requestCommentGraphQL(COMMENT_CHILDREN_QUERY, {
          uri: postUri,
          parentId: commentId,
          after: paging?.cursor ?? null,
        });
        const page = data?.nodeByUri?.comments;
        if (!page) return;
        const nodes = withReplyCounts(
          normalizeCommentNodes(page.nodes ?? [], renderMd),
        );
        if (nodes.length) {
          discussionExtraRef.current = mergeCommentLists(
            discussionExtraRef.current,
            nodes,
          );
        }
        childrenPageRef.current.set(commentId, {
          cursor: page.pageInfo?.endCursor ?? null,
          hasMore: Boolean(page.pageInfo?.hasNextPage),
          loaded: true,
        });
      } catch (err) {
        console.error("Load direct replies failed:", err);
      } finally {
        childrenLoadingRef.current.delete(commentId);
      }
    },
    [postUri, renderMd, withReplyCounts, buildDiscussionMap],
  );

  const hasMoreReplies = React.useCallback(
    (commentId: number) => childrenPageRef.current.get(commentId)?.hasMore ?? false,
    [],
  );

  /** Fetch a single comment row into the discussion cache (ancestor walks). */
  const fetchDiscussionComment = React.useCallback(
    async (id: number): Promise<FlatComment | null> => {
      const existing = buildDiscussionMap().get(id);
      if (existing) return existing;
      try {
        const data = await requestCommentGraphQL(COMMENT_BY_ID_QUERY, { id });
        const node = data?.comment;
        if (!node) return null;
        discussionExtraRef.current = mergeCommentLists(
          discussionExtraRef.current,
          withReplyCounts(normalizeCommentNodes([node], renderMd)),
        );
        return buildDiscussionMap().get(id) ?? null;
      } catch (err) {
        console.error("Fetch comment failed:", err);
        return null;
      }
    },
    [buildDiscussionMap, renderMd, withReplyCounts],
  );

  const subtreeCompleteRef = React.useRef<Set<number>>(new Set());
  const subtreeLoadingRef = React.useRef<Set<number>>(new Set());

  /** Expand a whole discussion subtree (explicit user action only). */
  const loadSubtree = React.useCallback(
    async (rootId: number, cap: number) => {
      if (!postUri) return { complete: false, loaded: 0 };
      if (subtreeCompleteRef.current.has(rootId)) {
        return { complete: true, loaded: 0 };
      }
      if (subtreeLoadingRef.current.has(rootId)) {
        return { complete: false, loaded: 0 };
      }
      subtreeLoadingRef.current.add(rootId);
      try {
        const result = await loadCommentSubtree({
          postUri,
          rootId,
          cap,
          getMap: buildDiscussionMap,
          normalizeNodes: (nodes) =>
            withReplyCounts(normalizeCommentNodes(nodes, renderMd)),
          mergeNodes: (nodes) => {
            discussionExtraRef.current = mergeCommentLists(
              discussionExtraRef.current,
              nodes,
            );
          },
        });
        if (result.complete) subtreeCompleteRef.current.add(rootId);
        return result;
      } finally {
        subtreeLoadingRef.current.delete(rootId);
      }
    },
    [postUri, renderMd, withReplyCounts, buildDiscussionMap],
  );

  const openReplies = React.useCallback(
    async (comment: FlatComment) => {
      const target = document.getElementById(
        `chat-comment-${comment.databaseId}`,
      );
      target?.classList.add("chat-highlight");
      if (target) {
        setTimeout(() => target.classList.remove("chat-highlight"), 2000);
      }
      await fetchDirectChildren(comment.databaseId);
      const map = buildDiscussionMap();
      openCommentDiscussion(map.get(comment.databaseId) ?? comment, "main", () =>
        buildDiscussionMap(),
      );
    },
    [fetchDirectChildren, buildDiscussionMap],
  );

  const openCommentById = React.useCallback(
    async (databaseId: number, replyToId?: number | null) => {
      try {
        let target = buildDiscussionMap().get(databaseId);
        if (!target) {
          const win = await fetchCommentWindow(databaseId);
          discussionExtraRef.current = mergeCommentLists(
            discussionExtraRef.current,
            win.nodes,
          );
          target = buildDiscussionMap().get(databaseId);
        }
        if (!target) return;
        await fetchDirectChildren(databaseId);
        const map = buildDiscussionMap();
        openCommentDiscussion(map.get(databaseId) ?? target, "main", () =>
          buildDiscussionMap(),
          { replyToId },
        );
      } catch (err) {
        console.error("Open parent comment failed:", err);
      }
    },
    [fetchCommentWindow, fetchDirectChildren, buildDiscussionMap],
  );

  /** Open the thread root, fetching missing ancestors (bounded). */
  const openRootComment = React.useCallback(
    async (id: number) => {
      let map = buildDiscussionMap();
      let current = map.get(id) ?? (await fetchDiscussionComment(id));
      const seen = new Set<number>();
      for (let depth = 0; current?.parentId && depth < 20; depth += 1) {
        const parentId = current.parentId;
        if (seen.has(parentId)) break;
        seen.add(parentId);
        if (!map.has(parentId)) {
          const fetched = await fetchDiscussionComment(parentId);
          if (!fetched) break;
          map = buildDiscussionMap();
        }
        current = map.get(parentId) ?? current;
      }
      if (current) await openReplies(current);
    },
    [buildDiscussionMap, fetchDiscussionComment, openReplies],
  );


  const handleEditSave = React.useCallback(
    (commentId: string, md: string) => {
      setLocalComments((prev) =>
        prev.map((cc: any) =>
          cc.id === commentId
            ? {
                ...cc,
                content: renderMd(md),
                editedAt: new Date().toISOString(),
              }
            : cc,
        ),
      );
      cancelCommentEdit();
    },
    [renderMd],
  );

  const handleStartReply = React.useCallback(
    (comment: FlatComment) => {
      cancelCommentEdit();
      // Keep the real parent: depth is a display concern in WordPress, not a
      // storage constraint. Raising `thread_comments_depth` later must reveal
      // the original nesting of existing replies.
      startReply(comment.databaseId, comment.author.node.name);
    },
    [startReply],
  );

  const uiValue = React.useMemo(
    () => ({
      currentUserId,
      currentUserEmail: user?.email,
      siteOwnerUserIds,
      blockClientIds,
      historyPublicDefault,
      viewer: user
        ? {
            databaseId: currentUserId ?? null,
            name: user.name || user.preferred_username || user.email,
            email: user.email,
            avatarUrl: viewerMember?.avatarUrl ?? null,
          }
        : null,
      postDatabaseId,
      commentsOpen: isOpen,
      groupTitle,
      groupJoinCopy,
      groupJoinLabel,
      openReplies,
      loadReplies: fetchDirectChildren,
      loadMoreReplies: (commentId: number) =>
        fetchDirectChildren(commentId, true),
      loadSubtree,
      hasMoreReplies,
      startReply: handleStartReply,
      onMention: (targetId: string) => {
        const match = /(?:chat-)?comment-(\d+)/.exec(targetId);
        if (match) {
          void jumpToComment(Number(match[1]));
          return;
        }
        scrollTo(targetId);
      },
      onJumpToComment: (id: number) => void jumpToComment(id),
      onOpenParent: (id: number) => {
        const map = buildDiscussionMap();
        const parentId = map.get(id)?.parentId;
        if (!parentId) return;
        const parent = map.get(parentId);
        if (parent) void openReplies(parent);
        else void openCommentById(parentId);
      },
      onOpenRoot: (id: number) => void openRootComment(id),
      onEditRequest,
      onEditSave: handleEditSave,
      onEditCancel: cancelCommentEdit,
      onDelete: (commentId: string) => setDeleteTarget(commentId),
      onRebind: startRebind,
      onBlockRefClick: scrollToBlock,
    }),
    [
      currentUserId,
      user?.email,
      siteOwnerUserIds,
      blockClientIds,
      historyPublicDefault,
      user,
      currentUserId,
      viewerMember,
      postDatabaseId,
      isOpen,
      groupTitle,
      groupJoinCopy,
      groupJoinLabel,
      openReplies,
      fetchDirectChildren,
      loadSubtree,
      hasMoreReplies,
      handleStartReply,
      scrollTo,
      openCommentById,
      jumpToComment,
      buildDiscussionMap,
      openRootComment,
      onEditRequest,
      handleEditSave,
      startRebind,
      scrollToBlock,
    ],
  );

  const returnToReading =
    returnState?.source === "comments" ? (
      <button
        type="button"
        className="comment-composer__return"
        onClick={() => {
          const ret = getCommentReturn();
          if (!ret || ret.source !== "comments") return;
          clearCommentReturn();
          scrollToY(ret.origin);
        }}
      >
        <Undo2 aria-hidden="true" />
        {dt("commentsReturnReading")}
      </button>
    ) : null;

  return (
    <CommentReactionSummaryProvider value={initialReactionSummaries ?? null}>
    <CommentTooltipProvider>
      <ErrorBoundary>
        <CommentUiProvider value={uiValue}>
          <section
            ref={sectionRef}
            id="comments-section"
            className="comments-section-global"
          style={{
            width: "100%",
            ...(rebinding
              ? { outline: "2px dashed var(--primary)", outlineOffset: "4px" }
              : {}),
            maxWidth: 800,
            margin: "5rem auto 0",
            padding: "1.5rem 1.25rem",
            background: "var(--card)",
            border: "1px solid var(--border)",
            borderRadius: "var(--radius)",
          }}
        >
          {rebinding && (
            <div
              className="chat-rebind-banner"
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: "0.75rem",
                marginBottom: "1rem",
                padding: "0.6rem 0.9rem",
                borderRadius: "calc(var(--radius) - 4px)",
                background:
                  "color-mix(in oklch, var(--primary) 12%, transparent)",
                border:
                  "1px solid color-mix(in oklch, var(--primary) 35%, transparent)",
              }}
            >
              <span style={{ fontSize: "0.85rem" }}>
                {dt("rebindHint")}
              </span>
              <button
                type="button"
                onClick={cancelRebind}
                style={{
                  border: "none",
                  background: "transparent",
                  color: "var(--muted-foreground)",
                  cursor: "pointer",
                  fontSize: "0.8rem",
                  textDecoration: "underline",
                }}
              >
                {dt("cancel")}
              </button>
            </div>
          )}
          <GroupChatHeader
            title={groupTitle}
            memberCount={memberCount}
            messageCount={messageCount}
            members={members}
            viewerHasCommented={hasJoined}
            viewer={viewer}
            commentStatus={commentStatus}
            siteOwnerUserIds={siteOwnerUserIds}
            onJoin={focusJoin}
          />

          {/* List */}
          {sorted.length > 0 ? (
            <div className="relative">
            <div
              ref={setScrollNode}
              id="chat-scroll"
              data-lenis-prevent
              style={{
                maxHeight: 600,
                overflowY: "auto",
                overscrollBehavior: "contain",
              }}
            >
              {scrollElement ? (
              <VirtualCommentList
                comments={sorted}
                scrollElement={scrollElement}
                hasOlder={hasOlder}
                hasNewer={hasNewer}
                loadingOlder={loadingOlder}
                loadingNewer={loadingNewer}
                errorOlder={errorOlder}
                errorNewer={errorNewer}
                onLoadOlder={loadOlder}
                onLoadNewer={loadNewer}
                onRetryOlder={retryOlder}
                onRetryNewer={retryNewer}
                justJoined={justJoined}
                highlightedId={highlightedId}
                label={groupTitle}
                focusRequest={focusRequest}
                latestToken={latestToken}
                onReturnVisibilityChange={handleReturnVisibility}
              />
              ) : (
                <StaticCommentList comments={sorted} label={groupTitle} />
              )}
            </div>
            {pendingNewComments > 0 && (
              <button
                type="button"
                onClick={() => {
                  setPendingNewComments(0);
                  scrollAfterRefreshRef.current = true;
                  window.dispatchEvent(new CustomEvent("maltose:comment-posted"));
                }}
                className="absolute left-1/2 top-3 z-30 -translate-x-1/2 rounded-full bg-primary px-3.5 py-1.5 text-[0.72rem] font-bold text-primary-foreground shadow-md"
              >
                {pendingNewComments === 1
                  ? dt("newCommentOne")
                  : dt("newCommentMany", { count: pendingNewComments })}
              </button>
            )}
            {showReturn && (
              <button
                type="button"
                onClick={() => void handleReturnLatest()}
                className="absolute bottom-3 right-3 z-20 rounded-full border border-border bg-background/90 px-3.5 py-1.5 text-[0.72rem] font-bold text-foreground shadow-md backdrop-blur transition-colors hover:bg-primary/10 hover:text-primary"
              >
                {dt("backToLatest")}
              </button>
            )}
            </div>
          ) : (
            <div style={{ textAlign: "center", padding: "2rem 1rem" }}>
              <p
                style={{
                  fontSize: "1rem",
                  fontWeight: 700,
                  color: "var(--foreground)",
                }}
              >
                {dt("groupEmpty")}
              </p>
              <p
                style={{
                  marginTop: "0.35rem",
                  fontSize: "0.85rem",
                  fontWeight: 600,
                  color: "var(--muted-foreground)",
                }}
              >
                {dt("groupFirstComment")}
              </p>
            </div>
          )}

          {/* ─── Comment Form ─── */}
          {isOpen && composerDocked && !mobileComposerCollapsed && (
            <div className="comments-composer-spacer" aria-hidden="true" />
          )}
          <div
            ref={dockRef}
            id="comments-composer-dock"
            className={`comments-composer-dock${
              isOpen && composerDocked && !mobileComposerCollapsed
                ? " is-docked"
                : ""
            }${
              mobileComposerCollapsed && composerDocked ? " is-dock-collapsed" : ""
            }`}
          >
            {/* Mobile-only dock header: an explicit way out of the fixed dock so
                long drafts and the reading tools are not trapped underneath it. */}
            {isMobileViewport && isOpen && composerDocked && !composerCollapsed && (
              <div className="comments-composer-dock__bar">
                <span className="comments-composer-dock__bar-label">{dt("writeComment")}</span>
                <button
                  type="button"
                  className="comments-composer-dock__collapse"
                  aria-label={dt("collapseCommentBox")}
                  aria-expanded="true"
                  aria-controls="comments-composer-dock"
                  onClick={() => setCollapsedPreference(true)}
                >
                  <ChevronDown aria-hidden="true" />
                  {dt("collapse")}
                </button>
              </div>
            )}
            <CommentComposerGate
              surface="main"
              viewer={
                user
                  ? {
                      databaseId: currentUserId ?? null,
                      name: user.name || user.preferred_username || user.email,
                      email: user.email,
                      avatarUrl: viewerMember?.avatarUrl ?? null,
                    }
                  : null
              }
              commentsOpen={isOpen}
              postDatabaseId={postDatabaseId}
              parent={parentId}
              replyTargetName={replyingTo}
              leadingAction={returnToReading}
              showIdentity
              identityName={
                user?.name || user?.preferred_username || user?.email
              }
              identityAvatarUrl={viewerMember?.avatarUrl ?? undefined}
              firstComment={!hasJoined}
              title={groupTitle}
              joinCopy={groupJoinCopy}
              joinLabel={groupJoinLabel}
              closedLabel={dt("closedGroup", { title: groupTitle })}
              restore={{
                surface: "main",
                parentId,
                replyTargetName: replyingTo,
              }}
              onCancelReply={() => {
                setParentId(null);
                setReplyingTo(null);
              }}
              onPosted={() => {
                setLiveCount((c) => c + 1);
                if (!hasJoined) {
                  setJoined(true);
                  setJustJoined(true);
                }
                setParentId(null);
                setReplyingTo(null);
              }}
            />
          </div>

          {/* Collapsed dock (mobile): a compact 写评论 pill above the Tabbar.
              The return-to-reading chip rides along so the jump is not lost. */}
          {isMobileViewport &&
            isOpen &&
            composerDocked &&
            composerCollapsed && (
              <div className="comments-composer-fabbar">
                {returnToReading}
                <button
                  type="button"
                  ref={composerFabRef}
                  className="comments-composer-fab"
                  aria-label={dt("expandCommentBox")}
                  aria-expanded="false"
                  aria-controls="comments-composer-dock"
                  onClick={() => setCollapsedPreference(false)}
                >
                  <Pencil aria-hidden="true" />
                  {dt("writeComment")}
                </button>
              </div>
            )}

          {/* Store-driven reply discussion modal; only this surface renders it. */}
          <ReplyPopupModal surface="main" />

          {/* 编辑切换确认（主区/弹窗跨作用域丢弃草稿） */}
          <ConfirmDialog
            open={pendingEdit !== null}
            onOpenChange={(o) => {
              if (!o) setPendingEdit(null);
            }}
            title={dt("discardEditTitle")}
            description={dt("discardEditDescription")}
            confirmLabel={dt("discardAndSwitch")}
            cancelLabel={dt("cancel")}
            onConfirm={() => {
              if (!pendingEdit) return;
              const { id, scope } = pendingEdit;
              setPendingEdit(null);
              startCommentEdit(id, scope);
            }}
          />

          <ConfirmDialog
            open={deleteTarget !== null}
            onOpenChange={(o) => {
              if (!o) setDeleteTarget(null);
            }}
            title={dt("deleteComment")}
            description={dt("deleteCommentDescription")}
            confirmLabel={dt("delete")}
            cancelLabel={dt("cancel")}
            onConfirm={async () => {
              if (!deleteTarget) return;
              try {
                await deleteComment(deleteTarget);
                setLocalComments((prev) =>
                  prev.filter((cc: any) => cc.id !== deleteTarget),
                );
                setLiveCount((c) => Math.max(0, c - 1));
                window.dispatchEvent(new CustomEvent("maltose:comment-posted"));
              } catch (err) {
                console.error("Comment delete failed:", err);
              } finally {
                setDeleteTarget(null);
              }
            }}
          />
        </section>
        </CommentUiProvider>
      </ErrorBoundary>
    </CommentTooltipProvider>
    </CommentReactionSummaryProvider>
  );
}

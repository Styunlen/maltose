import * as React from "react";
import { createPortal } from "react-dom";
import ConfirmDialog from "@/components/ConfirmDialog";
import { CommentReactionSummaryProvider } from "@/components/comment/comment-reaction-context";
import type { ReactionSummary } from "@/api/shared/reactions";
import { commentDateValue } from "@maltose/core/time";
import {
  useCommentEditing,
  startCommentEdit,
  cancelCommentEdit,
  commentEditingStore,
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
import {
  COMMENT_BY_ID_QUERY,
  COMMENT_CHILDREN_QUERY,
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
import { subscribePostEvents } from "@/lib/post-events";
import { applyReactionEvent } from "@/stores/reaction-store";
import {
  VirtualCommentList,
  type VirtualCommentListHandle,
} from "@/components/comment/VirtualCommentList";
import CommentComposerGate from "@/components/comment/CommentComposerGate";
import { CommentUiProvider } from "@/components/comment/CommentUiContext";
import { ReplyPopupModal } from "@/components/comment/ReplyPopupModal";
import {
  closeCommentDiscussion,
  commentDiscussionStore,
  openCommentDiscussion,
  refreshCommentDiscussion,
} from "@/stores/comment-ui-store";
import { CommentTooltipProvider } from "@/components/comment/CommentTooltipProvider";
// Client-side markdown rendering for dynamic comment refresh
import { marked } from "marked";
import DOMPurify from "dompurify";
import { scrollToElement } from "@/lib/scroll";
import { t } from "@/lib/i18n/discussion";
import {
  clearCommentAuthReturn,
  peekCommentAuthReturn,
  type CommentAuthRestore,
} from "@/lib/comment-auth-return";

interface ParagraphCommentsProps {
  comments: any[];
  postDatabaseId: number;
  postUri?: string;
  currentUserId?: number | null;
  user?: {
    sub: string;
    email?: string;
    name?: string;
    preferred_username?: string;
  } | null;
  commentStatus?: string;
  groupTitle?: string;
  groupJoinCopy?: string;
  groupJoinLabel?: string;
  /** Direct reply counts keyed by parent comment id. */
  commentReplyCounts?: Map<number, number> | null;
  /** Descendant counts keyed by comment id. */
  commentSubtreeCounts?: Map<number, number> | null;
  siteOwnerUserIds?: number[];
  blockClientIds?: string[];
  historyPublicDefault?: boolean;
  /** Public SSR reaction summaries for initially rendered comments. */
  initialReactionSummaries?: Record<number, ReactionSummary> | null;
}

/**
 * Paragraph comments (ADR-0036 P3): a React island mounted over the article
 * body. Uses event delegation on `.block-comment-trigger` (rendered by
 * BlockRenderer on CoreParagraph/CoreListItem) to toggle an inline comment
 * panel inserted right after the clicked block. Comments come from the same
 * flat list as the footer CommentSection — two-way synced by construction.
 */
export default function ParagraphComments({
  comments: initialComments,
  postDatabaseId,
  postUri,
  currentUserId,
  user,
  commentStatus = "open",
  groupTitle = t("groupChat"),
  groupJoinCopy,
  groupJoinLabel,
  commentReplyCounts,
  commentSubtreeCounts,
  siteOwnerUserIds,
  blockClientIds = [],
  historyPublicDefault = false,
  initialReactionSummaries,
}: ParagraphCommentsProps) {
  const [activeBlockId, setActiveBlockId] = React.useState<string | null>(null);
  const [comments, setComments] = React.useState<any[]>(initialComments);
  React.useEffect(() => {
    hydratePageComments({ comments: initialComments });
  }, []);
  const [countMaps, setCountMaps] = React.useState<CommentCountMaps>(() => ({
    direct: commentReplyCounts ?? new Map<number, number>(),
    subtree: commentSubtreeCounts ?? new Map<number, number>(),
  }));
  const { editingId, scope } = useCommentEditing();
  const [rebinding, setRebinding] = React.useState<FlatComment | null>(null);
  const [deleteTarget, setDeleteTarget] = React.useState<string | null>(null);
  const [pendingEdit, setPendingEdit] = React.useState<{
    id: string;
    scope: EditScope;
  } | null>(null);
  const [confirmClose, setConfirmClose] = React.useState(false);
  // Comments for the active block are queried by `maltoseBlockClientId`
  // (ADR-0051), so the panel is complete even when the footer window only
  // holds the latest messages. `null` falls back to the shared list (theme
  // not deployed yet / query failed).
  const [remoteBlockComments, setRemoteBlockComments] = React.useState<
    any[] | null
  >(null);
  const [remoteBlockCount, setRemoteBlockCount] = React.useState<
    number | null
  >(null);
  const [blockQueryToken, setBlockQueryToken] = React.useState(0);
  const authRestoreRef = React.useRef<CommentAuthRestore | null>(null);
  const [panelInitialReply, setPanelInitialReply] = React.useState<{
    id: number;
    name: string;
  } | null>(null);

  // Cancel any panel-scoped edit when the island unmounts so an in-progress
  // edit never leaks across pages (mirrors CommentSection's unmount cleanup).
  React.useEffect(() => {
    return () => {
      const t = commentEditingStore.get();
      if (t?.scope === "panel") cancelCommentEdit();
    };
  }, []);

  // The block query may return comments outside the shared footer window;
  // merge them so `commentMap` can resolve panel rows and parent lookups.
  const baseComments = React.useMemo(() => {
    if (!remoteBlockComments) return comments;
    const byId = new Map<number, any>(
      comments.map((c: any) => [c.databaseId, c]),
    );
    for (const c of remoteBlockComments) byId.set(c.databaseId, c);
    return [...byId.values()];
  }, [comments, remoteBlockComments]);
  const baseCommentsRef = React.useRef(baseComments);
  baseCommentsRef.current = baseComments;

  // On-demand parents/replies fetched by the panel (single level per click).
  const panelExtraRef = React.useRef<any[]>([]);
  const [panelExtra, setPanelExtra] = React.useState<any[]>([]);
  const addPanelExtra = React.useCallback((nodes: any[]) => {
    if (!nodes.length) return;
    panelExtraRef.current = mergeCommentLists(panelExtraRef.current, nodes);
    setPanelExtra(panelExtraRef.current);
  }, []);

  const mergedComments = React.useMemo(
    () =>
      panelExtra.length
        ? mergeCommentLists(baseComments, panelExtra)
        : baseComments,
    [baseComments, panelExtra],
  );

  const commentMap = React.useMemo(
    () => buildCommentMap(mergedComments),
    [mergedComments],
  );
  /** Map over base + on-demand extras; safe to call before React re-renders. */
  const buildPanelMap = React.useCallback(
    () =>
      buildCommentMap(
        mergeCommentLists(baseCommentsRef.current, panelExtraRef.current),
      ),
    [],
  );

  // Plan A: reopen the paragraph panel (or a popup opened from it) after the
  // OTP reload. Main consumes its own target and leaves this one alone.
  React.useEffect(() => {
    const target = peekCommentAuthReturn();
    if (!target) return;
    const isMine =
      target.surface === "panel" ||
      (target.surface === "popup" && target.originSurface === "panel");
    if (!isMine) return;
    authRestoreRef.current = target;
    if (target.blockId) setActiveBlockId(target.blockId);
  }, []);

  React.useEffect(() => {
    const target = authRestoreRef.current;
    if (!target) return;
    if (target.surface === "panel") {
      if (!target.blockId) {
        clearCommentAuthReturn();
        authRestoreRef.current = null;
        return;
      }
      setActiveBlockId(target.blockId);
      if (target.parentId != null) {
        setPanelInitialReply({
          id: target.parentId,
          name: target.replyTargetName || t("replies"),
        });
      }
      window.setTimeout(() => {
        const host = document.querySelector<HTMLElement>(
          `[data-block-id="${target.blockId}"]`,
        );
        if (host) scrollToElement(host, { block: "center" });
      }, 280);
      clearCommentAuthReturn();
      authRestoreRef.current = null;
      return;
    }
    if (target.surface === "popup" && target.commentId != null) {
      const comment = buildPanelMap().get(target.commentId);
      if (!comment) return;
      openCommentDiscussion(
        comment,
        "panel",
        () => buildPanelMap(),
        { replyToId: target.parentId },
      );
      clearCommentAuthReturn();
      authRestoreRef.current = null;
    }
  }, [commentMap, buildPanelMap]);

  const blockComments = activeBlockId
    ? comments.filter((c) => c.blockReference?.clientId === activeBlockId)
    : [];
  const panelComments = remoteBlockComments ?? blockComments;

  const flatBlockComments = React.useMemo(
    () =>
      [...panelComments]
        .sort((a, b) => commentDateValue(a) - commentDateValue(b))
        .map((c) => commentMap.get(c.databaseId))
        .filter(Boolean) as FlatComment[],
    [panelComments, commentMap],
  );

  // Two-way sync (ADR-0036 P3): when the footer CommentSection posts/rebinds,
  // it dispatches maltose:comment-posted. The shared page-data store fetches
  // once for every island; the block panel then re-queries its own filtered
  // slice (a different GraphQL filter, not a duplicate of the footer list).
  React.useEffect(() => {
    if (!postUri) return;
    let cancelled = false;
    const onRefresh = async () => {
      try {
        const result = await refreshPageComments(postUri);
        if (cancelled) return;
        const maps = countMapsFromRows(result.counts);
        setCountMaps(maps);
        panelChildrenPageRef.current.clear();
        panelSubtreeCompleteRef.current.clear();
        panelExtraRef.current = applyAuthoritativeCounts(
          panelExtraRef.current,
          maps,
        );
        setRemoteBlockComments((prev) =>
          prev ? applyAuthoritativeCounts(prev, maps) : prev,
        );
      } catch {
        // Keep the previous list; the next post/delete retries.
      }
    };
    const onBlockRefresh = () => setBlockQueryToken((token) => token + 1);
    window.addEventListener("maltose:comment-posted", onRefresh);
    window.addEventListener("maltose:comment-posted", onBlockRefresh);
    window.addEventListener("maltose:block-comments-refresh", onRefresh);
    window.addEventListener("maltose:block-comments-refresh", onBlockRefresh);
    return () => {
      cancelled = true;
      window.removeEventListener("maltose:comment-posted", onRefresh);
      window.removeEventListener("maltose:comment-posted", onBlockRefresh);
      window.removeEventListener("maltose:block-comments-refresh", onRefresh);
      window.removeEventListener("maltose:block-comments-refresh", onBlockRefresh);
    };
  }, [postUri]);

  React.useEffect(() => {
    if (!postDatabaseId) return;
    let pollTimer: number | null = null;
    const stopPolling = () => {
      if (pollTimer !== null) {
        window.clearInterval(pollTimer);
        pollTimer = null;
      }
    };
    const startPolling = () => {
      if (pollTimer !== null) return;
      pollTimer = window.setInterval(() => {
        if (document.visibilityState === "visible") {
          window.dispatchEvent(new CustomEvent("maltose:block-comments-refresh"));
        }
      }, 30_000);
    };
    const unsubscribe = subscribePostEvents(postDatabaseId, (event) => {
      if (
        event.event === "comment.created" ||
        event.event === "comment.updated" ||
        event.event === "comment.deleted"
      ) {
        window.dispatchEvent(new CustomEvent("maltose:block-comments-refresh"));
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
        stopPolling();
        window.dispatchEvent(new CustomEvent("maltose:block-comments-refresh"));
      }
    });
    return () => {
      unsubscribe();
      stopPolling();
    };
  }, [postDatabaseId]);

  React.useEffect(() => {
    const onTriggerClick = (e: MouseEvent) => {
      const trigger = (e.target as HTMLElement).closest(
        ".block-comment-trigger",
      );
      if (!trigger) return;
      e.preventDefault();
      e.stopPropagation();
      const host = trigger.closest("[data-block-id]") as HTMLElement | null;
      const blockId = host?.dataset.blockId;
      if (!blockId) return;
      setPanelInitialReply(null);
      setActiveBlockId((prev) => (prev === blockId ? null : blockId));
    };
    document.addEventListener("click", onTriggerClick);
    return () => document.removeEventListener("click", onTriggerClick);
  }, [postUri]);

  // Touch focus tracking (ADR-0036 2026-09): on hover:none devices no affordance
  // is always-on; instead the block under the finger gets .has-focus so its
  // trigger shows. touchstart pins the block; touchmove re-pins at most every
  // 100ms so a slow scroll carries the affordance from block to block without
  // the chip jittering. The focus lingers on the last block after the finger
  // lifts — a reader can still tap the affordance after scrolling stops — until
  // a new touch pins a different block. Only one block has .has-focus at a time.
  // Listeners are bound unconditionally: desktop mice never fire touch events,
  // so this is a no-op there without needing a (flaky, init-timing-dependent)
  // matchMedia gate.
  React.useEffect(() => {
    let focusEl: HTMLElement | null = null;
    let lastMoveCheck = 0;

    const setFocus = (el: HTMLElement | null) => {
      if (focusEl === el) return;
      focusEl?.classList.remove("has-focus");
      el?.classList.add("has-focus");
      focusEl = el;
    };

    const blockFromPoint = (x: number, y: number): HTMLElement | null => {
      const el = document.elementFromPoint(x, y);
      return el?.closest<HTMLElement>("[data-block-id]") ?? null;
    };

    const onTouchStart = (e: TouchEvent) => {
      const t = e.touches[0];
      if (t) setFocus(blockFromPoint(t.clientX, t.clientY));
    };
    const onTouchMove = (e: TouchEvent) => {
      const now = Date.now();
      if (now - lastMoveCheck < 100) return;
      lastMoveCheck = now;
      const t = e.touches[0];
      if (t) setFocus(blockFromPoint(t.clientX, t.clientY));
    };

    document.addEventListener("touchstart", onTouchStart, { passive: true });
    document.addEventListener("touchmove", onTouchMove, { passive: true });
    return () => {
      document.removeEventListener("touchstart", onTouchStart);
      document.removeEventListener("touchmove", onTouchMove);
      setFocus(null);
    };
  }, [postUri]);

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

  // Independent block query: one panel shows every message anchored to the
  // block, regardless of how much of the footer timeline is loaded.
  React.useEffect(() => {
    if (!activeBlockId || !postUri) {
      setRemoteBlockComments(null);
      setRemoteBlockCount(null);
      return;
    }
    let cancelled = false;
    const query = `query BlockComments($uri: String!, $clientId: String!) {
      nodeByUri(uri: $uri) {
        ... on Post {
          comments(first: 100, where: { order: ASC, maltoseBlockClientId: $clientId }) {
            nodes {
              id databaseId parentId parentDatabaseId content replyCount subtreeCount
              author { node { name email url avatar { url size } ... on User { databaseId } } }
              date dateGmt agentPublic agent commentGeo { country province }
              blockReference { clientId snippet }
              parent { node { ... on Comment { databaseId content author { node { name } } } } }
            }
          }
          blockCommentCounts { clientId count }
        }
        ... on Page {
          comments(first: 100, where: { order: ASC, maltoseBlockClientId: $clientId }) {
            nodes {
              id databaseId parentId parentDatabaseId content replyCount subtreeCount
              author { node { name email url avatar { url size } ... on User { databaseId } } }
              date dateGmt agentPublic agent commentGeo { country province }
              blockReference { clientId snippet }
              parent { node { ... on Comment { databaseId content author { node { name } } } } }
            }
          }
          blockCommentCounts { clientId count }
        }
        ... on Moment {
          comments(first: 100, where: { order: ASC, maltoseBlockClientId: $clientId }) {
            nodes {
              id databaseId parentId parentDatabaseId content replyCount subtreeCount
              author { node { name email url avatar { url size } ... on User { databaseId } } }
              date dateGmt agentPublic agent commentGeo { country province }
              blockReference { clientId snippet }
              parent { node { ... on Comment { databaseId content author { node { name } } } } }
            }
          }
          blockCommentCounts { clientId count }
        }
      }
    }`;
    requestCommentGraphQL(
      query,
      { uri: postUri, clientId: activeBlockId },
      { silent: true },
    )
      .then((d) => {
        if (cancelled) return;
        const connection = d?.nodeByUri;
        const nodes = connection?.comments?.nodes;
        if (!Array.isArray(nodes)) {
          setRemoteBlockComments(null);
          setRemoteBlockCount(null);
          return;
        }
        setRemoteBlockComments(
          nodes.map((node: any) => {
            const parentNode = node.parent?.node;
            return {
              ...node,
              rawContent: node.content || "",
              content: renderMd(node.content || ""),
              replyCount:
                node.replyCount ??
                countMaps.direct.get(node.databaseId) ??
                0,
              subtreeCount:
                node.subtreeCount ??
                countMaps.subtree.get(node.databaseId) ??
                0,
              parent: parentNode
                ? {
                    node: {
                      ...parentNode,
                      content: renderMd(parentNode.content || ""),
                    },
                  }
                : node.parent,
            };
          }),
        );
        const counts = connection?.blockCommentCounts;
        const own = Array.isArray(counts)
          ? counts.find((row: any) => row.clientId === activeBlockId)
          : null;
        setRemoteBlockCount(own?.count ?? null);
      })
      .catch(() => {
        if (cancelled) return;
        // Theme not deployed yet: keep filtering the shared window.
        setRemoteBlockComments(null);
        setRemoteBlockCount(null);
      });
    return () => {
      cancelled = true;
    };
  }, [activeBlockId, postUri, renderMd, blockQueryToken, countMaps]);

  const withCounts = React.useCallback(
    (nodes: any[]) => applyFetchedCounts(nodes, countMaps),
    [countMaps],
  );

  const panelChildrenPageRef = React.useRef<
    Map<number, { cursor: string | null; hasMore: boolean; loaded: boolean }>
  >(new Map());
  const panelChildrenLoadingRef = React.useRef<Set<number>>(new Set());

  const fetchPanelReplies = React.useCallback(
    async (commentId: number, nextPage = false): Promise<void> => {
      if (!postUri || panelChildrenLoadingRef.current.has(commentId)) return;
      const paging = panelChildrenPageRef.current.get(commentId);
      if (paging?.loaded && (!nextPage || !paging.hasMore)) return;
      const current = buildPanelMap().get(commentId);
      const expected = current?.replyCount ?? 0;
      if (!paging) {
        if (expected === 0 || (current && current.children.length >= expected)) {
          panelChildrenPageRef.current.set(commentId, {
            cursor: null,
            hasMore: false,
            loaded: true,
          });
          return;
        }
      }
      panelChildrenLoadingRef.current.add(commentId);
      try {
        const data = await requestCommentGraphQL(COMMENT_CHILDREN_QUERY, {
          uri: postUri,
          parentId: commentId,
          after: paging?.cursor ?? null,
        });
        const page = data?.nodeByUri?.comments;
        if (!page) return;
        addPanelExtra(
          withCounts(normalizeCommentNodes(page.nodes ?? [], renderMd)),
        );
        panelChildrenPageRef.current.set(commentId, {
          cursor: page.pageInfo?.endCursor ?? null,
          hasMore: Boolean(page.pageInfo?.hasNextPage),
          loaded: true,
        });
      } catch (err) {
        console.error("Panel replies failed:", err);
      } finally {
        panelChildrenLoadingRef.current.delete(commentId);
      }
    },
    [postUri, renderMd, addPanelExtra, withCounts, buildPanelMap],
  );

  const hasMorePanelReplies = React.useCallback(
    (commentId: number) =>
      panelChildrenPageRef.current.get(commentId)?.hasMore ?? false,
    [],
  );

  const panelSubtreeCompleteRef = React.useRef<Set<number>>(new Set());
  const panelSubtreeLoadingRef = React.useRef<Set<number>>(new Set());

  const loadPanelSubtree = React.useCallback(
    async (rootId: number, cap: number) => {
      if (!postUri) return { complete: false, loaded: 0 };
      if (panelSubtreeCompleteRef.current.has(rootId)) {
        return { complete: true, loaded: 0 };
      }
      if (panelSubtreeLoadingRef.current.has(rootId)) {
        return { complete: false, loaded: 0 };
      }
      panelSubtreeLoadingRef.current.add(rootId);
      try {
        const result = await loadCommentSubtree({
          postUri,
          rootId,
          cap,
          getMap: buildPanelMap,
          normalizeNodes: (nodes) =>
            withCounts(normalizeCommentNodes(nodes, renderMd)),
          mergeNodes: (nodes) => addPanelExtra(nodes),
        });
        if (result.complete) panelSubtreeCompleteRef.current.add(rootId);
        return result;
      } finally {
        panelSubtreeLoadingRef.current.delete(rootId);
      }
    },
    [postUri, renderMd, withCounts, buildPanelMap, addPanelExtra],
  );

  const openPanelReplies = React.useCallback(
    async (comment: FlatComment) => {
      await fetchPanelReplies(comment.databaseId);
      const map = buildPanelMap();
      openCommentDiscussion(
        map.get(comment.databaseId) ?? comment,
        "panel",
        () => buildPanelMap(),
      );
    },
    [fetchPanelReplies, buildPanelMap],
  );

  /** Fetch one comment by id (single row) into the panel's extra map. */
  const fetchPanelComment = React.useCallback(
    async (id: number): Promise<FlatComment | null> => {
      const existing = buildPanelMap().get(id);
      if (existing) return existing;
      try {
        const data = await requestCommentGraphQL(COMMENT_BY_ID_QUERY, { id });
        const node = data?.comment;
        if (!node) return null;
        addPanelExtra(withCounts(normalizeCommentNodes([node], renderMd)));
        return buildPanelMap().get(id) ?? null;
      } catch (err) {
        console.error("Panel comment fetch failed:", err);
        return null;
      }
    },
    [buildPanelMap, addPanelExtra, withCounts, renderMd],
  );

  const openPanelCommentById = React.useCallback(
    async (id: number) => {
      const target = await fetchPanelComment(id);
      if (target) await openPanelReplies(target);
    },
    [fetchPanelComment, openPanelReplies],
  );

  /** Walk up to the thread root, fetching any missing ancestors (bounded). */
  const openPanelRootById = React.useCallback(
    async (id: number) => {
      let current = buildPanelMap().get(id) ?? (await fetchPanelComment(id));
      const seen = new Set<number>();
      for (let depth = 0; current?.parentId && depth < 20; depth += 1) {
        const parentId = current.parentId;
        if (seen.has(parentId)) break;
        seen.add(parentId);
        if (!buildPanelMap().has(parentId)) {
          const fetched = await fetchPanelComment(parentId);
          if (!fetched) break;
        }
        current = buildPanelMap().get(parentId) ?? current;
      }
      if (current) await openPanelReplies(current);
    },
    [buildPanelMap, fetchPanelComment, openPanelReplies],
  );

  const onMention = React.useCallback((targetId: string) => {
    const el = document.getElementById(targetId);
    if (!el) return;
    el.scrollIntoView({ behavior: "smooth", block: "center" });
    el.classList.add("chat-highlight");
    setTimeout(() => el.classList.remove("chat-highlight"), 2000);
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

  // 请求进入编辑态。若已有其他评论处于编辑态（不同 id），先弹确认
  // 丢弃草稿再切换。scope 由调用方传入（panel 或 popup），确认后沿用。
  const onEditRequest = React.useCallback(
    (id: string, nextScope: EditScope = "panel") => {
      if (editingId && editingId !== id) {
        setPendingEdit({ id, scope: nextScope });
        return;
      }
      startCommentEdit(id, nextScope);
    },
    [editingId],
  );

  const onEditSave = React.useCallback((commentId: string, md: string) => {
    setComments((prev) =>
      prev.map((c: any) =>
        c.id === commentId ? { ...c, content: renderMd(md), editedAt: new Date().toISOString() } : c,
      ),
    );
    cancelCommentEdit();
    // Keep the footer section in sync with the paragraph panel.
    window.dispatchEvent(new CustomEvent("maltose:comment-posted"));
  }, []);

  const onDelete = React.useCallback((commentId: string) => {
    setDeleteTarget(commentId);
  }, []);

  const requestClosePanel = React.useCallback(() => {
    if (scope === "panel" && editingId) {
      setConfirmClose(true);
      return;
    }
    cancelRebind();
    setPanelInitialReply(null);
    setActiveBlockId(null);
  }, [scope, editingId, cancelRebind]);

  return (
    <CommentReactionSummaryProvider value={initialReactionSummaries ?? null}>
    <CommentTooltipProvider>
      <div data-paragraph-comments-root>
        {activeBlockId && (
          <ParagraphCommentPanel
            key={activeBlockId}
            blockId={activeBlockId}
            comments={flatBlockComments}
            totalCount={remoteBlockCount ?? panelComments.length}
            commentMap={commentMap}
            viewer={
              user
                ? {
                    databaseId: currentUserId ?? null,
                    name: user.name || user.preferred_username || user.email,
                    email: user.email,
                    avatarUrl: null,
                  }
                : null
            }
            commentsOpen={commentStatus === "open"}
            groupTitle={groupTitle}
            groupJoinCopy={groupJoinCopy}
            groupJoinLabel={groupJoinLabel}
            initialReplyTarget={panelInitialReply}
            onClose={requestClosePanel}
            postDatabaseId={postDatabaseId}
            currentUserId={currentUserId}
            siteOwnerUserIds={siteOwnerUserIds}
            blockClientIds={blockClientIds}
            onRebind={startRebind}
            onBlockRefClick={scrollToBlock}
            onMention={onMention}
            onEditRequest={onEditRequest}
            onEditSave={onEditSave}
            onEditCancel={cancelCommentEdit}
            onDelete={onDelete}
            onOpenReplies={openPanelReplies}
            onOpenCommentById={openPanelCommentById}
            onOpenRootComment={openPanelRootById}
            loadReplies={fetchPanelReplies}
            loadMoreReplies={(commentId: number) =>
              fetchPanelReplies(commentId, true)
            }
            loadSubtree={loadPanelSubtree}
            hasMoreReplies={hasMorePanelReplies}
            historyPublicDefault={historyPublicDefault}
          />
        )}

        {/* 编辑切换确认（丢弃未保存的草稿） */}
        <ConfirmDialog
          open={pendingEdit !== null}
          onOpenChange={(o) => {
            if (!o) setPendingEdit(null);
          }}
          title={t("discardEditTitle")}
          description={t("discardEditDescription")}
          confirmLabel={t("discardAndSwitch")}
          cancelLabel={t("cancel")}
          onConfirm={() => {
            if (!pendingEdit) return;
            const { id, scope } = pendingEdit;
            setPendingEdit(null);
            startCommentEdit(id, scope);
          }}
        />

        {/* 段落面板关闭确认（面板内有编辑态） */}
        <ConfirmDialog
          open={confirmClose}
          onOpenChange={(o) => {
            if (!o) setConfirmClose(false);
          }}
          title={t("closeParagraphTitle")}
          description={t("closeParagraphDescription")}
          confirmLabel={t("closeAndDiscard")}
          cancelLabel={t("cancel")}
          onConfirm={() => {
            setConfirmClose(false);
            cancelCommentEdit();
            cancelRebind();
            setActiveBlockId(null);
          }}
        />

        <ConfirmDialog
          open={deleteTarget !== null}
          onOpenChange={(o) => {
            if (!o) setDeleteTarget(null);
          }}
          title={t("deleteComment")}
          description={t("deleteCommentDescription")}
          confirmLabel={t("delete")}
          cancelLabel={t("cancel")}
          onConfirm={async () => {
            if (!deleteTarget) return;
            try {
              await deleteComment(deleteTarget);
              setComments((prev) =>
                prev.filter((c: any) => c.id !== deleteTarget),
              );
              window.dispatchEvent(new CustomEvent("maltose:comment-posted"));
            } catch (err) {
              console.error("Comment delete failed:", err);
            } finally {
              setDeleteTarget(null);
            }
          }}
        />
      </div>
    </CommentTooltipProvider>
    </CommentReactionSummaryProvider>
  );
}

function ParagraphCommentPanel({
  blockId,
  comments,
  totalCount,
  commentMap,
  viewer,
  commentsOpen,
  groupTitle,
  groupJoinCopy,
  groupJoinLabel,
  initialReplyTarget,
  onClose,
  postDatabaseId,
  currentUserId,
  siteOwnerUserIds,
  blockClientIds,
  onRebind,
  onBlockRefClick,
  onMention,
  onEditRequest,
  onEditSave,
  onEditCancel,
  onDelete,
  onOpenReplies,
  onOpenCommentById,
  onOpenRootComment,
  loadReplies,
  loadMoreReplies,
  loadSubtree,
  hasMoreReplies,
  historyPublicDefault = false,
}: {
  blockId: string;
  comments: FlatComment[];
  totalCount: number;
  commentMap: Map<number, FlatComment>;
  viewer?: {
    databaseId?: number | null;
    name?: string | null;
    email?: string | null;
    avatarUrl?: string | null;
  } | null;
  commentsOpen: boolean;
  groupTitle: string;
  groupJoinCopy?: string;
  groupJoinLabel?: string;
  initialReplyTarget?: { id: number; name: string } | null;
  onClose: () => void;
  postDatabaseId: number;
  currentUserId?: number | null;
  siteOwnerUserIds?: number[];
  blockClientIds?: string[];
  onRebind?: (comment: FlatComment) => void;
  onBlockRefClick?: (clientId: string) => void;
  onMention: (targetId: string) => void;
  onEditRequest: (id: string, scope?: EditScope) => void;
  onEditSave: (commentId: string, md: string) => void;
  onEditCancel: () => void;
  onDelete: (commentId: string) => void;
  onOpenReplies: (comment: FlatComment) => void;
  onOpenCommentById: (id: number) => void;
  onOpenRootComment: (id: number) => void;
  loadReplies: (commentId: number) => Promise<void>;
  loadMoreReplies: (commentId: number) => Promise<void>;
  loadSubtree: (
    rootId: number,
    cap: number,
  ) => Promise<{ complete: boolean; loaded: number }>;
  hasMoreReplies: (commentId: number) => boolean;
  historyPublicDefault?: boolean;
}) {
  const [pos, setPos] = React.useState<{ top: number } | null>(null);
  const [replyTarget, setReplyTarget] = React.useState<{
    id: number;
    name: string;
  } | null>(initialReplyTarget ?? null);
  const [blockRef, setBlockRef] = React.useState<{
    clientId: string;
    snippet: string;
  } | null>(null);
  const [scrollElement, setScrollElement] = React.useState<HTMLDivElement | null>(
    null,
  );
  const setScrollNode = React.useCallback((node: HTMLDivElement | null) => {
    setScrollElement(node);
  }, []);

  React.useEffect(() => {
    return () => {
      if (commentDiscussionStore.get()?.surface === "panel") {
        closeCommentDiscussion();
      }
    };
  }, []);

  React.useEffect(() => {
    if (commentDiscussionStore.get()?.surface === "panel") {
      refreshCommentDiscussion();
    }
  }, [comments, commentMap]);

  React.useLayoutEffect(() => {
    const host = document.querySelector<HTMLElement>(
      `[data-block-id="${blockId}"]`,
    );
    if (host) {
      const rect = host.getBoundingClientRect();
      setPos({ top: rect.bottom + window.scrollY + 8 });
    }
  }, [blockId]);

  React.useEffect(() => {
    const host = document.querySelector<HTMLElement>(
      `[data-block-id="${blockId}"]`,
    );
    // Exclude the affordance button (trigger/count) from the snippet text.
    const clone = host?.cloneNode(true) as HTMLElement | null;
    clone
      ?.querySelectorAll(".block-comment-trigger")
      .forEach((el) => el.remove());
    const raw = clone?.textContent?.replace(/\s+/g, " ").trim() ?? "";
    setBlockRef({ clientId: blockId, snippet: raw.slice(0, 80) });
  }, [blockId]);

  const startReply = React.useCallback((id: number, name: string) => {
    setReplyTarget({ id, name });
  }, []);

  const handleStartReply = React.useCallback(
    (comment: FlatComment) => {
      // Preserve the real parent; WordPress only flattens at display time.
      startReply(comment.databaseId, comment.author.node.name);
    },
    [startReply],
  );

  const uiValue = React.useMemo(
    () => ({
      currentUserId,
      siteOwnerUserIds,
      blockClientIds,
      historyPublicDefault,
      viewer,
      postDatabaseId,
      commentsOpen,
      groupTitle,
      groupJoinCopy,
      groupJoinLabel,
      blockClientId: blockId,
      openReplies: onOpenReplies,
      loadReplies,
      loadMoreReplies,
      loadSubtree,
      hasMoreReplies,
      startReply: handleStartReply,
      onMention,
      onOpenParent: (id: number) => {
        const parentId = commentMap.get(id)?.parentId;
        if (parentId) onOpenCommentById(parentId);
      },
      onOpenRoot: (id: number) => onOpenRootComment(id),
      onEditRequest,
      onEditSave,
      onEditCancel,
      onDelete,
      onRebind,
      onBlockRefClick,
    }),
    [
      currentUserId,
      siteOwnerUserIds,
      blockClientIds,
      historyPublicDefault,
      viewer,
      postDatabaseId,
      commentsOpen,
      groupTitle,
      groupJoinCopy,
      groupJoinLabel,
      blockId,
      onOpenReplies,
      onOpenCommentById,
      onOpenRootComment,
      loadReplies,
      loadMoreReplies,
      loadSubtree,
      hasMoreReplies,
      handleStartReply,
      onMention,
      commentMap,
      onEditRequest,
      onEditSave,
      onEditCancel,
      onDelete,
      onRebind,
      onBlockRefClick,
    ],
  );

  if (!pos) return null;

  // Portal to body + absolute positioning keeps the panel visually anchored
  // under the clicked block without moving React-rendered DOM (insertAdjacent
  // on a React node desyncs the virtual DOM on re-render).
  return createPortal(
    <CommentUiProvider value={uiValue}>
      <div
        className="paragraph-comment-panel paragraph-comment-panel--floating"
        style={{ top: pos.top }}
        data-block-comment-panel
      >
        <div className="paragraph-comment-panel__head">
          <span className="paragraph-comment-panel__title">{t("paragraphCommentsTitle")}</span>
          <span className="paragraph-comment-panel__count">
            {totalCount}
          </span>
          <button
            type="button"
            className="paragraph-comment-panel__close"
            onClick={onClose}
            aria-label={t("close")}
          >
            <svg
              viewBox="0 0 24 24"
              width="14"
              height="14"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              aria-hidden="true"
            >
              <path d="M18 6 6 18M6 6l12 12" />
            </svg>
          </button>
        </div>
        {comments.length === 0 ? (
          <p className="paragraph-comment-panel__empty">
            {t("paragraphCommentsEmpty")}
          </p>
        ) : (
          <div
            ref={setScrollNode}
            className="paragraph-comment-panel__scroll"
            data-lenis-prevent
          >
            {scrollElement && (
              <VirtualCommentList
                variant="panel"
                comments={comments}
                scrollElement={scrollElement}
                initialScroll="bottom"
                label={t("paragraphCommentsTitle")}
              />
            )}
          </div>
        )}
        <div className="paragraph-comment-panel__compose">
          <CommentComposerGate
            surface="panel"
            viewer={viewer}
            commentsOpen={commentsOpen}
            postDatabaseId={postDatabaseId}
            blockReference={blockRef}
            parent={replyTarget?.id}
            replyTargetName={replyTarget?.name}
            onCancelReply={() => setReplyTarget(null)}
            onPosted={() => {
              setReplyTarget(null);
            }}
            variant="panel"
            minHeight={120}
            title={groupTitle}
            joinCopy={groupJoinCopy}
            joinLabel={groupJoinLabel}
            closedLabel={t("paragraphCommentsClosed")}
            restore={{
              surface: "panel",
              blockId,
              parentId: replyTarget?.id ?? null,
              replyTargetName: replyTarget?.name ?? null,
            }}
          />
        </div>
      </div>
      <ReplyPopupModal surface="panel" />
    </CommentUiProvider>,
    document.body,
  );
}

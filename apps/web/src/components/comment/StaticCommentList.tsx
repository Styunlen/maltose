import * as React from "react";
import { t } from "@/lib/i18n/discussion";
import { MessageGroup } from "@/components/ui/message";
import { ChatMessage } from "./ChatMessage";
import {
  buildChatSections,
  buildCommentChatRows,
  type FlatComment,
} from "@maltose/core/comment";

/**
 * Non-virtualized first window, rendered on the server and during hydration.
 *
 * TanStack Virtual has no measurements during SSR, so the virtual list renders
 * nothing into the HTML. Crawlers (and the pre-hydration first paint) would see
 * an empty comments section. This component renders the same chat rows in
 * normal flow for the first `limit` messages; the footer swaps to the
 * virtualized list as soon as its scroll container is mounted.
 */
export function StaticCommentList({
  comments,
  label = t("groupChat"),
  limit = 20,
}: {
  comments: FlatComment[];
  label?: string;
  limit?: number;
}) {
  const rows = React.useMemo(() => {
    const all = buildCommentChatRows(buildChatSections(comments));
    const out: typeof all = [];
    let seen = 0;
    for (const row of all) {
      if (row.kind === "comment") {
        if (seen >= limit) break;
        seen += 1;
      }
      out.push(row);
    }
    return out;
  }, [comments, limit]);

  return (
    <div role="list" aria-label={label}>
      {rows.map((row) => {
        if (row.kind === "comment") {
          return (
            <MessageGroup key={row.key} role="listitem" className="px-1">
              <ChatMessage
                comment={row.comment}
                showAvatar={row.showAvatar}
                showHeader={row.showHeader}
                scope="main"
              />
            </MessageGroup>
          );
        }
        if (row.kind === "day") {
          return (
            <div key={row.key} className="flex justify-center py-3">
              <span className="rounded-full border border-border/60 bg-background/80 px-3 py-0.5 text-[0.68rem] font-semibold text-muted-foreground">
                {row.label}
              </span>
            </div>
          );
        }
        return null;
      })}
    </div>
  );
}

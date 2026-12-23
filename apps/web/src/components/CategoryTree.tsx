import { ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";
import { localizedHref } from "@/lib/i18n";

/**
 * Recursive category tree for `/categories` (ADR-0045). Server-rendered only
 * (no client directive): every level nests in its own <ul>, children hang off
 * a continuous left rail, roots read heavier than descendants. Counts are
 * WordPress' direct post counts (parents are not re-summed).
 */
export interface CategoryNode {
  id: string;
  name: string;
  uri: string;
  count: number;
  children: CategoryNode[];
}

function CategoryBranch({
  node,
  depth,
}: {
  node: CategoryNode;
  depth: number;
}) {
  const isRoot = depth === 0;
  return (
    <li>
      <a
        href={localizedHref(node.uri)}
        className={cn(
          "flex min-h-11 items-center gap-2 rounded-xl transition-colors active:scale-[0.995]",
          isRoot
            ? "border border-border/50 bg-card px-3 py-2 hover:border-primary/40"
            : "px-2 py-2 hover:bg-muted/60 active:bg-primary/[0.06]",
        )}
      >
        <span
          className={cn(
            "min-w-0 flex-1 truncate",
            isRoot
              ? "text-sm font-semibold text-foreground"
              : "text-[0.82rem] text-foreground/80",
          )}
        >
          {node.name}
        </span>
        <span
          className={cn(
            "shrink-0 text-[0.7rem] font-bold tabular-nums",
            isRoot
              ? "text-mint-700 dark:text-mint-300"
              : "text-muted-foreground",
          )}
        >
          {node.count}
        </span>
        <ChevronRight className="size-3.5 shrink-0 text-muted-foreground/60" />
      </a>
      {node.children.length > 0 && (
        <ul className="mt-1.5 ml-4 space-y-0.5 border-l border-border pl-3">
          {node.children.map((child) => (
            <CategoryBranch key={child.id} node={child} depth={depth + 1} />
          ))}
        </ul>
      )}
    </li>
  );
}

export default function CategoryTree({ nodes }: { nodes: CategoryNode[] }) {
  return (
    <ul className="space-y-2">
      {nodes.map((node) => (
        <CategoryBranch key={node.id} node={node} depth={0} />
      ))}
    </ul>
  );
}

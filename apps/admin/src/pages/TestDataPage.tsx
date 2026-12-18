import * as React from "react";
import { Button, Card, PageHeader } from "../components";
import { toast } from "../lib/toast";
import {
  adminApi,
  type TestCommentCleanup,
  type TestCommentResult,
  type TestCommentStatus,
} from "../lib/api";

const BATCH_SIZE = 20;

/** Mirrors the generator: one chain root every 8 top-level comments, plus #5. */
function estimateNested(count: number, depth: number): number {
  let roots = 0;
  for (let i = 2; i < count; i += 8) roots += 1;
  if (count > 4) roots += 1;
  return roots * (depth - 1) + 1;
}

export function TestDataPage() {
  const [status, setStatus] = React.useState<TestCommentStatus | null>(null);
  const [count, setCount] = React.useState(120);
  const [nested, setNested] = React.useState(true);
  const [depth, setDepth] = React.useState(5);
  const [cleanFirst, setCleanFirst] = React.useState(false);
  const [deletePage, setDeletePage] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [progress, setProgress] = React.useState<{
    done: number;
    total: number;
  } | null>(null);
  const [lastResult, setLastResult] = React.useState<
    TestCommentResult | TestCommentCleanup | null
  >(null);

  const load = React.useCallback(() => {
    adminApi
      .testCommentsStatus()
      .then(setStatus)
      .catch((error) =>
        toast.error(
          error instanceof Error ? error.message : "测试数据状态加载失败",
        ),
      );
  }, []);

  React.useEffect(() => {
    load();
  }, [load]);

  const generate = async () => {
    const estimatedNested = nested ? estimateNested(count, depth) : 0;
    const estimatedTotal = count + estimatedNested;
    const cleanLine = cleanFirst
      ? "\n\n将先删除所有现有测试评论（保留 /分页测试 页面）再重新生成（干净替换）。"
      : (status?.commentCount ?? 0) > 0
        ? `\n\n当前已有 ${status?.commentCount} 条测试评论，本次将追加。`
        : "";
    if (
      !window.confirm(
        `将在 /分页测试 生成约 ${estimatedTotal} 条评论（顶层 ${count}${nested ? ` / 嵌套约 ${estimatedNested}，最大 ${depth} 层` : "，不含嵌套"}）。${cleanLine}\n\n将分 ${Math.ceil(count / BATCH_SIZE)} 批执行，仅供压测；请勿在生产环境随意执行。继续？`,
      )
    ) {
      return;
    }
    setBusy(true);
    setProgress({ done: 0, total: count });
    let processed = 0;
    try {
      let cleaned = 0;
      if (cleanFirst) {
        const cleanupResult = await adminApi.testCommentsCleanup({
          deletePage: false,
        });
        cleaned = cleanupResult.comments;
      }
      let offset = 0;
      let created = 0;
      let nestedCount = 0;
      let maxDepth = 1;
      let latestReplyId = 0;
      let pageId = 0;

      while (offset < count) {
        const batch = Math.min(BATCH_SIZE, count - offset);
        const final = offset + batch >= count;
        const result = await adminApi.testCommentsGenerate({
          count,
          nested,
          depth,
          offset,
          batch,
          final,
          latestReplyId,
        });
        pageId = result.pageId || pageId;
        created += result.created;
        nestedCount += result.nested;
        maxDepth = Math.max(maxDepth, result.maxDepth);
        latestReplyId = result.latestReplyId ?? latestReplyId;
        offset += batch;
        processed = offset;
        setProgress({ done: offset, total: count });
      }

      const summary: TestCommentResult = {
        pageId,
        created,
        nested: nestedCount,
        latestReplyTarget: 0,
        maxDepth,
        latestReplyId,
      };
      setLastResult(summary);
      const total = created + nestedCount;
      toast.success(
        `${cleaned > 0 ? `已清理 ${cleaned} 条旧测试评论；` : ""}已生成测试页与 ${total} 条评论（顶层 ${created} / 嵌套 ${nestedCount} / 最大 ${maxDepth} 层）`,
      );
      load();
    } catch (error) {
      toast.error(
        `${processed > 0 ? `已生成 ${processed} 条顶层评论；` : ""}${
          error instanceof Error ? error.message : "生成测试数据失败"
        } 请清理后重试。`,
      );
    } finally {
      setProgress(null);
      setBusy(false);
    }
  };

  const cleanup = async () => {
    const warning = deletePage
      ? "将删除所有带 maltose_pagination_test 标记的测试评论，以及 /分页测试 页面。\n\n此操作不可撤销，继续？"
      : "将删除所有带 maltose_pagination_test 标记的测试评论，并保留 /分页测试 页面。\n\n此操作不可撤销，继续？";
    if (!window.confirm(warning)) {
      return;
    }
    setBusy(true);
    try {
      const result = await adminApi.testCommentsCleanup({ deletePage });
      setLastResult(result);
      toast.success(
        `已清理 ${result.comments} 条测试评论${result.page ? "，测试页已删除" : "，测试页已保留"}`,
      );
      load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "清理测试数据失败");
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <PageHeader
        title="测试数据"
        description="生成 /分页测试 页面与评论，用于压测分页、虚拟列表、块过滤和成员面板。"
      />

      <Card className="mb-4">
        <div className="mb-1 text-sm font-semibold">当前状态</div>
        {status === null ? (
          <p className="py-2 text-sm text-muted-foreground">加载中…</p>
        ) : (
          <div className="space-y-1 text-sm text-muted-foreground">
            <p>
              测试页：
              {status.hasPage ? `已存在（ID ${status.pageId}）` : "不存在"}
              {status.pageUrl && (
                <>
                  {" · "}
                  <a
                    href={status.pageUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-semibold text-primary hover:underline"
                  >
                    打开测试页
                  </a>
                </>
              )}
            </p>
            <p>测试评论：{status.commentCount} 条</p>
            {status.commentCount > 0 && (
              <p className="rounded border border-amber-300/60 bg-amber-50 px-2 py-1 text-xs text-amber-800 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-200">
                已存在测试评论。再次生成会<strong>追加</strong>而不是替换；
                勾选下方「生成前先清理」可得到干净数据集，或手动点击清理。
              </p>
            )}
          </div>
        )}
      </Card>

      <Card className="mb-4">
        <div className="mb-1 text-sm font-semibold">生成测试数据</div>
        <p className="mb-3 text-xs text-muted-foreground">
          测试页会标记 `maltose_test_page` 并 noindex、不进 sitemap；评论会打
          `maltose_pagination_test` 标记，便于幂等清理。
        </p>
        <div className="flex flex-wrap items-end gap-3">
          <label className="flex flex-col gap-1 text-xs text-muted-foreground">
            评论数量
            <select
              value={count}
              onChange={(event) => setCount(Number(event.target.value))}
              className="w-40"
            >
              <option value={120}>120（默认）</option>
              <option value={500}>500（虚拟列表压测）</option>
            </select>
          </label>
          <label className="flex flex-col gap-1 text-xs text-muted-foreground">
            最大嵌套层级
            <select
              value={depth}
              onChange={(event) => setDepth(Number(event.target.value))}
              disabled={!nested}
              className="w-52 disabled:opacity-50"
            >
              {[2, 3, 4, 5].map((value) => (
                <option key={value} value={value}>
                  {value} 层（顶层 + {value - 1} 级回复）
                </option>
              ))}
            </select>
          </label>
          <label className="flex items-center gap-2 pb-2 text-sm">
            <input
              type="checkbox"
              checked={nested}
              onChange={(event) => setNested(event.target.checked)}
            />
            含嵌套回复
          </label>
          <label className="flex items-center gap-2 pb-2 text-sm">
            <input
              type="checkbox"
              checked={cleanFirst}
              onChange={(event) => setCleanFirst(event.target.checked)}
            />
            生成前先清理
          </label>
          <Button onClick={generate} disabled={busy}>
            {busy ? "处理中…" : "生成测试数据"}
          </Button>
        </div>
        {progress && (
          <p className="mt-2 text-xs text-muted-foreground">
            生成中 {progress.done}/{progress.total} 条顶层评论…
          </p>
        )}
      </Card>

      <Card>
        <div className="mb-1 text-sm font-semibold">清理测试数据</div>
        <p className="mb-3 text-xs text-muted-foreground">
          只删除带测试标记的评论，不影响真实评论；默认保留 /分页测试 页面，方便继续回归测试。
        </p>
        <label className="mb-3 flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={deletePage}
            onChange={(event) => setDeletePage(event.target.checked)}
          />
          同时删除 /分页测试 页面
        </label>
        <div>
          <Button variant="danger" onClick={cleanup} disabled={busy}>
            {busy ? "处理中…" : "清理测试数据"}
          </Button>
        </div>
        {lastResult && (
          <p className="mt-3 break-all text-xs text-muted-foreground">
            最近一次结果：
            <code>{JSON.stringify(lastResult)}</code>
          </p>
        )}
      </Card>
    </>
  );
}

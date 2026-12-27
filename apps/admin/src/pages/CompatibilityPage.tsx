import * as React from "react";
import { Button, Card, PageHeader, TextInput } from "../components";
import { toast } from "../lib/toast";
import { tAdmin as t } from "../lib/i18n";
import {
  adminApi,
  type ContentFilterItem,
  type ContentFilterStatus,
  type DocumentPolicy,
  type DocumentPolicyPayload,
  type HeadOwner,
  type ReactionLegacyPreview,
} from "../lib/api";

const HEAD_KEYS: { key: string; label: string }[] = [
  { key: "title", label: "title" },
  { key: "meta:description", label: "meta description" },
  { key: "meta:robots", label: "meta robots" },
  { key: "canonical", label: "canonical" },
  { key: "og:title", label: "og:title" },
  { key: "og:description", label: "og:description" },
  { key: "twitter:card", label: "twitter:card" },
];

const DOCUMENT_STATUS: ContentFilterStatus[] = [
  "unsupported",
  "planned",
  "ignored",
];

function clonePolicy(policy: DocumentPolicy): DocumentPolicy {
  return JSON.parse(JSON.stringify(policy)) as DocumentPolicy;
}

function sourceLabel(item: ContentFilterItem): string {
  if (item.source.type === "plugin") {
    return `${item.source.name ?? item.source.slug ?? "plugin"} ${
      item.source.version ? `v${item.source.version}` : ""
    }`.trim();
  }
  return item.source.type;
}

function issueLinks(data: DocumentPolicyPayload, item: ContentFilterItem) {
  const repo = (data.policy.repoUrl || "").replace(/\/$/, "");
  if (!repo) return null;
  const search = `${repo}/issues?q=${encodeURIComponent(
    `is%3Aissue "${item.id}"`,
  )}`;
  if (item.issue) return { search, existing: item.issue, newIssue: null };
  const title = `[Content filter] ${item.id} (${sourceLabel(item)})`;
  const body = [
    "### Unsupported document-level content filter",
    "",
    `- callback: \`${item.id}\``,
    `- source: ${sourceLabel(item)}`,
    `- priority: ${item.priority}`,
    `- classification: ${item.classification}`,
    `- WordPress: ${data.versions.wp}`,
    `- cacheVersion: \`${data.versions.cacheVersion}\``,
    "",
    "### Expected behavior",
    "",
    "<!-- Describe what the plugin adds to the article body. -->",
  ].join("\n");
  const newIssue = `${repo}/issues/new?title=${encodeURIComponent(
    title,
  )}&body=${encodeURIComponent(body)}&labels=${encodeURIComponent(
    "needs-triage,content-filter",
  )}`;
  return { search, existing: null, newIssue };
}

export function CompatibilityPage() {
  const [data, setData] = React.useState<DocumentPolicyPayload | null>(null);
  const [policy, setPolicy] = React.useState<DocumentPolicy | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [reactionPreview, setReactionPreview] =
    React.useState<ReactionLegacyPreview | null>(null);
  const [reactionBusy, setReactionBusy] = React.useState(false);

  const load = React.useCallback(() => {
    adminApi
      .documentPolicy()
      .then((payload) => {
        setData(payload);
        setPolicy(clonePolicy(payload.policy));
      })
      .catch((error) =>
        toast.error(error instanceof Error ? error.message : t("compatibility.loadError")),
      );
  }, []);

  React.useEffect(load, [load]);

  const loadReactionPreview = React.useCallback(() => {
    adminApi
      .reactionLegacyPreview()
      .then(setReactionPreview)
      .catch(() => {
        // The card stays hidden when the endpoint/table is unavailable.
      });
  }, []);

  React.useEffect(loadReactionPreview, [loadReactionPreview]);

  const migrateReactions = async () => {
    setReactionBusy(true);
    try {
      const result = await adminApi.reactionLegacyMigrate();
      setReactionPreview(result.preview);
      toast.success(
        result.already
          ? t("compatibility.migration.already")
          : t("compatibility.migration.done", { count: result.preview.total_weight }),
      );
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t("compatibility.migrateError"));
    } finally {
      setReactionBusy(false);
    }
  };

  if (!data || !policy) {
    return <div className="text-sm text-muted-foreground">{t("加载中…")}</div>;
  }

  const setHeadDefault = (value: HeadOwner) =>
    setPolicy((prev) =>
      prev ? { ...prev, head: { ...prev.head, default: value } } : prev,
    );

  const setHeadOverride = (key: string, value: "" | HeadOwner) =>
    setPolicy((prev) => {
      if (!prev) return prev;
      const overrides = { ...prev.head.overrides };
      if (value === "") delete overrides[key];
      else overrides[key] = value;
      return { ...prev, head: { ...prev.head, overrides } };
    });

  const setFilterStatus = (
    item: ContentFilterItem,
    status: ContentFilterStatus,
  ) =>
    setPolicy((prev) => {
      if (!prev) return prev;
      const current = prev.contentFilters.documentLevel[item.id] ?? {};
      return {
        ...prev,
        contentFilters: {
          documentLevel: {
            ...prev.contentFilters.documentLevel,
            [item.id]: { ...current, status },
          },
        },
      };
    });

  const save = async () => {
    setBusy(true);
    try {
      const saved = await adminApi.saveDocumentPolicy(policy);
      setData(saved);
      setPolicy(clonePolicy(saved.policy));
      toast.success(t("compatibility.saved"));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t("compatibility.saveError"));
    } finally {
      setBusy(false);
    }
  };

  const rescan = async () => {
    setBusy(true);
    try {
      const refreshed = await adminApi.rescanDocumentPolicy();
      setData(refreshed);
      toast.success(t("compatibility.scanned"));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t("compatibility.scanError"));
    } finally {
      setBusy(false);
    }
  };

  const purge = async () => {
    setBusy(true);
    try {
      const refreshed = await adminApi.purgeDocumentCache();
      setData(refreshed);
      setPolicy(clonePolicy(refreshed.policy));
      toast.success(t("compatibility.cacheCleared"));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t("compatibility.cleanupError"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <PageHeader
        title={t("兼容性")}
        description={t("Document slots、head 归属与插件 content filter 的兼容策略（ADR-0067）")}
        actions={
          <div className="flex gap-2">
            <Button variant="secondary" onClick={rescan} disabled={busy}>

              {t("重新扫描")}
            </Button>
            <Button onClick={save} disabled={busy}>

              {t("保存策略")}
            </Button>
          </div>
        }
      />

      <div className="mb-5 rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm text-amber-900 dark:text-amber-200">
        <div className="font-semibold">{t("Head 策略生效延迟")}</div>
        <p className="mt-1 text-xs leading-relaxed opacity-90">

          {t("策略保存后，Astro 端的 document slots 进程内缓存最长 5\n          分钟；新请求会在缓存过期后使用新策略。 需要立即生效时，请重启 Astro\n          web 进程。下方“清理文档槽缓存”只清理 WordPress transient，不会清理\n          Astro 进程内缓存。")}
        </p>
      </div>

      <div className="grid gap-5">
        <Card>
          <div className="mb-4 text-sm font-bold text-foreground">

            {t("Head 归属")}
          </div>
          <div className="mb-4 flex flex-wrap items-center gap-3 text-sm">
            <span className="text-muted-foreground">{t("默认优先级")}</span>
            {(["plugin", "astro"] as const).map((value) => (
              <label key={value} className="flex items-center gap-1.5">
                <input
                  type="radio"
                  checked={policy.head.default === value}
                  onChange={() => setHeadDefault(value)}
                />
                {value === "plugin" ? t("插件优先") : t("Astro 优先")}
              </label>
            ))}
          </div>
          <div className="grid gap-2">
            {HEAD_KEYS.map(({ key, label }) => (
              <div
                key={key}
                className="flex flex-wrap items-center justify-between gap-2 border-t border-border/60 py-2 text-sm"
              >
                <code className="text-xs text-muted-foreground">{label}</code>
                <select
                  className="h-8 rounded-lg border border-border bg-card px-2 text-xs"
                  value={policy.head.overrides[key] ?? ""}
                  onChange={(event) =>
                    setHeadOverride(key, event.target.value as "" | HeadOwner)
                  }
                >
                  <option value="">{t("跟随默认")}</option>
                  <option value="plugin">{t("插件")}</option>
                  <option value="astro">Astro</option>
                </select>
              </div>
            ))}
          </div>
          <div className="mt-4 border-t border-border/60 pt-4 text-sm">
            <div className="mb-1 font-semibold text-foreground">{t("反馈仓库")}</div>
            <TextInput
              placeholder="https://github.com/org/repo"
              value={policy.repoUrl}
              onChange={(event) =>
                setPolicy((prev) =>
                  prev ? { ...prev, repoUrl: event.target.value } : prev,
                )
              }
            />
            <div className="mt-1 text-xs text-muted-foreground">

              {t("配置后，unsupported filter 会显示 GitHub issue 报告按钮。")}
            </div>
          </div>
        </Card>

        <Card>
          <div className="mb-3 flex items-center justify-between">
            <div>
              <div className="text-sm font-bold text-foreground">
                Content filters
              </div>
              <div className="mt-0.5 text-xs text-muted-foreground">

                {t("未知 filter 默认 document-level / unsupported；正文始终走\n                GraphQL blocks。")}
              </div>
            </div>
            <div className="text-xs text-muted-foreground">
              {data.contentFilters.length}  {t("个 callback")}
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-border text-muted-foreground">
                  <th className="py-2 pr-3">callback</th>
                  <th className="py-2 pr-3">{t("来源")}</th>
                  <th className="py-2 pr-3">{t("优先级")}</th>
                  <th className="py-2 pr-3">{t("分类")}</th>
                  <th className="py-2 pr-3">{t("状态")}</th>
                  <th className="py-2">{t("反馈")}</th>
                </tr>
              </thead>
              <tbody>
                {data.contentFilters.map((item) => {
                  const current =
                    policy.contentFilters.documentLevel[item.id]?.status ??
                    item.status;
                  const links = issueLinks(data, {
                    ...item,
                    status: current,
                  });
                  const options =
                    item.classification === "document_level"
                      ? DOCUMENT_STATUS
                      : (["supported", "ignored"] as ContentFilterStatus[]);
                  return (
                    <tr
                      key={item.id}
                      className="border-b border-border/50 align-top"
                    >
                      <td className="py-2 pr-3 font-mono text-[11px] text-foreground">
                        {item.id}
                      </td>
                      <td className="py-2 pr-3 text-muted-foreground">
                        {sourceLabel(item)}
                      </td>
                      <td className="py-2 pr-3 text-muted-foreground">
                        {item.priority}
                      </td>
                      <td className="py-2 pr-3 text-muted-foreground">
                        {item.classification}
                      </td>
                      <td className="py-2 pr-3">
                        <select
                          className="h-8 rounded-lg border border-border bg-card px-2 text-[11px]"
                          value={current}
                          onChange={(event) =>
                            setFilterStatus(
                              item,
                              event.target.value as ContentFilterStatus,
                            )
                          }
                          disabled={item.classification !== "document_level"}
                        >
                          {options.map((status) => (
                            <option key={status} value={status}>
                              {status}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="py-2">
                        {links ? (
                          <div className="flex gap-2">
                            {links.newIssue && (
                              <a
                                className="text-primary hover:underline"
                                href={links.newIssue}
                                target="_blank"
                                rel="noreferrer"
                              >

                                {t("报告")}
                              </a>
                            )}
                            {links.existing && (
                              <a
                                className="text-primary hover:underline"
                                href={links.existing}
                                target="_blank"
                                rel="noreferrer"
                              >

                                {t("跟踪 issue")}
                              </a>
                            )}
                            <a
                              className="text-muted-foreground hover:underline"
                              href={links.search}
                              target="_blank"
                              rel="noreferrer"
                            >

                              {t("搜索")}
                            </a>
                          </div>
                        ) : (
                          <span className="text-muted-foreground">

                            {t("未配置仓库")}
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>

        <Card>
          <div className="mb-3 flex items-center justify-between gap-3">
            <div>
              <div className="text-sm font-bold text-foreground">

                {t("Argon 旧点赞迁移")}
              </div>
              <div className="mt-0.5 text-xs text-muted-foreground">

                {t("把旧评论/说说的 upvotes 迁移为带权重的 legacy 反应记录；幂等，不修改原始 meta。")}
              </div>
            </div>
            <Button
              variant={reactionPreview?.applied ? "secondary" : "default"}
              onClick={migrateReactions}
              disabled={reactionBusy}
            >
              {reactionBusy
                ? t("迁移中…")
                : reactionPreview?.applied
                  ? t("重新同步")
                  : t("迁移旧点赞")}
            </Button>
          </div>
          {reactionPreview ? (
            <div className="grid gap-2 text-xs text-muted-foreground">
              <div>

                {t("评论：")}{reactionPreview.comments.objects}  {t("个对象 ·")}{" "}
                {reactionPreview.comments.total_weight}  {t("个赞")}
              </div>
              <div>

                {t("说说：")}{reactionPreview.moments.objects}  {t("个对象 ·")}{" "}
                {reactionPreview.moments.total_weight}  {t("个赞")}
              </div>
              <div>

                {t("合计：")}{reactionPreview.total_weight}  {t("个旧赞 · 状态：")}
                {reactionPreview.applied ? t("已迁移") : t("未迁移")}
                {!reactionPreview.table_ready && t("（反应表尚未创建，请先执行 reactions 迁移）")}
              </div>
            </div>
          ) : (
            <div className="text-xs text-muted-foreground">{t("读取迁移预览中…")}</div>
          )}
        </Card>

        <Card>
          <div className="mb-3 text-sm font-bold text-foreground">{t("缓存")}</div>
          <div className="grid gap-2 text-xs text-muted-foreground">
            <div>
              cacheVersion: <code>{data.versions.cacheVersion}</code>
            </div>
            <div>
              policyVersion: <code>{data.versions.policyVersion}</code>
            </div>
            <div>
              WP: {data.versions.wp} · theme: {data.versions.theme.name}@
              {data.versions.theme.version} · plugins:{" "}
              {data.versions.plugins.length}
            </div>
          </div>
          <div className="mt-4 flex items-center gap-3">
            <label className="flex items-center gap-2 text-xs text-muted-foreground">
              TTL
              <TextInput
                type="number"
                min={60}
                max={3600}
                className="h-8 w-24"
                value={policy.cache.ttl}
                onChange={(event) =>
                  setPolicy((prev) =>
                    prev
                      ? {
                          ...prev,
                          cache: {
                            ...prev.cache,
                            ttl: Number(event.target.value) || 300,
                          },
                        }
                      : prev,
                  )
                }
              />

              {t("秒")}
            </label>
            <Button variant="secondary" onClick={purge} disabled={busy}>

              {t("清理文档槽缓存")}
            </Button>
          </div>
        </Card>
      </div>
    </div>
  );
}

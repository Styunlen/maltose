import * as React from "react";
import { Card, PageHeader } from "../components";
import { toast } from "../lib/toast";
import { tAdmin as t } from "../lib/i18n";
import { adminApi, type OrphanCommentItem } from "../lib/api";

export function OrphansPage() {
  const [items, setItems] = React.useState<OrphanCommentItem[] | null>(null);

  React.useEffect(() => {
    adminApi
      .orphanComments()
      .then(({ items: list }) => setItems(list))
      .catch((error) =>
        toast.error(error instanceof Error ? error.message : t("orphans.loadError")),
      );
  }, []);

  return (
    <>
      <PageHeader
        title={t("悬空评论")}
        description={t("带段落锚定（maltose_block_ref）的评论总览。若锚定段落被删除/重构，评论会显示「原段落已删除」；可在文章评论区用「重新绑定段落」把它挂到新段落。")}
      />
      <Card>
        {items === null && (
          <p className="text-sm text-muted-foreground">{t("加载中…")}</p>
        )}
        {items && items.length === 0 && (
          <p className="text-sm text-muted-foreground">

            {t("暂无带段落锚定的评论。")}
          </p>
        )}
        {items && items.length > 0 && (
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border text-left text-xs text-muted-foreground">
                <th className="py-2 pr-3 font-medium">{t("评论 ID")}</th>
                <th className="py-2 pr-3 font-medium">{t("作者")}</th>
                <th className="py-2 pr-3 font-medium">{t("锚定段落")}</th>
                <th className="py-2 pr-3 font-medium">{t("评论摘要")}</th>
                <th className="py-2 pr-3 font-medium">{t("时间")}</th>
                <th className="py-2 font-medium">{t("操作")}</th>
              </tr>
            </thead>
            <tbody>
              {items.map((item) => (
                <tr key={item.commentId} className="border-b border-border/50">
                  <td className="py-2 pr-3">{item.commentId}</td>
                  <td className="py-2 pr-3">
                    <div>{item.author}</div>
                    <div className="text-xs text-muted-foreground">
                      {item.authorEmail}
                    </div>
                  </td>
                  <td className="py-2 pr-3">
                    <code className="text-xs">{item.clientId}</code>
                    <div className="line-clamp-2 text-xs text-muted-foreground">
                      {item.snippet}
                    </div>
                  </td>
                  <td className="py-2 pr-3">
                    <div className="line-clamp-3 text-xs">
                      {item.content.replace(/<[^>]*>/g, "").slice(0, 80)}
                    </div>
                  </td>
                  <td className="py-2 pr-3 text-xs">{item.date}</td>
                  <td className="py-2">
                    {item.link && (
                      <a
                        href={item.link}
                        target="_blank"
                        rel="noreferrer"
                        className="text-xs font-semibold text-primary hover:underline"
                      >

                        {t("在文章内查看/重绑")}
                      </a>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
    </>
  );
}

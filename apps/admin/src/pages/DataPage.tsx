import * as React from "react";
import { Button, Card, PageHeader } from "../components";
import { toast } from "../lib/toast";
import {
  adminApi,
  type DataItem,
  type ExportBundle,
  type MigrationStatus,
  type OtpUser,
} from "../lib/api";
import { tAdmin as t, type AdminTranslationKey } from "../lib/i18n";

function downloadJson(bundle: ExportBundle) {
  const blob = new Blob([JSON.stringify(bundle.payload, null, 2)], {
    type: "application/json",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = bundle.filename;
  a.click();
  URL.revokeObjectURL(url);
}

const CLEANUP_LABEL: Record<string, AdminTranslationKey> = {
  clean: "data.cleanup.clean",
  ask: "data.cleanup.ask",
  keep: "data.cleanup.keep",
};

function summarizeReport(report: unknown): string {
  const r = report as {
    ok?: Record<string, number>;
    skipped?: Record<string, string>;
  };
  const ok = Object.entries(r.ok ?? {});
  const skipped = Object.entries(r.skipped ?? {});
  const parts: string[] = [];
  if (ok.length > 0) {
    parts.push(
      t("data.report.success", { items: ok.map(([key, count]) => `${key} (${count})`).join(", ") }),
    );
  }
  if (skipped.length > 0) {
    parts.push(
      t("data.report.skipped", { items: skipped.map(([key, reason]) => `${key} (${reason})`).join(", ") }),
    );
  }
  return parts.join("; ") || t("data.report.noChange");
}

export function DataPage() {
  const [items, setItems] = React.useState<DataItem[] | null>(null);
  const [otpUsers, setOtpUsers] = React.useState<OtpUser[]>([]);
  const [migrations, setMigrations] = React.useState<MigrationStatus | null>(
    null,
  );
  const [migrationBusy, setMigrationBusy] = React.useState(false);
  const [selected, setSelected] = React.useState<Set<string>>(new Set());
  const [busy, setBusy] = React.useState(false);
  const [report, setReport] = React.useState<string | null>(null);
  const fileRef = React.useRef<HTMLInputElement>(null);
  const [importMode, setImportMode] = React.useState<"restore" | "migrate">(
    "restore",
  );

  const load = React.useCallback(() => {
    adminApi
      .dataOverview()
      .then(({ items: rows, otpUsers: users }) => {
        setItems(rows);
        setOtpUsers(users);
        // Default: nothing selected (explicit user choice for export/cleanup).
        setSelected(new Set());
      })
      .catch((error) =>
        toast.error(
          error instanceof Error ? error.message : t("data.preview.error"),
        ),
      );
  }, []);

  const loadMigrations = React.useCallback(() => {
    adminApi
      .migrationsStatus()
      .then(setMigrations)
      .catch((error) =>
        toast.error(
          error instanceof Error ? error.message : t("data.migrations.error"),
        ),
      );
  }, []);

  React.useEffect(() => {
    load();
    loadMigrations();
  }, [load, loadMigrations]);

  const toggleItem = (key: string, checked: boolean) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (checked) next.add(key);
      else next.delete(key);
      return next;
    });
  };

  const allSelected =
    !!items && items.length > 0 && selected.size === items.length;

  const chosen = (items ?? []).filter((item) => selected.has(item.key));
  const chosenExportable = chosen.filter((item) => item.exportable);
  const chosenCleanable = chosen.filter((item) => item.cleanup !== "keep");
  const chosenCleanTotal = chosenCleanable.reduce(
    (sum, item) => sum + item.count,
    0,
  );

  const exportSelected = async () => {
    if (chosenExportable.length === 0) {
      toast.error(t("data.export.none"));
      return;
    }
    setBusy(true);
    try {
      const bundle = await adminApi.dataExport(
        chosenExportable.map((item) => item.key),
      );
      downloadJson(bundle);
      toast.success(t("data.export.count", { count: chosenExportable.length }));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t("data.export.error"));
    } finally {
      setBusy(false);
    }
  };

  const importFile = async () => {
    const file = fileRef.current?.files?.[0];
    if (!file) {
      toast.error(t("data.selectJson"));
      return;
    }
    setBusy(true);
    try {
      const text = await file.text();
      const payload = JSON.parse(text);
      const { report: result } = await adminApi.dataImport(payload, importMode);
      setReport(summarizeReport(result));
      toast.success(t("data.import.done"));
      load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t("data.import.error"));
    } finally {
      setBusy(false);
    }
  };

  const runMigration = async (key: string, label: string) => {
    if (
      !window.confirm(
        t("data.migration.confirm", { label, key }),
      )
    ) {
      return;
    }
    setMigrationBusy(true);
    try {
      const result = await adminApi.migrationsRun(key);
      toast.success(
        result.already
          ? t("data.migration.applied", { key })
          : t("data.migration.done", { key }),
      );
      loadMigrations();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t("data.migration.error"));
    } finally {
      setMigrationBusy(false);
    }
  };

  const cleanup = async () => {
    if (chosenCleanable.length === 0) {
      toast.error(t("data.cleanup.none"));
      return;
    }
    const names = chosenCleanable.map((item) => item.label).join("、");
    if (
      !window.confirm(
        t("data.cleanup.confirm", { classes: chosenCleanable.length, count: chosenCleanTotal, names }),
      )
    )
      return;
    setBusy(true);
    try {
      const { deleted } = await adminApi.dataCleanup(
        chosenCleanable.map((item) => item.key),
      );
      const count = Object.values(deleted).reduce(
        (sum, value) => sum + Number(value),
        0,
      );
      toast.success(t("data.cleanup.count", { count }));
      load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t("data.cleanup.error"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <PageHeader
        title={t("数据管理")}
        description={t("导入主题数据；勾选条目后可导出或清理。评论数据永不自动删除。")}
      />

      <Card className="mb-4">
        <div className="mb-1 text-sm font-semibold">{t("导入")}</div>
        <p className="mb-3 text-xs text-muted-foreground">

          {t("导入此前导出的 JSON 文件（schema 2 起包含评论锚定等条目的完整标识）。")}
        </p>
        <div className="flex flex-wrap items-end gap-2">
          <label className="flex flex-col gap-1 text-xs text-muted-foreground">

            {t("导入文件")}
            <input type="file" accept="application/json" ref={fileRef} />
          </label>
          <label className="flex flex-col gap-1 text-xs text-muted-foreground">

            {t("导入方式")}
            <select
              value={importMode}
              onChange={(e) =>
                setImportMode(e.target.value as "restore" | "migrate")
              }
            >
              <option value="restore">{t("恢复（覆盖同 key 数据）")}</option>
              <option value="migrate">{t("迁移（跨站迁移到本机）")}</option>
            </select>
          </label>
          <Button variant="secondary" onClick={importFile} disabled={busy}>

            {t("导入")}
          </Button>
        </div>
        {report && (
          <p className="mt-3 break-all text-xs text-muted-foreground">

            {t("导入结果：")}{report}
          </p>
        )}
      </Card>

      <Card>
        <div className="mb-1 flex items-center justify-between">
          <div className="text-sm font-semibold">{t("主题数据")}</div>
          <div className="flex items-center gap-2 text-xs">
            <button
              type="button"
              className="cursor-pointer font-semibold text-primary hover:underline"
              onClick={() =>
                setSelected(
                  allSelected
                    ? new Set()
                    : new Set((items ?? []).map((item) => item.key)),
                )
              }
            >
              {allSelected ? t("取消全选") : t("全选")}
            </button>
            <span className="text-muted-foreground">

              {t("已选")} {selected.size}/{items?.length ?? 0}  {t("项")}
            </span>
          </div>
        </div>
        <p className="mb-3 text-xs text-muted-foreground">

          {t("同一张表同时用于导出与清理：导出只包含可导出条目，清理只处理可清理条目。")}
        </p>

        {items === null && (
          <p className="text-sm text-muted-foreground">{t("加载中…")}</p>
        )}
        {items && (
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border text-left text-xs text-muted-foreground">
                <th className="w-8 py-2 pr-3 font-medium">{t("选择")}</th>
                <th className="py-2 pr-3 font-medium">{t("数据")}</th>
                <th className="py-2 pr-3 font-medium">{t("类型")}</th>
                <th className="py-2 pr-3 font-medium">{t("导出")}</th>
                <th className="py-2 pr-3 font-medium">{t("清理")}</th>
                <th className="py-2 font-medium">{t("当前数量")}</th>
              </tr>
            </thead>
            <tbody>
              {items.map((item) => (
                <tr key={item.key} className="border-b border-border/50">
                  <td className="py-2 pr-3">
                    <input
                      type="checkbox"
                      checked={selected.has(item.key)}
                      onChange={(e) => toggleItem(item.key, e.target.checked)}
                      aria-label={t("data.selectedItem", { label: item.label })}
                    />
                  </td>
                  <td className="py-2 pr-3">
                    <div>{item.label}</div>
                    <div className="text-xs text-muted-foreground">
                      {item.key}
                    </div>
                  </td>
                  <td className="py-2 pr-3 text-xs text-muted-foreground">
                    {item.medium}
                  </td>
                  <td className="py-2 pr-3 text-xs">
                    {item.exportable ? t("可导出") : "—"}
                  </td>
                  <td className="py-2 pr-3 text-xs">
                    {CLEANUP_LABEL[item.cleanup]
                      ? t(CLEANUP_LABEL[item.cleanup])
                      : item.cleanup}
                  </td>
                  <td className="py-2">{item.count}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}

        <div className="mt-4 flex flex-wrap items-center gap-3">
          <Button
            onClick={exportSelected}
            disabled={busy || chosenExportable.length === 0}
          >

            {t("导出所选（")}{chosenExportable.length}）
          </Button>
          <Button
            variant="danger"
            onClick={cleanup}
            disabled={busy || chosenCleanable.length === 0}
          >

            {t("清理所选（")}{chosenCleanable.length}  {t("类 /")} {chosenCleanTotal}  {t("条）")}
          </Button>
        </div>
      </Card>

      <Card className="mt-4">
        <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
          <div className="text-sm font-semibold">{t("迁移与版本")}</div>
          <span className="text-xs text-muted-foreground">

            {t("schema 版本：")}{migrations?.schemaVersion ?? "—"}
          </span>
        </div>
        <p className="mb-3 text-xs text-muted-foreground">

          {t("后端一次性变更统一登记在迁移注册表；执行幂等，已应用项不会重复运行。")}
        </p>
        {migrations === null ? (
          <p className="text-sm text-muted-foreground">{t("加载中…")}</p>
        ) : migrations.items.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t("无登记的迁移。")}</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border text-left text-xs text-muted-foreground">
                  <th className="py-2 pr-3 font-medium">{t("迁移")}</th>
                  <th className="py-2 pr-3 font-medium">{t("版本")}</th>
                  <th className="py-2 pr-3 font-medium">{t("状态")}</th>
                  <th className="py-2 pr-3 font-medium">{t("最近执行")}</th>
                  <th className="py-2 pr-3 font-medium">{t("结果")}</th>
                  <th className="py-2 font-medium">{t("操作")}</th>
                </tr>
              </thead>
              <tbody>
                {migrations.items.map((migration) => (
                  <tr
                    key={migration.key}
                    className="border-b border-border/50 align-top"
                  >
                    <td className="py-2 pr-3">
                      <div className="font-semibold">{migration.label}</div>
                      <code className="text-xs text-muted-foreground">
                        {migration.key}
                      </code>
                      <p className="mt-1 text-xs text-muted-foreground">
                        {migration.description}
                      </p>
                    </td>
                    <td className="py-2 pr-3">{migration.version}</td>
                    <td className="py-2 pr-3">
                      {migration.applied ? t("已应用") : t("未应用")}
                    </td>
                    <td className="py-2 pr-3 text-xs text-muted-foreground">
                      {migration.appliedAt ?? "—"}
                    </td>
                    <td className="max-w-xs break-all py-2 pr-3 text-xs text-muted-foreground">
                      {migration.applied
                        ? migration.result == null
                          ? "—"
                          : JSON.stringify(migration.result)
                        : "—"}
                    </td>
                    <td className="py-2">
                      {migration.applied ? (
                        <Button variant="secondary" disabled>

                          {t("已应用")}
                        </Button>
                      ) : (
                        <Button
                          variant="secondary"
                          disabled={migrationBusy}
                          onClick={() =>
                            runMigration(migration.key, migration.label)
                          }
                        >

                          {t("执行")}
                        </Button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {otpUsers.length > 0 && (
        <Card className="mt-4">
          <div className="mb-2 text-sm font-semibold">

            {t("OTP 自动创建账号（")}{otpUsers.length}）
          </div>
          <p className="mb-2 text-xs text-muted-foreground">

            {t("通过无密码 OTP\n            登录创建，密码为机器生成。清理数据不会删除这些账号，请到 WP\n            用户页自行处理。")}
          </p>
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border text-left text-xs text-muted-foreground">
                <th className="py-2 pr-3 font-medium">ID</th>
                <th className="py-2 pr-3 font-medium">{t("用户名")}</th>
                <th className="py-2 pr-3 font-medium">{t("邮箱")}</th>
                <th className="py-2 font-medium">{t("创建时间")}</th>
              </tr>
            </thead>
            <tbody>
              {otpUsers.map((user) => (
                <tr key={user.id} className="border-b border-border/50">
                  <td className="py-2 pr-3">{user.id}</td>
                  <td className="py-2 pr-3">{user.login}</td>
                  <td className="py-2 pr-3">{user.email}</td>
                  <td className="py-2">{user.created.slice(0, 10)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
    </>
  );
}

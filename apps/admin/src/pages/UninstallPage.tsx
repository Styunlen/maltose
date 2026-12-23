import * as React from "react";
import { Button, Card, PageHeader } from "../components";
import { toast } from "../lib/toast";
import {
  adminApi,
  type DataItem,
  type ExportBundle,
  type OtpUser,
} from "../lib/api";
import { tAdmin as t, type AdminTranslationKey } from "../lib/i18n";

const MODES = [
  {
    value: "export_clean",
    label: "uninstall.mode.exportClean",
    description: "uninstall.mode.exportCleanHelp",
  },
  {
    value: "export_keep",
    label: "uninstall.mode.exportKeep",
    description: "uninstall.mode.exportKeepHelp",
  },
  {
    value: "clean",
    label: "uninstall.mode.clean",
    description: "uninstall.mode.cleanHelp",
  },
  {
    value: "keep",
    label: "uninstall.mode.keep",
    description: "uninstall.mode.keepHelp",
  },
] as const;

type UninstallMode = (typeof MODES)[number]["value"];

const CLEANUP_LABEL: Record<string, AdminTranslationKey> = {
  clean: "data.cleanup.clean",
  ask: "data.cleanup.ask",
  keep: "data.cleanup.keep",
};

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

export function UninstallPage() {
  const [items, setItems] = React.useState<DataItem[] | null>(null);
  const [otpUsers, setOtpUsers] = React.useState<OtpUser[]>([]);
  const [selected, setSelected] = React.useState<Set<string>>(new Set());
  const [mode, setMode] = React.useState<UninstallMode>("export_clean");
  const [busy, setBusy] = React.useState(false);
  const [result, setResult] = React.useState<string | null>(null);

  React.useEffect(() => {
    adminApi
      .uninstallOverview()
      .then(({ items: rows, otpUsers: users }) => {
        setItems(rows);
        setOtpUsers(users);
        // Default: everything selected (the wizard's original "process all" intent).
        setSelected(new Set(rows.map((item) => item.key)));
      })
      .catch((error) =>
        toast.error(error instanceof Error ? error.message : t("uninstall.previewError")),
      );
  }, []);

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

  const run = async () => {
    if (chosen.length === 0) {
      toast.error(t("uninstall.noSelection"));
      return;
    }
    const chosenMode = MODES.find((m) => m.value === mode);
    const scopeText =
      mode === "export_clean" || mode === "clean"
        ? t("uninstall.scopeCleanup", { classes: chosenCleanable.length, count: chosenCleanTotal })
        : t("uninstall.scopeExport", { classes: chosenExportable.length });
    if (
      !window.confirm(
        t("uninstall.confirm", { mode: chosenMode ? t(chosenMode.label) : "", count: chosen.length, scope: scopeText, warning:
          mode === "clean" || mode === "export_clean"
            ? t("uninstall.irreversible")
            : "." }),
      )
    )
      return;
    setBusy(true);
    try {
      const response = await adminApi.runUninstall(
        mode,
        chosen.map((item) => item.key),
      );
      if (response.export) downloadJson(response.export);
      const count = Object.values(response.deleted).reduce(
        (sum, value) => sum + Number(value),
        0,
      );
      setResult(
        t("uninstall.result", { mode: chosenMode ? t(chosenMode.label) : "", count, backup: response.export ? t("uninstall.backupDownloaded") : "" }),
      );
      toast.success(t("common.done"));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t("uninstall.processError"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <PageHeader
        title={t("卸载向导")}
        description={t("删除主题前处理 Maltose 写入的数据。评论数据永不自动删除——它们是访客资产。")}
      />

      <Card className="mb-4">
        <div className="mb-1 flex items-center justify-between">
          <div className="text-sm font-semibold">{t("处理范围")}</div>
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

          {t("勾选本次要处理的数据条目；导出只包含可导出条目，清理只处理可清理条目。")}
        </p>

        {items === null && (
          <p className="text-sm text-muted-foreground">{t("加载中…")}</p>
        )}
        {items && items.length === 0 && (
          <p className="text-sm text-muted-foreground">{t("无残留数据。")}</p>
        )}
        {items && items.length > 0 && (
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
                      aria-label={t("uninstall.select", { label: item.label })}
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
                      {CLEANUP_LABEL[item.cleanup] ? t(CLEANUP_LABEL[item.cleanup]) : item.cleanup}
                  </td>
                  <td className="py-2">{item.count}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {otpUsers.length > 0 && (
          <p className="mt-3 text-xs text-muted-foreground">

            {t("另有 OTP 自动创建账号")} {otpUsers.length}  {t("个（")}
            {otpUsers
              .slice(0, 3)
              .map((u) => u.login)
              .join("、")}
            {otpUsers.length > 3 ? "…" : ""}{t("）：清理数据不会删除这些账号，请到\n            WP 用户页自行处理。")}
          </p>
        )}
      </Card>

      <Card>
        <div className="mb-3 text-sm font-semibold">{t("处理方式")}</div>
        <div className="flex flex-col gap-2">
          {MODES.map((item) => (
            <label
              key={item.value}
              className="flex cursor-pointer items-start gap-2 text-sm"
            >
              <input
                type="radio"
                name="uninstall-mode"
                value={item.value}
                checked={mode === item.value}
                onChange={() => setMode(item.value)}
                className="mt-0.5"
              />
              <span>
                  <span className="font-semibold">{t(item.label)}</span>
                  <span className="ml-2 text-xs text-muted-foreground">
                  {t(item.description)}
                </span>
              </span>
            </label>
          ))}
        </div>
        <p className="mt-3 text-xs text-muted-foreground">

          {t("已选")} {chosen.length}  {t("项：其中可导出")} {chosenExportable.length}{" "}

          {t("类、可清理")} {chosenCleanable.length}  {t("类（")}{chosenCleanTotal}  {t("条记录）。")}
        </p>
        <div className="mt-3">
          <Button
            variant="danger"
            onClick={run}
            disabled={busy || chosen.length === 0}
          >
            {busy ? t("处理中…") : t("执行卸载处理")}
          </Button>
        </div>
        {result && (
          <p className="mt-3 text-sm text-muted-foreground">{result}</p>
        )}
      </Card>
    </>
  );
}

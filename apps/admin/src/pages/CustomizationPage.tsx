import * as React from "react";
import { ExternalLink } from "lucide-react";
import { Button, Card, Field, PageHeader, TextInput } from "../components";
import { adminApi, type CustomizationSettings } from "../lib/api";
import { toast } from "../lib/toast";
import { tAdmin as t } from "../lib/i18n";

const CUSTOMIZE_FALLBACK =
  "/wp-admin/customize.php?autofocus[section]=maltose_left_sidebar";

export function CustomizationPage() {
  const [form, setForm] = React.useState<CustomizationSettings | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [saving, setSaving] = React.useState(false);

  React.useEffect(() => {
    let disposed = false;
    adminApi
      .getCustomization()
      .then((value) => {
        if (!disposed) setForm(value);
      })
      .catch((err) => {
        if (!disposed) {
          const message = err instanceof Error ? err.message : t("compatibility.loadError");
          setError(message);
          toast.error(message);
        }
      });
    return () => {
      disposed = true;
    };
  }, []);

  const patch = React.useCallback(
    (next: Partial<CustomizationSettings>) =>
      setForm((prev) => (prev ? { ...prev, ...next } : prev)),
    [],
  );

  const save = async () => {
    if (!form) return;
    setSaving(true);
    try {
      const next = await adminApi.saveCustomization({
        head_html: form.head_html,
        footer_copyright: form.footer_copyright,
        footer_start_year: form.footer_start_year,
        footer_html: form.footer_html,
      });
      setForm(next);
      toast.success(t("customization.saved"));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t("compatibility.saveError"));
    } finally {
      setSaving(false);
    }
  };

  if (!form) {
    return (
      <>
        <PageHeader
          title={t("外观自定义")}
          description={t("页首 Head 代码、页脚版权与自定义 HTML、左侧栏模块")}
        />
        <Card>
          <p className="text-sm text-muted-foreground">
            {error || t("加载中…")}
          </p>
        </Card>
      </>
    );
  }

  const customizeUrl =
    form.customize_url ||
    `${window.location.origin}${CUSTOMIZE_FALLBACK}`;

  return (
    <>
      <PageHeader
        title={t("外观自定义")}
        description={t("页首 Head 代码、页脚版权与自定义 HTML、左侧栏模块")}
        actions={
          <Button onClick={() => void save()} disabled={saving}>
            {saving ? t("保存中…") : t("保存")}
          </Button>
        }
      />

      <Card className="mb-4">
        <div className="mb-1">
          <div className="text-sm font-semibold">{t("页首 Head 自定义代码")}</div>
          <div className="mt-0.5 text-xs text-muted-foreground">

            {t("原样注入到所有页面")} <code>&lt;/head&gt;</code>  {t("之前，适合添加第三方脚本、样式表、meta 验证标签等依赖；桌面端与移动端使用同一份代码。")}
          </div>
        </div>
        <Field
          label={t("Head 代码（HTML）")}
          description={t("例如：<script src=&quot;https://example.com/lib.js&quot;></script>、<link rel=&quot;stylesheet&quot; href=&quot;...&quot;>。请只使用可信代码。")}
        >
          <textarea
            className="min-h-48 w-full font-mono text-xs"
            value={form.head_html}
            onChange={(e) => patch({ head_html: e.target.value })}
            spellCheck={false}
            placeholder={'<script src="https://example.com/lib.js"></script>'}
          />
        </Field>
        {!form.can_unfiltered_html && (
          <p className="text-xs text-amber-600 dark:text-amber-400">

            {t("当前账号没有")} <code>unfiltered_html</code>  {t("权限，保存时脚本/样式等标签会被过滤。")}
          </p>
        )}
      </Card>

      <Card className="mb-4">
        <div className="mb-1">
          <div className="text-sm font-semibold">{t("页脚")}</div>
          <div className="mt-0.5 text-xs text-muted-foreground">

            {t("页脚由「版权行」和「自定义 HTML 区块」组合而成，桌面端与移动端同步显示。")}
          </div>
        </div>
        <Field
          label={t("版权文案")}
          description={t("支持占位符：{year}（起始年–当前年，如 2016–2026）、{startYear}、{currentYear}、{siteName}。")}
        >
          <TextInput
            value={form.footer_copyright}
            onChange={(e) => patch({ footer_copyright: e.target.value })}
            placeholder={t("© {year} 九仞 版权所有")}
            maxLength={200}
          />
        </Field>
        <Field
          label={t("起始年份")}
          description={t("例如 2016；留空时 {year} 只显示当前年份。")}
        >
          <TextInput
            type="number"
            min={1970}
            max={2100}
            value={form.footer_start_year}
            onChange={(e) => patch({ footer_start_year: e.target.value })}
            placeholder="2016"
            className="w-40"
          />
        </Field>
        <Field
          label={t("页脚自定义 HTML")}
          description={t("支持原始 HTML（友链徽章、备案号、脚本等）；清空可隐藏默认徽章区块。默认保留现有友链徽章与 ICP 备案内容。")}
        >
          <textarea
            className="min-h-64 w-full font-mono text-xs"
            value={form.footer_html}
            onChange={(e) => patch({ footer_html: e.target.value })}
            spellCheck={false}
          />
        </Field>
      </Card>

      <Card>
        <div className="mb-1">
          <div className="text-sm font-semibold">{t("左侧栏模块")}</div>
          <div className="mt-0.5 text-xs text-muted-foreground">

            {t("左侧栏模块（作者卡 / 公告 / Tools / 版权 / 自定义 HTML 模块）的启用、排序与自定义在 WordPress 主题自定义中维护，并支持实时预览；移动端不显示左侧栏。")}
          </div>
        </div>
        <div className="mt-3">
          <a
            href={customizeUrl}
            target="_blank"
            rel="noreferrer"
            className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground transition-colors hover:opacity-85"
          >

            {t("打开 WordPress 主题自定义")}
            <ExternalLink className="size-3.5" />
          </a>
        </div>
      </Card>
    </>
  );
}

import {
  Button,
  Card,
  Field,
  PageHeader,
  Switch,
  TextInput,
} from "../components";
import { useSettingsForm } from "../lib/useSettingsForm";
import { useAdminI18n } from "../lib/i18n";

export function PreviewPage() {
  const { t } = useAdminI18n();
  const { form, saving, set, save } = useSettingsForm();

  if (!form) {
    return <PageHeader title={t("page.preview")} description={t("preview.loadingDescription")} />;
  }

  return (
    <>
      <PageHeader
        title={t("page.preview")}
        description={t("preview.description")}
        actions={
          <Button
            onClick={() =>
              save({
                preview_enabled: form.preview_enabled,
                preview_delay: Number(form.preview_delay),
                preview_excerpt_len: Number(form.preview_excerpt_len),
                preview_wpm: Number(form.preview_wpm),
                preview_cache_ttl: Number(form.preview_cache_ttl),
                preview_recent: Number(form.preview_recent),
              })
            }
            disabled={saving}
          >
            {saving ? t("common.saving") : t("common.save")}
          </Button>
        }
      />
      <Card>
        <Field
          label={t("preview.enabled")}
          description={t("preview.enabledHelp")}
        >
          <Switch
            checked={form.preview_enabled === 1}
            onChange={(v) => set("preview_enabled", v ? 1 : 0)}
            label={t("preview.enabled")}
          />
        </Field>
        <Field
          label={t("preview.delay")}
          description={t("preview.delayHelp")}
        >
          <TextInput
            type="number"
            min={0}
            value={String(form.preview_delay)}
            onChange={(e) => set("preview_delay", Number(e.target.value))}
          />
        </Field>
        <Field
          label={t("preview.excerpt")}
          description={t("preview.excerptHelp")}
        >
          <TextInput
            type="number"
            min={20}
            value={String(form.preview_excerpt_len)}
            onChange={(e) => set("preview_excerpt_len", Number(e.target.value))}
          />
        </Field>
        <Field label={t("preview.speed")} description={t("preview.speedHelp")}>
          <TextInput
            type="number"
            min={100}
            value={String(form.preview_wpm)}
            onChange={(e) => set("preview_wpm", Number(e.target.value))}
          />
        </Field>
        <Field label={t("preview.cache")} description={t("preview.cacheHelp")}>
          <TextInput
            type="number"
            min={0}
            value={String(form.preview_cache_ttl)}
            onChange={(e) => set("preview_cache_ttl", Number(e.target.value))}
          />
        </Field>
        <Field
          label={t("preview.recent")}
          description={t("preview.recentHelp")}
        >
          <TextInput
            type="number"
            min={1}
            value={String(form.preview_recent)}
            onChange={(e) => set("preview_recent", Number(e.target.value))}
          />
        </Field>
      </Card>
    </>
  );
}

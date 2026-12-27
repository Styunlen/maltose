import * as React from "react";
import {
  Button,
  Card,
  Field,
  PageHeader,
  Switch,
  TextInput,
} from "../components";
import { adminApi } from "../lib/api";
import { toast } from "../lib/toast";
import { useSettingsForm } from "../lib/useSettingsForm";
import { useAdminI18n } from "../lib/i18n";

export function GeneralPage() {
  const { t } = useAdminI18n();
  const { form, saving, set, save } = useSettingsForm();
  const [migrating, setMigrating] = React.useState(false);
  const [migrateResult, setMigrateResult] = React.useState<string | null>(null);

  const migrate = async () => {
    setMigrating(true);
    try {
      const result = await adminApi.dataMigrateClientIds();
      setMigrateResult(
        t("general.migrateResult", { total: result.total, updated: result.updated }) +
          (result.updated === 0 ? t("general.migrateNoop") : t("general.period")),
      );
      toast.success(t("general.migrateToast"));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t("general.migrateError"));
    } finally {
      setMigrating(false);
    }
  };

  if (!form)
    return <PageHeader title={t("page.general")} description={t("general.description")} />;

  return (
    <>
      <PageHeader
        title={t("page.general")}
        description={t("general.description")}
        actions={
          <Button
            onClick={() =>
              save({
                secret_key: form.secret_key,
                sign_expire: Number(form.sign_expire),
                debug_mode: form.debug_mode,
                site_birthday: form.site_birthday,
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
          label={t("general.signatureKey")}
          description={t("general.signatureHelp")}
        >
          <TextInput
            value={form.secret_key}
            onChange={(e) => set("secret_key", e.target.value)}
            spellCheck={false}
          />
        </Field>
        <Field
          label={t("general.expiry")}
          description={t("general.expiryHelp")}
        >
          <TextInput
            type="number"
            min={1}
            value={String(form.sign_expire)}
            onChange={(e) => set("sign_expire", Number(e.target.value))}
          />
        </Field>
        <Field label={t("general.debug")} description={t("general.debugHelp")}>
          <Switch
            checked={form.debug_mode === 1}
            onChange={(v) => set("debug_mode", v ? 1 : 0)}
            label={t("general.debug")}
          />
        </Field>
        <Field
          label={t("general.date")}
          description={t("general.dateHelp")}
        >
          <TextInput
            value={form.site_birthday}
            placeholder="2020-02-10"
            onChange={(e) => set("site_birthday", e.target.value)}
          />
        </Field>
      </Card>
      <Card className="mt-4">
        <div className="mb-3 text-sm font-semibold">{t("general.maintenance")}</div>
        <div className="flex flex-wrap items-center gap-3">
          <Button variant="secondary" onClick={migrate} disabled={migrating}>
            {migrating ? t("general.migrateBusy") : t("general.migrate")}
          </Button>
          <span className="text-xs text-muted-foreground">
            {t("general.migrateHelp")}
          </span>
        </div>
        {migrateResult && (
          <p className="mt-2 text-sm text-muted-foreground">{migrateResult}</p>
        )}
      </Card>
    </>
  );
}

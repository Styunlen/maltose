import * as React from "react";
import {
  Archive,
  ChartColumnBig,
  Database,
  FlaskConical,
  Languages,
  Megaphone,
  MonitorCog,
  MoonStar,
  Orbit,
  Palette,
  Settings,
  ShieldCheck,
  SmilePlus,
  Sparkles,
  Sun,
} from "lucide-react";
import { Toast } from "@animate-ui/react/primitives/base-ui/toast";
import { Toaster } from "./Toaster";
import { toast, toastManager } from "./lib/toast";
import { GeneralPage } from "./pages/GeneralPage";
import { PreviewPage } from "./pages/PreviewPage";
import { SiteConfigPage } from "./pages/SiteConfigPage";
import { CustomizationPage } from "./pages/CustomizationPage";
import { DecorationsPage } from "./pages/DecorationsPage";
import { AnnouncementsPage } from "./pages/AnnouncementsPage";
import { ReactionPacksPage } from "./pages/ReactionPacksPage";
import { DataPage } from "./pages/DataPage";
import { UninstallPage } from "./pages/UninstallPage";
import { OrphansPage } from "./pages/OrphansPage";
import { TestDataPage } from "./pages/TestDataPage";
import { CompatibilityPage } from "./pages/CompatibilityPage";
import VersionLogDialog from "./components/VersionLogDialog";
import { cn } from "@maltose/shared";
import { setAdminLanguage, useAdminI18n } from "./lib/i18n";

const NAV_GROUPS = [
  { id: "general", key: "nav.general", icon: Settings },
  { id: "preview", key: "nav.preview", icon: MonitorCog },
  { id: "site-config", key: "nav.siteConfig", icon: ChartColumnBig },
  { id: "customization", key: "nav.customization", icon: Palette },
  { id: "decorations", key: "nav.decorations", icon: Sparkles },
  { id: "announcements", key: "nav.announcements", icon: Megaphone },
  { id: "reaction-packs", key: "nav.reactions", icon: SmilePlus },
  { id: "data", key: "nav.data", icon: Database },
  { id: "test-data", key: "nav.testData", icon: FlaskConical },
  { id: "uninstall", key: "nav.uninstall", icon: Archive },
  { id: "orphans", key: "nav.orphans", icon: Orbit },
  { id: "compatibility", key: "nav.compatibility", icon: ShieldCheck },
] as const;

type NavId = (typeof NAV_GROUPS)[number]["id"];

function useAdminTheme() {
  const [dark, setDark] = React.useState<boolean>(() => {
    try {
      const stored = localStorage.getItem("maltose:admin-theme");
      if (stored === "dark") return true;
      if (stored === "light") return false;
    } catch {
      // ignore
    }
    return window.matchMedia("(prefers-color-scheme: dark)").matches;
  });

  React.useEffect(() => {
    // Toggle on the app root itself so the .dark token overrides apply to
    // the root background too (a child-scoped class left the root light).
    document
      .getElementById("maltose-admin-root")
      ?.classList.toggle("dark", dark);
    try {
      localStorage.setItem("maltose:admin-theme", dark ? "dark" : "light");
    } catch {
      // ignore
    }
  }, [dark]);

  return { dark, toggle: () => setDark((v) => !v) };
}

export function App() {
  const { dark, toggle } = useAdminTheme();
  const { lang, t } = useAdminI18n();
  const [active, setActive] = React.useState<NavId>("general");

  // Session-expiry / fetch errors from the api layer surface here.
  React.useEffect(() => {
    const onApiError = (event: Event) => {
      const detail = (event as CustomEvent<{ message: string }>).detail;
      toast.error(detail?.message || t("error.requestFailed"));
    };
    window.addEventListener("maltose:admin-api-error", onApiError);
    return () =>
      window.removeEventListener("maltose:admin-api-error", onApiError);
  }, [t]);

  return (
    <Toast.Provider toastManager={toastManager} limit={3} timeout={4000}>
      <div className="maltose-admin flex min-h-full">
        <aside className="w-52 shrink-0">
          <div className="sticky top-6">
            <div className="mb-4 flex items-center gap-2 px-2">
              <span className="flex size-8 items-center justify-center rounded-lg bg-gradient-to-br from-primary to-mint-600 text-sm font-bold text-primary-foreground shadow-[0_0_10px] shadow-primary/30">
                M
              </span>
              <div>
                <div className="text-sm font-bold text-foreground">Maltose</div>
                <div className="text-[11px] text-muted-foreground">
                  {t("brand.admin")}
                </div>
              </div>
            </div>
            <nav className="flex flex-col gap-0.5">
              {NAV_GROUPS.map((group) => {
                const Icon = group.icon;
                const isActive = active === group.id;
                return (
                  <button
                    key={group.id}
                    type="button"
                    onClick={() => setActive(group.id)}
                    className={cn(
                      "flex cursor-pointer items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm font-medium transition-colors",
                      isActive
                        ? "bg-primary/15 text-primary"
                        : "text-muted-foreground hover:bg-muted hover:text-foreground",
                    )}
                  >
                    <Icon className="size-4" />
                    {t(group.key)}
                  </button>
                );
              })}
            </nav>
            <button
              type="button"
              onClick={toggle}
              className="mt-4 flex w-full cursor-pointer items-center gap-2 rounded-lg px-3 py-2 text-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            >
              {dark ? (
                <Sun className="size-4" />
              ) : (
                <MoonStar className="size-4" />
              )}
              {dark ? t("theme.light") : t("theme.dark")}
            </button>
            <button
              type="button"
              onClick={() => setAdminLanguage(lang === "zh" ? "en" : "zh")}
              aria-label={t(lang === "zh" ? "language.switchToEnglish" : "language.switchToChinese")}
              className="mt-1 flex w-full cursor-pointer items-center gap-2 rounded-lg px-3 py-2 text-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            >
              <Languages aria-hidden="true" className="size-4" />
              {lang === "zh" ? t("language.english") : t("language.chinese")}
            </button>
            <VersionLogDialog />
          </div>
        </aside>
        <main className="min-w-0 flex-1 pl-8">
          {active === "general" && <GeneralPage />}
          {active === "preview" && <PreviewPage />}
          {active === "site-config" && <SiteConfigPage />}
          {active === "customization" && <CustomizationPage />}
          {active === "decorations" && <DecorationsPage />}
          {active === "announcements" && <AnnouncementsPage />}
          {active === "reaction-packs" && <ReactionPacksPage />}
          {active === "data" && <DataPage />}
          {active === "test-data" && <TestDataPage />}
          {active === "uninstall" && <UninstallPage />}
          {active === "orphans" && <OrphansPage />}
          {active === "compatibility" && <CompatibilityPage />}
        </main>
      </div>
      <Toaster />
    </Toast.Provider>
  );
}

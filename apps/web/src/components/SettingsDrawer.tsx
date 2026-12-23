"use client";

import * as React from "react";
import { ChevronRight, Settings2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Drawer,
  DrawerBody,
  DrawerCloseButton,
  DrawerContent,
  DrawerDescription,
  DrawerHeader,
  DrawerTitle,
  DrawerTrigger,
} from "@/components/ui/drawer";
import { useMcAvatarVisibility } from "@/hooks/useMcAvatarVisibility";
import { useHomeEffects } from "@/hooks/useHomeEffects";
import ReadingSettingsPanel from "@/components/ReadingSettingsPanel";
import ChangelogDialog from "@/components/ChangelogDialog";
import { t } from "@/lib/i18n";
import type { ChangelogVersion } from "@/lib/changelog";
import { cn } from "@/lib/utils";
import { t as c } from "@/lib/i18n/chrome";

function SettingsSection({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children: React.ReactNode;
}) {
  return (
    <section className="rounded-2xl border border-border bg-card p-4 shadow-sm">
      <div className="flex flex-col gap-1">
        <h3 className="text-sm font-extrabold tracking-tight text-foreground">
          {title}
        </h3>
        <p className="text-xs leading-relaxed text-muted-foreground">
          {description}
        </p>
      </div>
      <div className="mt-4 flex flex-col gap-3">{children}</div>
    </section>
  );
}

function SettingsRow({
  label,
  description,
  children,
}: {
  label: string;
  description: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex items-center justify-between gap-4 rounded-xl bg-muted/60 p-3">
      <div className="min-w-0 flex-1">
        <p className="text-sm font-bold text-foreground">{label}</p>
        <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
          {description}
        </p>
      </div>
      {children}
    </div>
  );
}

function McAvatarVisibilitySwitch() {
  const [visible, setVisible] = useMcAvatarVisibility();

  return (
    <button
      type="button"
      role="switch"
      aria-checked={visible}
      aria-label={c("chrome.showMcViewer")}
      className={cn(
        "group inline-flex h-7 w-12 shrink-0 items-center rounded-full border border-border p-1 shadow-xs outline-none transition-[background-color,border-color,box-shadow] duration-200 focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 active:scale-95",
        visible ? "bg-primary" : "bg-secondary",
      )}
      onClick={() => setVisible(!visible)}
    >
      <span
        className={cn(
          "size-5 rounded-full bg-background shadow-sm transition-transform duration-200 group-aria-checked:translate-x-5",
          visible
            ? "border border-primary-foreground/20"
            : "border border-border",
        )}
      />
    </button>
  );
}

function HomeEffectsSwitch() {
  const [enabled, setEnabled] = useHomeEffects();

  return (
    <button
      type="button"
      role="switch"
      aria-checked={enabled}
      aria-label={c("chrome.enableEffects")}
      className={cn(
        "group inline-flex h-7 w-12 shrink-0 items-center rounded-full border border-border p-1 shadow-xs outline-none transition-[background-color,border-color,box-shadow] duration-200 focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 active:scale-95",
        enabled ? "bg-primary" : "bg-secondary",
      )}
      onClick={() => setEnabled(!enabled)}
    >
      <span
        className={cn(
          "size-5 rounded-full bg-background shadow-sm transition-transform duration-200 group-aria-checked:translate-x-5",
          enabled
            ? "border border-primary-foreground/20"
            : "border border-border",
        )}
      />
    </button>
  );
}

export default function SettingsDrawer({
  latestChangelog = null,
  showVersionLog = false,
}: {
  latestChangelog?: ChangelogVersion | null;
  showVersionLog?: boolean;
}) {
  const [open, setOpen] = React.useState(false);
  const [changelogOpen, setChangelogOpen] = React.useState(false);

  // The left-rail "设置" entry opens this drawer via a window event
  // (the drawer lives in SiteHeader, the trigger lives in SidebarLeft).
  React.useEffect(() => {
    const onOpen = () => setOpen(true);
    window.addEventListener("maltose:open-settings", onOpen);
    return () => window.removeEventListener("maltose:open-settings", onOpen);
  }, []);

  return (
    <>
    <Drawer open={open} onOpenChange={setOpen} swipeDirection="right">
      <DrawerTrigger
        render={
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="size-8 rounded-xl hover:bg-primary/20 hover:text-primary transition-all duration-200"
          />
        }
        aria-label={c("chrome.settingsOpen")}
        title={c("chrome.settings")}
      >
        <Settings2 data-icon="inline-start" />
      </DrawerTrigger>
      <DrawerContent>
        <DrawerHeader>
          <DrawerTitle>{c("chrome.settings")}</DrawerTitle>
          <DrawerDescription>
            {c("chrome.settingsDescription")}
          </DrawerDescription>
        </DrawerHeader>
        <DrawerCloseButton />
        <DrawerBody>
          <SettingsSection
            title={c("chrome.reading")}
            description={c("chrome.readingDescription")}
          >
            <ReadingSettingsPanel />
          </SettingsSection>
          <SettingsSection
            title={c("chrome.display")}
            description={c("chrome.displayDescription")}
          >
            <SettingsRow
              label={c("chrome.homeEffects")}
              description={c("chrome.homeEffectsDescription")}
            >
              <HomeEffectsSwitch />
            </SettingsRow>
            <SettingsRow
              label={c("chrome.mcViewer")}
              description={c("chrome.mcViewerDescription")}
            >
              <McAvatarVisibilitySwitch />
            </SettingsRow>
          </SettingsSection>
          {showVersionLog && (
            <SettingsSection
              title={t("changelog.settingsTitle")}
              description={t("changelog.settingsDescription")}
            >
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  setChangelogOpen(true);
                }}
                className="flex w-full cursor-pointer items-center justify-between gap-3 rounded-xl bg-muted/60 p-3 text-left transition-colors hover:bg-primary/10"
              >
                <span className="text-sm font-bold text-foreground">
                  {t("changelog.entry")}
                </span>
                <ChevronRight className="size-4 text-muted-foreground" />
              </button>
            </SettingsSection>
          )}
        </DrawerBody>
      </DrawerContent>
    </Drawer>
    <ChangelogDialog
      open={changelogOpen}
      onClose={() => setChangelogOpen(false)}
      latest={latestChangelog}
    />
    </>
  );
}

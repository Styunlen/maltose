"use client";

import * as React from "react";
import { useStore } from "@nanostores/react";
import { Moon, RotateCcw, Sun } from "lucide-react";

import { cn } from "@/lib/utils";
import {
  decorationStore,
  setVisitorDecorationChoice,
  type VisitorDecorationChoice,
} from "@/stores/decoration-store";
import {
  initTheme,
  themeStore,
  toggleTheme,
} from "@/stores/theme-store";
import {
  PRIMARY_PRESETS,
  initReadingSettings,
  primaryForeground,
  readingSettingsStore,
  resetReadingSettings,
  updateReadingSettings,
  type ReadingFilter,
  type ReadingFont,
  type ReadingScrollFps,
  type ReadingShadow,
} from "@/stores/reading-settings-store";
import { t as c, decorationPackName } from "@/lib/i18n/chrome";

/**
 * Shared reader-preferences panel (ADR-0048). Rendered in three containers —
 * the ReadingTools desktop popover, the mobile bottom sheet, and the site-wide
 * SettingsDrawer — so all entries read and write the same nanostores atom.
 */

function PanelRow({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-3">
        <span className="text-xs font-semibold text-muted-foreground">
          {label}
        </span>
        {hint}
      </div>
      {children}
    </div>
  );
}

function Segmented<T extends string | number>({
  value,
  options,
  columns,
  onChange,
  label,
}: {
  value: T;
  options: Array<{ value: T; label: string }>;
  columns: number;
  onChange: (next: T) => void;
  label: string;
}) {
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className="grid gap-1 rounded-xl border border-border/60 bg-muted/40 p-1"
      style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}
    >
      {options.map((option) => {
        const active = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => onChange(option.value)}
            className={cn(
              "rounded-lg px-2 py-1.5 text-xs font-semibold transition-colors",
              active
                ? "bg-primary/15 text-primary"
                : "text-foreground/65 hover:bg-background hover:text-foreground",
            )}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

function PanelSwitch({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange: () => void;
  label: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={onChange}
      className={cn(
        "group inline-flex h-6 w-10 shrink-0 items-center rounded-full border border-border p-0.5 outline-none transition-[background-color,border-color,box-shadow] duration-200 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
        checked ? "bg-primary" : "bg-secondary",
      )}
    >
      <span
        className={cn(
          "size-5 rounded-full bg-background shadow-sm transition-transform duration-200",
          checked ? "translate-x-4" : "translate-x-0",
        )}
      />
    </button>
  );
}

export default function ReadingSettingsPanel({
  className,
}: {
  className?: string;
}) {
  const settings = useStore(readingSettingsStore);
  const theme = useStore(themeStore);
  const decoration = useStore(decorationStore);
  const dark = theme === "dark";

  React.useEffect(() => {
    initTheme();
    initReadingSettings();
  }, []);

  const foreground = primaryForeground(settings.primary);
  const fontOptions: Array<{ value: ReadingFont; label: string }> = [
    { value: "sans", label: c("chrome.sans") },
    { value: "serif", label: c("chrome.serif") },
  ];
  const shadowOptions: Array<{ value: ReadingShadow; label: string }> = [
    { value: "light", label: c("chrome.light") },
    { value: "deep", label: c("chrome.dark") },
  ];
  const filterOptions: Array<{ value: ReadingFilter; label: string }> = [
    { value: "none", label: c("chrome.off") },
    { value: "sunset", label: c("chrome.sunset") },
    { value: "darken", label: c("chrome.darken") },
    { value: "grayscale", label: c("chrome.grayscale") },
  ];
  const scrollFpsOptions: Array<{ value: ReadingScrollFps; label: string }> = [
    { value: "auto", label: c("chrome.followRefresh") },
    { value: 60, label: "60 FPS" },
    { value: 30, label: "30 FPS" },
  ];

  return (
    <div className={cn("flex flex-col gap-4", className)}>
      <PanelRow label={c("chrome.nightMode")}>
        <div className="flex items-center justify-between gap-3 rounded-xl border border-border/60 bg-muted/40 p-2.5">
          <div className="flex items-center gap-2 text-xs text-foreground/70">
            {dark ? <Moon className="size-3.5" /> : <Sun className="size-3.5" />}
            <span>{dark ? c("chrome.darkColor") : c("chrome.lightColor")}</span>
          </div>
          <PanelSwitch
            checked={dark}
            onChange={() => toggleTheme()}
            label={c("chrome.nightMode")}
          />
        </div>
      </PanelRow>

      <PanelRow label={c("chrome.font")}>
        <Segmented
          label={c("chrome.font")}
          value={settings.font}
          options={fontOptions}
          columns={2}
          onChange={(font) => updateReadingSettings({ font })}
        />
      </PanelRow>

      <PanelRow label={c("chrome.shadow")}>
        <Segmented
          label={c("chrome.shadow")}
          value={settings.shadow}
          options={shadowOptions}
          columns={2}
          onChange={(shadow) => updateReadingSettings({ shadow })}
        />
      </PanelRow>

      <PanelRow label={c("chrome.filter")}>
        <Segmented
          label={c("chrome.filter")}
          value={settings.filter}
          options={filterOptions}
          columns={4}
          onChange={(filter) => updateReadingSettings({ filter })}
        />
      </PanelRow>

      <PanelRow
        label={c("chrome.radius")}
        hint={
          <span className="font-mono text-[0.68rem] text-muted-foreground">
            {settings.radius}px
          </span>
        }
      >
        <input
          type="range"
          min={0}
          max={30}
          step={1}
          value={settings.radius}
          aria-label={c("chrome.radius")}
          onChange={(event) =>
            updateReadingSettings({ radius: Number(event.target.value) })
          }
          className="w-full accent-[var(--primary)]"
        />
      </PanelRow>

      <PanelRow
        label={c("chrome.accent")}
        hint={
          <span className="text-[0.68rem] text-muted-foreground">
            {c("chrome.foregroundAuto", { color: foreground === "#000000" ? c("chrome.black") : c("chrome.white") })}
          </span>
        }
      >
        <div
          role="radiogroup"
          aria-label={c("chrome.accent")}
          className="flex flex-wrap gap-2 pt-0.5"
        >
          {PRIMARY_PRESETS.map((preset) => {
            const active =
              preset.value.toLowerCase() === settings.primary.toLowerCase();
            return (
              <button
                key={preset.value}
                type="button"
                role="radio"
                aria-checked={active}
                aria-label={`${c("chrome.accent")} ${preset.name}`}
                title={preset.name}
                onClick={() => updateReadingSettings({ primary: preset.value })}
                style={{ background: preset.value }}
                className={cn(
                  "size-6 rounded-full border border-border/60 transition-transform",
                  active
                    ? "ring-2 ring-ring ring-offset-2 ring-offset-background"
                    : "hover:scale-105",
                )}
              />
            );
          })}
        </div>
        {decoration.effective.palette && (
          <p
            role="status"
            className="rounded-lg border border-primary/25 bg-primary/10 px-2.5 py-2 text-[0.68rem] leading-relaxed text-foreground/75"
          >
            {c("chrome.seasonalActive")}
          </p>
        )}
      </PanelRow>

      {decoration.snapshot?.current && (
        <PanelRow
          label={`${c("chrome.seasonal")} · ${decorationPackName(decoration.snapshot.current.packId, decoration.snapshot.current.name)}`}
          hint={
            <span className="text-[0.68rem] text-muted-foreground">
              {c("chrome.thisDisplayOnly")}
            </span>
          }
        >
          <Segmented<VisitorDecorationChoice>
            label={c("chrome.decorationPreference")}
            value={decoration.choice}
            options={[
              { value: "follow", label: c("chrome.followSite") },
              { value: "static", label: c("chrome.staticOnly") },
              { value: "off", label: c("chrome.off") },
            ]}
            columns={3}
            onChange={(choice) => setVisitorDecorationChoice(choice)}
          />
          <p className="text-[0.68rem] leading-relaxed text-muted-foreground">
            {c("chrome.decorationHint")}
            {decoration.preview ? c("chrome.previewNotSaved") : ""}
          </p>
        </PanelRow>
      )}

      <PanelRow
        label={c("chrome.scrollFps")}
        hint={
          <span className="font-mono text-[0.68rem] text-muted-foreground">
            {settings.scrollFps === "auto"
              ? c("chrome.followRefresh")
              : c("chrome.maxFps", { fps: settings.scrollFps })}
          </span>
        }
      >
        <Segmented
          label={c("chrome.scrollFps")}
          value={settings.scrollFps}
          options={scrollFpsOptions}
          columns={3}
          onChange={(scrollFps) => updateReadingSettings({ scrollFps })}
        />
      </PanelRow>

      <button
        type="button"
        onClick={() => resetReadingSettings()}
        className="inline-flex items-center gap-1.5 self-start text-xs text-muted-foreground transition-colors hover:text-primary"
      >
        <RotateCcw className="size-3.5" />
        {c("chrome.reset")}
      </button>
    </div>
  );
}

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

const FONT_OPTIONS: Array<{ value: ReadingFont; label: string }> = [
  { value: "sans", label: "Sans Serif" },
  { value: "serif", label: "Serif" },
];

const SHADOW_OPTIONS: Array<{ value: ReadingShadow; label: string }> = [
  { value: "light", label: "浅" },
  { value: "deep", label: "深" },
];

const FILTER_OPTIONS: Array<{ value: ReadingFilter; label: string }> = [
  { value: "none", label: "关闭" },
  { value: "sunset", label: "日落" },
  { value: "darken", label: "暗化" },
  { value: "grayscale", label: "灰度" },
];

const SCROLL_FPS_OPTIONS: Array<{ value: ReadingScrollFps; label: string }> = [
  { value: "auto", label: "跟随屏幕" },
  { value: 60, label: "60 FPS" },
  { value: 30, label: "30 FPS" },
];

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

  return (
    <div className={cn("flex flex-col gap-4", className)}>
      <PanelRow label="夜间模式">
        <div className="flex items-center justify-between gap-3 rounded-xl border border-border/60 bg-muted/40 p-2.5">
          <div className="flex items-center gap-2 text-xs text-foreground/70">
            {dark ? <Moon className="size-3.5" /> : <Sun className="size-3.5" />}
            <span>{dark ? "深色" : "浅色"}</span>
          </div>
          <PanelSwitch
            checked={dark}
            onChange={() => toggleTheme()}
            label="夜间模式"
          />
        </div>
      </PanelRow>

      <PanelRow label="字体">
        <Segmented
          label="字体"
          value={settings.font}
          options={FONT_OPTIONS}
          columns={2}
          onChange={(font) => updateReadingSettings({ font })}
        />
      </PanelRow>

      <PanelRow label="阴影">
        <Segmented
          label="阴影"
          value={settings.shadow}
          options={SHADOW_OPTIONS}
          columns={2}
          onChange={(shadow) => updateReadingSettings({ shadow })}
        />
      </PanelRow>

      <PanelRow label="滤镜">
        <Segmented
          label="滤镜"
          value={settings.filter}
          options={FILTER_OPTIONS}
          columns={4}
          onChange={(filter) => updateReadingSettings({ filter })}
        />
      </PanelRow>

      <PanelRow
        label="圆角"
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
          aria-label="圆角"
          onChange={(event) =>
            updateReadingSettings({ radius: Number(event.target.value) })
          }
          className="w-full accent-[var(--primary)]"
        />
      </PanelRow>

      <PanelRow
        label="主题色"
        hint={
          <span className="text-[0.68rem] text-muted-foreground">
            前景自动：{foreground === "#000000" ? "黑字" : "白字"}
          </span>
        }
      >
        <div
          role="radiogroup"
          aria-label="主题色"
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
                aria-label={`主题色 ${preset.name}`}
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
            本次节日配色生效中；新选择的个人色将在本次装饰结束后生效。
          </p>
        )}
      </PanelRow>

      {decoration.snapshot?.current && (
        <PanelRow
          label={`节日装饰 · ${decoration.snapshot.current.name}`}
          hint={
            <span className="text-[0.68rem] text-muted-foreground">
              仅本次展示
            </span>
          }
        >
          <Segmented<VisitorDecorationChoice>
            label="节日装饰偏好"
            value={decoration.choice}
            options={[
              { value: "follow", label: "跟随站点" },
              { value: "static", label: "仅静态" },
              { value: "off", label: "关闭" },
            ]}
            columns={3}
            onChange={(choice) => setVisitorDecorationChoice(choice)}
          />
          <p className="text-[0.68rem] leading-relaxed text-muted-foreground">
            只记到本次展示结束；下一轮开始会重新跟随站点。仅静态会停下飘雪，保留积雪和配色；关闭会退出本次全部节日装饰。
            {decoration.preview ? "（预览模式不会保存访客偏好）" : ""}
          </p>
        </PanelRow>
      )}

      <PanelRow
        label="滚动帧率上限"
        hint={
          <span className="font-mono text-[0.68rem] text-muted-foreground">
            {settings.scrollFps === "auto"
              ? "跟随屏幕刷新率"
              : `最高 ${settings.scrollFps}fps`}
          </span>
        }
      >
        <Segmented
          label="滚动帧率上限"
          value={settings.scrollFps}
          options={SCROLL_FPS_OPTIONS}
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
        恢复默认
      </button>
    </div>
  );
}

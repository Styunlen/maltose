"use client";

import * as React from "react";
import { X } from "lucide-react";

import {
  Drawer,
  DrawerBody,
  DrawerClose,
  DrawerContent,
  DrawerHeader,
  DrawerTitle,
  DrawerTrigger,
} from "@/components/ui/drawer";
import { cn } from "@/lib/utils";
import { localizedHref } from "@/lib/i18n";

export interface MobileCategory {
  name: string;
  uri: string;
  count: number;
}

interface MobileCategorySheetLabels {
  directory: string;
  sheetTitle: string;
  empty: string;
  close: string;
}

interface Props {
  categories: MobileCategory[];
  currentUri: string;
  labels: MobileCategorySheetLabels;
}

export default function MobileCategorySheet({
  categories,
  currentUri,
  labels,
}: Props) {
  const visible = React.useMemo(
    () => (categories ?? []).filter((c) => c && c.uri && c.count > 0),
    [categories],
  );

  return (
    <Drawer swipeDirection="right">
      <DrawerTrigger
        render={
          <button
            type="button"
            aria-label={labels.directory}
            className="inline-flex h-8 shrink-0 items-center rounded-full border border-border bg-card px-3 text-xs font-semibold text-muted-foreground outline-none transition-colors hover:border-primary hover:text-primary focus-visible:ring-2 focus-visible:ring-ring/50"
          />
        }
      >
        {labels.directory}
      </DrawerTrigger>
      <DrawerContent>
        <DrawerHeader className="relative pr-12">
          <DrawerTitle>{labels.sheetTitle}</DrawerTitle>
        </DrawerHeader>
        <DrawerClose
          render={
            <button
              type="button"
              aria-label={labels.close}
              className="absolute right-4 top-4 inline-flex size-8 items-center justify-center rounded-xl text-muted-foreground outline-none transition-colors hover:bg-primary/20 hover:text-primary focus-visible:ring-2 focus-visible:ring-ring/50"
            />
          }
        >
          <X className="size-4" aria-hidden="true" />
        </DrawerClose>
        <DrawerBody>
          {visible.length === 0 ? (
            <p className="text-sm text-muted-foreground">{labels.empty}</p>
          ) : (
            <ul className="flex flex-col gap-2">
              {visible.map((c) => {
                const active = currentUri === c.uri;
                return (
                  <li key={c.uri}>
                    <a
                      href={localizedHref(c.uri)}
                      aria-current={active ? "page" : undefined}
                      className={cn(
                        "flex items-center justify-between gap-3 rounded-xl border px-3 py-2.5 text-sm font-semibold no-underline transition-colors",
                        active
                          ? "border-primary bg-primary text-primary-foreground"
                          : "border-border bg-card text-foreground hover:border-primary hover:text-primary",
                      )}
                    >
                      <span className="min-w-0 truncate">{c.name}</span>
                      <span
                        className={cn(
                          "shrink-0 rounded-full px-2 py-0.5 text-xs font-bold",
                          active
                            ? "bg-primary-foreground/20"
                            : "bg-muted text-muted-foreground",
                        )}
                      >
                        {c.count}
                      </span>
                    </a>
                  </li>
                );
              })}
            </ul>
          )}
        </DrawerBody>
      </DrawerContent>
    </Drawer>
  );
}

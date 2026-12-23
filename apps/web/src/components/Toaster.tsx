"use client";

import * as React from "react";
import { CheckCircle2, AlertTriangle, Info, Loader2, X } from "lucide-react";
import { Toast } from "@animate-ui/react/primitives/base-ui/toast";
import { cn } from "@/lib/utils";
import { messages as t } from "@/lib/i18n/account";

const ICONS = {
  success: CheckCircle2,
  error: AlertTriangle,
  warning: AlertTriangle,
  info: Info,
  loading: Loader2,
} as const;

export default function Toaster() {
  const { toasts } = Toast.useToastManager();
  return (
    <Toast.Portal>
      <Toast.Viewport className="pointer-events-none fixed inset-x-0 top-16 z-[9999] flex flex-col items-center gap-2 px-4 md:top-4">
        {toasts.map((item) => {
          const type = (item.type || "info") as keyof typeof ICONS;
          const Icon = ICONS[type] ?? Info;
          const action = item.actionProps;
          return (
            <Toast.Root
              key={item.id}
              toast={item}
              className={cn(
                "pointer-events-auto w-full max-w-md rounded-xl border border-border/70 bg-background/95 text-foreground shadow-lg backdrop-blur",
                "data-[type=error]:border-destructive/35 data-[type=success]:border-primary/35",
              )}
            >
              <Toast.Content className="flex items-start gap-3 p-3.5">
                <span
                  data-slot="toast-icon"
                  className={cn(
                    "mt-0.5 flex size-5 shrink-0 items-center justify-center",
                    type === "error" && "text-destructive",
                    type === "success" && "text-primary",
                    (type === "info" || type === "warning") &&
                      "text-muted-foreground",
                  )}
                >
                  <Icon
                    className={cn(
                      "size-4",
                      type === "loading" && "animate-spin",
                    )}
                  />
                </span>
                <div className="min-w-0 flex-1">
                  {item.title && (
                    <Toast.Title className="text-sm font-bold leading-5" />
                  )}
                  {item.description && (
                    <Toast.Description className="mt-1 text-xs leading-5 text-muted-foreground" />
                  )}
                  {action && (
                    <Toast.Action
                      className="mt-2 text-xs font-bold text-primary underline underline-offset-4"
                      {...action}
                    />
                  )}
                </div>
                <Toast.Close
          aria-label={t("common.close")}
                  className="flex size-6 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                >
                  <X className="size-3.5" />
                </Toast.Close>
              </Toast.Content>
            </Toast.Root>
          );
        })}
      </Toast.Viewport>
    </Toast.Portal>
  );
}

import { AlertTriangle, CheckCircle2, Info, Loader2, X } from "lucide-react";
import { Toast } from "@animate-ui/react/primitives/base-ui/toast";
import { cn } from "@maltose/shared";
import { useAdminI18n } from "./lib/i18n";


const ICONS = {
  success: CheckCircle2,
  error: AlertTriangle,
  warning: AlertTriangle,
  info: Info,
  loading: Loader2,
} as const;

/**
 * Renders the queue owned by the module-scoped toast manager (lib/toast.ts).
 * Portals into #maltose-admin-root because the `.dark` token overrides live on
 * that element, not on <body>.
 */
export function Toaster() {
  const { t } = useAdminI18n();
  const { toasts } = Toast.useToastManager();
  const container =
    typeof document === "undefined"
      ? null
      : document.getElementById("maltose-admin-root");

  return (
    <Toast.Portal container={container}>
      <Toast.Viewport className="fixed right-4 top-4 z-[100] flex w-[min(22rem,calc(100vw-2rem))] flex-col gap-2 pointer-events-none">
        {toasts.map((item) => {
          const type = (item.type || "info") as keyof typeof ICONS;
          const Icon = ICONS[type] ?? Info;
          const action = item.actionProps;
          return (
            <Toast.Root
              key={item.id}
              toast={item}
              className="pointer-events-auto rounded-xl border border-border/70 bg-background p-3.5 text-foreground shadow-lg"
            >
              <Toast.Content className="flex items-start gap-3">
                <span
                  data-slot="toast-icon"
                  className={cn(
                    "mt-0.5 flex size-5 shrink-0 items-center justify-center",
                    type === "success" && "text-primary",
                    type === "error" && "text-destructive",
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
                  aria-label={t("toast.close")}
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
